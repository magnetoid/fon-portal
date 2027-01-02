"use client";

/**
 * Keeps the chat the same as in the database. What somebody does waits in a line until the database has it,
 * and every few seconds the browser asks for what came after the last change it saw.
 */
import { closeWorkedNotice, saySaveProblem, TRYING } from "./record-sync";
import { createSavedState } from "./saved-state";
import { getEpisodes } from "./setup-store";
import { roomName, toggleReaction, type ChatMessage, type Room } from "./shared";
import { isSharedRoom, toRoom, type ChatAnswer, type ChatOp, type SavedRoom } from "./shared-chat";
import { getShared, MENTIONS_SEEN, onChat, setShared } from "./shared-store";

const OPEN = 5_000, ELSEWHERE = 30_000;
/** `rooms` came from the database. `line` still has to go there. */
type State = { personId: string; rooms: string[]; line: ChatOp[] };
const state = createSavedState<State>("fon-chat-sync-v1", { personId: "", rooms: [], line: [] }, (s) => { const x = s as State | null; return !!x && typeof x.personId === "string" && Array.isArray(x.rooms) && Array.isArray(x.line); });
/** What somebody could not send, while another person uses this computer. */
const kept = createSavedState<Record<string, ChatOp[]>>("fon-chat-kept-v1", {}, (s) => !!s && typeof s === "object" && !Array.isArray(s));

let running = 0, after = 0, known = new Set<string>();
let turn: Promise<unknown> = Promise.resolve();
const roomOf = (id: string) => getShared().rooms.find((r) => r.id === id);
const isShared = (id: string) => { const r = roomOf(id); return !!r && isSharedRoom(r, getEpisodes()); };
const setMessage = (id: string, change: (m: ChatMessage) => ChatMessage) => setShared({ messages: getShared().messages.map((m) => (m.id === id ? change(m) : m)) });
const sent = ({ unsent: _unsent, ...m }: ChatMessage): ChatMessage => m;
const later = (a = "", b = "") => (a > b ? a : b);

/** Private conversations must not stay behind for the next person on this computer. The database has them. */
function switchTo(personId: string) {
  const { personId: before, rooms, line } = state.get();
  if (before === personId) return;
  const { [personId]: back = [], ...others } = kept.get();
  if (before) {
    kept.set(line.length ? { ...others, [before]: line } : others);
    const s = getShared(), gone = new Set([...rooms, ...s.rooms.filter((r) => isSharedRoom(r, getEpisodes())).map((r) => r.id)]);
    setShared({ rooms: s.rooms.filter((r) => !gone.has(r.id)), messages: s.messages.filter((m) => !gone.has(m.roomId)), read: Object.fromEntries(Object.entries(s.read).filter(([id]) => !gone.has(id) && id !== MENTIONS_SEEN)), drafts: {} });
  } else kept.set(others);
  state.set({ personId, rooms: [], line: back });
}
/** Somebody signed out. An answer that is still on its way is not written down any more. */
export function forgetChat() { running++; switchTo(""); }

const sameMembers = (x: Room, r: SavedRoom) => !r.private || (r.people.length === x.members?.length && r.people.every((p) => x.members!.includes(p!)));

function take(a: ChatAnswer, me: string, whole: boolean) {
  const s = getShared(), { rooms: before, line } = state.get();
  const ids = new Set(a.rooms.map((r) => r.id)), gone = new Set(before.filter((id) => !ids.has(id)));
  const roomsSame = !gone.size && a.rooms.every((r) => before.includes(r.id) && s.rooms.some((x) => x.id === r.id && sameMembers(x, r)));
  const read = { ...s.read };
  for (const [id, at] of Object.entries(a.seen)) read[id] = later(read[id], at);
  const readSame = Object.keys(read).every((id) => read[id] === s.read[id]);
  if (!whole && roomsSame && readSame && !a.messages.length) return;
  const fresh = new Map(a.messages.map((m) => [m.id, m]));
  const pending = line.filter((op) => op.do === "react");
  const messages = [
    ...s.messages.filter((m) => !fresh.has(m.id) && !gone.has(m.roomId) && (!whole || m.unsent || !ids.has(m.roomId))),
    // A reaction that is still on its way stays visible.
    ...a.messages.map((m) => pending.filter((op) => op.id === m.id && (m.reactions[op.emoji] ?? []).includes(me) !== op.on).reduce((x, op) => toggleReaction(x, op.emoji, me), m)),
  ];
  setShared({ rooms: roomsSame ? s.rooms : [...s.rooms.filter((r) => !ids.has(r.id) && !gone.has(r.id)), ...a.rooms.map((r) => toRoom(r, me))], messages, read });
  if (!roomsSame || ids.size !== before.length) state.set({ ...state.get(), rooms: [...ids] });
}

async function load(run: number): Promise<void> {
  for (;;) {
    const whole = !after;
    const r = await fetch(`/api/chat?after=${after}`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    const a = r.ok ? ((await r.json()) as ChatAnswer) : null;
    if (!a || !Array.isArray(a.rooms) || !Array.isArray(a.messages) || run !== running) return;
    // Somebody was let into a room. Its older messages have lower numbers.
    if (!whole && a.rooms.some((x) => !known.has(x.id))) { after = 0; continue; }
    known = new Set(a.rooms.map((x) => x.id));
    take(a, state.get().personId, whole);
    after = Math.max(after, a.after);
    if (whole || !a.more) return;
  }
}

const drop = (op: ChatOp) => { const key = JSON.stringify(op), { line } = state.get(), at = line.findIndex((x) => JSON.stringify(x) === key); if (at >= 0) state.set({ ...state.get(), line: line.toSpliced(at, 1) }); };
const nameOf = (op: ChatOp) => {
  if (op.do === "channel") return `# ${op.name}`;
  if (op.do === "people") return "The change of who is in the channel";
  const room = op.do === "message" ? roomOf(op.roomId) : null;
  return op.do === "message" ? `Your message in ${room ? roomName(room) : "the chat"}` : "Your reaction";
};
function refused(op: ChatOp, why = "") {
  if (op.do === "seen") return;
  if (op.do === "message") {
    const { messages, drafts } = getShared(), key = op.parentId ?? op.roomId;
    // The words go back into the box, unless something else is there already.
    const back = !drafts[key]?.trim();
    setShared(back ? { messages: messages.filter((m) => m.id !== op.id), drafts: { ...drafts, [key]: op.text } } : { messages: messages.map((m) => (m.id === op.id ? sent(m) : m)) });
    return saySaveProblem([`${nameOf(op)} was not sent.`, why, back ? "" : "Only you can see it."].filter(Boolean).join(" "));
  }
  // A private channel with somebody who may not be in it is not made at all, unless something was written there.
  if (op.do === "channel" && op.members && !getShared().messages.some((m) => m.roomId === op.id)) {
    setShared({ rooms: getShared().rooms.filter((r) => r.id !== op.id) });
    return saySaveProblem([`${nameOf(op)} was not made.`, why].filter(Boolean).join(" "));
  }
  if (op.do === "channel") {
    // Nothing that was written in it can be sent either. It stays readable here.
    state.set({ ...state.get(), line: state.get().line.filter((x) => x.do !== "message" || x.roomId !== op.id) });
    setShared({ messages: getShared().messages.map((m) => (m.roomId === op.id ? sent(m) : m)) });
    return saySaveProblem([`${nameOf(op)} was not saved.`, why, "It stays in this browser only."].filter(Boolean).join(" "));
  }
  // The next whole answer shows the reactions and the people as they are.
  after = 0;
  saySaveProblem([`${nameOf(op)} was not saved.`, why].filter(Boolean).join(" "));
}

async function sendLine(run: number) {
  for (const op of state.get().line) {
    if (!state.get().line.includes(op)) continue;
    const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(op), signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (run !== running) return;
    if (!r || r.status >= 500 || r.status === 401) { if (op.do !== "seen") saySaveProblem(nameOf(op) + TRYING); return; }
    // What it belongs to is not saved yet. It waits, and the rest goes on.
    if (r.status === 424) continue;
    drop(op);
    if (!r.ok) { refused(op, ((await r.json().catch(() => ({}))) as { error?: string }).error); continue; }
    if (op.do === "message") setMessage(op.id, sent);
    closeWorkedNotice();
  }
}
/** One look after another, never two at once, so that messages arrive in the order they were written. */
let asked = false;
function look() {
  if (asked) return;
  asked = true;
  const run = running;
  turn = turn.then(async () => { asked = false; if (run === running) { await sendLine(run); if (run === running) await load(run); } }).catch(() => {});
}

function add(op: ChatOp) {
  const queue = (next: ChatOp[]) => state.set({ ...state.get(), line: next });
  const { line } = state.get();
  if (op.do === "seen") {
    if (op.roomId !== MENTIONS_SEEN && !known.has(op.roomId)) return;
    queue([...line.filter((x) => x.do !== "seen" || x.roomId !== op.roomId), op]);
  } else if (op.do === "react") {
    const m = getShared().messages.find((x) => x.id === op.id);
    if (!m || !isShared(m.roomId)) return;
    queue([...line, op]);
  } else if (op.do === "people") {
    // Somebody who left has no such channel here any more.
    if (known.has(op.id) || isShared(op.id)) queue([...line, op]);
  } else {
    const id = op.do === "channel" ? op.id : op.roomId, room = roomOf(id);
    if (!room || !isShared(id)) return;
    // A channel from before the chat was shared goes first.
    const first: ChatOp[] = op.do === "message" && room.kind === "channel" && !known.has(id) && !state.get().rooms.includes(id) && !line.some((x) => x.do === "channel" && x.id === id) ? [{ do: "channel", id, name: room.name, scope: room.scope, ...(room.members ? { members: room.members } : {}) }] : [];
    if (op.do === "message") setMessage(op.id, (m) => ({ ...m, unsent: true }));
    queue([...line, ...first, op]);
  }
  look();
}

/** Starts for one person. Call the answer to stop. */
export function syncChat(personId: string): () => void {
  running++;
  const run = running;
  after = 0; known = new Set(); asked = false;
  switchTo(personId);
  const unfollow = state.follow();
  const off = onChat((op) => { if (op) return add(op); after = 0; look(); });
  let last = 0;
  const ask = () => { if (document.visibilityState !== "hidden") { last = Date.now(); look(); } };
  // Quick where people talk, slow where only the number of unread messages shows.
  const timer = setInterval(() => { if (location.pathname.startsWith("/chat") || Date.now() - last >= ELSEWHERE) ask(); }, OPEN);
  ask();
  window.addEventListener("focus", ask);
  window.addEventListener("online", ask);
  document.addEventListener("visibilitychange", ask);
  return () => {
    if (run === running) running++;
    clearInterval(timer);
    off();
    unfollow();
    window.removeEventListener("focus", ask);
    window.removeEventListener("online", ask);
    document.removeEventListener("visibilitychange", ask);
  };
}
