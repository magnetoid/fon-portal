import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChatScreen } from "@/components/shared/chat";
import { WorkspaceProvider } from "@/components/workspace";
import { forgetChat, syncChat } from "@/data/chat-sync";
import { signInAs, type Me } from "@/data/me";
import { resetSetup } from "@/data/setup-store";
import { mayTakeOut, openMention, unreadIn, type ChatMessage } from "@/data/shared";
import { directId, isChatOp, type ChatAnswer, type ChatOp, type SavedRoom } from "@/data/shared-chat";
import { changeMembers, getShared, markRead, react, resetShared, saveDraft, saveShared, sendMessage } from "@/data/shared-store";

const ask = vi.hoisted(() => ({ room: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/chat", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(ask) }));
const LIS = "s2-e03", ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222", DM = directId(BEN, ANA);
const person = (id: string): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: LIS, name: "Lis Be Freaks", role: "creative" }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] });
type Row = ChatMessage & { step: number };
let rooms: SavedRoom[], rows: Row[], seen: Record<string, string>, step: number, posts: ChatOp[], refuse: (op: ChatOp) => Response | null, offline: boolean, who: string, stop: () => void;
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const texts = (room: string) => getShared().messages.filter((m) => m.roomId === room).map((m) => m.text);
const write = (roomId: string, text: string, by = BEN, more: Partial<Row> = {}) => { step++; rows.push({ id: crypto.randomUUID(), roomId, authorId: by, text, at: new Date(Date.UTC(2026, 11, 30, 10, 0, step)).toISOString(), parentId: null, reactions: {}, step, ...more }); return rows.at(-1)!.id; };
const channel = (id: string, scope = LIS): SavedRoom => ({ id, kind: "channel", name: id, scope, people: [] });
const begin = async (id = ANA) => { stop(); who = id; signInAs(person(id)); stop = syncChat(id); await tick(); };

beforeEach(async () => {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetSetup(); resetShared(); ask.room = "";
  rooms = [channel("doors")]; rows = []; seen = {}; step = 0; posts = []; refuse = () => null; offline = false; stop = () => {};
  history.replaceState(null, "", "/chat");
  globalThis.fetch = async (to, init) => {
    if (offline) throw new Error("offline");
    const url = String(to);
    if (!url.startsWith("/api/chat")) return Response.json(url === "/api/me" ? person(who) : []);
    const mine = rooms.filter((r) => (r.kind === "channel" && !r.private) || r.people.includes(who)), may = (id: string) => mine.some((r) => r.id === id);
    if (init?.method !== "POST") {
      const after = Number(url.split("=")[1]), found = rows.filter((m) => m.step > after && may(m.roomId));
      return Response.json({ rooms: mine, messages: found.map(({ step: _s, ...m }) => m), seen, after: Math.max(after, ...found.map((m) => m.step)), more: false } satisfies ChatAnswer);
    }
    const op = JSON.parse(String(init.body)) as ChatOp;
    posts.push(op);
    expect(isChatOp(op), JSON.stringify(op)).toBe(true);
    const no = refuse(op);
    if (no) return no;
    if (op.do === "channel") rooms.push({ ...channel(op.id, op.scope), name: op.name, ...(op.members ? { people: op.members, private: true as const, madeBy: who } : {}) });
    if (op.do === "people") rooms = rooms.map((r) => (r.id === op.id ? { ...r, people: [...r.people, ...op.add].filter((p) => !op.remove.includes(p!)) } : r));
    if (op.do === "message") {
      if (op.roomId.startsWith("dm:") && !may(op.roomId)) rooms.push({ id: op.roomId, kind: "dm", name: "", scope: "company", people: op.roomId.split(":").slice(1) });
      else if (!may(op.roomId)) return Response.json({}, { status: 424 });
      if (!rows.some((m) => m.id === op.id)) write(op.roomId, op.text, who, { id: op.id, parentId: op.parentId });
    }
    if (op.do === "react") rows = rows.map((m) => (m.id === op.id ? { ...m, step: ++step, reactions: op.on ? { [op.emoji]: [who] } : {} } : m));
    if (op.do === "seen") seen[op.roomId] = op.at;
    return Response.json({});
  };
});
afterEach(() => { cleanup(); stop(); forgetChat(); signInAs(null); vi.useRealTimers(); });

it("sends a message, and shows what others write within seconds", async () => {
  await begin(); sendMessage("doors", "At ten?", null, "doors"); await tick();
  expect(rows.map((m) => [m.text, m.authorId])).toEqual([["At ten?", ANA]]);
  expect(getShared().messages.at(-1)).not.toHaveProperty("unsent");
  write("doors", "At eleven"); await tick(5000);
  expect(texts("doors")).toEqual(["At ten?", "At eleven"]);
  // Elsewhere in the portal it looks less often.
  history.replaceState(null, "", "/budget"); write("doors", "Or later"); await tick(10_000);
  expect(texts("doors")).toHaveLength(2);
  await tick(30_000);
  expect(texts("doors")).toHaveLength(3);
});

it("keeps messages in order without a network, marks them, and sends each once", async () => {
  await begin(); offline = true;
  sendMessage("doors", "One", null, "doors"); sendMessage("doors", "Two", null, "doors"); await tick(5000);
  expect(getShared().messages.filter((m) => m.unsent).map((m) => m.text)).toEqual(["One", "Two"]);
  expect(noticeNow()).toMatch(/keeps trying/);
  offline = false; await tick(5000); await tick(5000);
  expect([rows.map((m) => m.text), posts.length, noticeNow()]).toEqual([["One", "Two"], 2, ""]);
});

it("saves a new channel before its messages, and never samples or channels of sample events", async () => {
  await begin();
  sendMessage("production", "To a sample", null, "production"); react("m1", "👍"); markRead("creative");
  saveShared("rooms", { id: "demo", kind: "channel", name: "demo", scope: "s2-demo" }); sendMessage("demo", "Nobody", null, "demo"); await tick(5000);
  expect(posts).toEqual([]);
  saveShared("rooms", { id: "bar", kind: "channel", name: "bar", scope: LIS }); sendMessage("bar", "Hi", null, "bar"); await tick();
  expect(posts.map((p) => p.do)).toEqual(["channel", "message"]);
  expect(texts("production")).toContain("To a sample");
});

it("puts the words back into the box when a message is refused, and says why", async () => {
  await begin(); refuse = () => Response.json({ error: "You do not belong here." }, { status: 403 });
  sendMessage("doors", "Hello", null, "doors"); await tick();
  expect([texts("doors"), getShared().drafts.doors, noticeNow()]).toEqual([[], "Hello", "Your message in # doors was not sent. You do not belong here."]);
});

it("shows older messages to somebody who was let in, and hides a room that was taken away", async () => {
  rooms.push(channel("late")); write("late", "Before you came"); rooms.pop();
  write("doors", "Now"); await begin();
  expect(texts("late")).toEqual([]);
  rooms.push(channel("late")); await tick(5000);
  expect(texts("late")).toEqual(["Before you came"]);
  rooms = rooms.filter((r) => r.id !== "doors"); await tick(5000);
  expect([texts("doors"), getShared().rooms.some((r) => r.id === "doors")]).toEqual([[], false]);
});

it("takes reactions of others, and keeps its own while it is on its way", async () => {
  const id = write("doors", "Good?"); await begin();
  react(id, "👍"); await tick();
  expect(rows[0].reactions).toEqual({ "👍": [ANA] });
  offline = true; react(id, "👍"); await tick(); offline = false;
  refuse = () => Response.json({}, { status: 424 }); rows = rows.map((m) => ({ ...m, text: "Good!", step: ++step })); await tick(5000);
  expect(getShared().messages.find((m) => m.id === id)).toMatchObject({ text: "Good!", reactions: {} });
});

it("remembers on every device what was read", async () => {
  write("doors", "One"); await begin();
  expect(unreadIn(getShared().messages, getShared().read, "doors")).toBe(1);
  markRead("doors"); await tick();
  expect(seen.doors).toBe(rows[0].at);
  stop(); forgetChat(); await begin();
  expect(unreadIn(getShared().messages, getShared().read, "doors")).toBe(0);
});

it("leaves no conversation behind for the next person, and keeps what was not sent for its writer", async () => {
  await begin(); saveShared("rooms", { id: DM, kind: "dm", name: "", scope: "company", personId: BEN });
  sendMessage(DM, "Between us", null, DM); await tick();
  offline = true; sendMessage(DM, "Unsent", null, DM); saveDraft(DM, "Half a"); await tick(); offline = false;
  stop(); forgetChat();
  expect(JSON.stringify(getShared())).not.toMatch(/Between us|Unsent|Half a/);
  rooms = rooms.filter((r) => r.kind === "channel"); posts = [];
  await begin(BEN);
  expect(posts).toEqual([]);
  await begin(ANA); await tick(5000);
  expect(posts.map((p) => p.do === "message" && p.text)).toEqual(["Unsent"]);
});

it("offers only real people for a message, and says which conversations nobody receives", async () => {
  // The screen signs in and follows the chat by itself. It is drawn anew once it knows the person.
  who = ANA; vi.useRealTimers(); ask.room = "production";
  render(<WorkspaceProvider><ChatScreen /></WorkspaceProvider>);
  await screen.findByText("# production (sample)");
  expect(screen.getByText(/Nobody else receives what you write here/)).toBeTruthy();
  await userEvent.click(screen.getByText("New channel or message"));
  const form = within(screen.getByRole("dialog"));
  await userEvent.selectOptions(form.getByLabelText("Kind"), "Direct message");
  expect(within(form.getByLabelText("Person")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Choose", "Ben"]);
  await userEvent.selectOptions(form.getByLabelText("Person"), "Ben"); await userEvent.click(screen.getByText("Start"));
  expect(getShared().rooms.at(-1)).toMatchObject({ id: DM, personId: BEN });
});

it("makes a private channel for chosen people", async () => {
  who = ANA; vi.useRealTimers();
  render(<WorkspaceProvider><ChatScreen /></WorkspaceProvider>);
  await screen.findByText("# doors");
  await userEvent.click(screen.getByText("New channel or message"));
  const form = within(screen.getByRole("dialog"));
  expect(form.queryByLabelText("Add a person")).toBeNull();
  await userEvent.type(form.getByLabelText("Channel name"), "Budget talk"); await userEvent.click(form.getByLabelText(/Private/));
  await userEvent.selectOptions(form.getByLabelText("Add a person"), "Ben");
  expect(form.getByRole("button", { name: "Take out Ben" })).toBeTruthy();
  await userEvent.click(screen.getByText("Start"));
  await vi.waitFor(() => expect(posts.find((p) => p.do === "channel")).toMatchObject({ name: "budget-talk", members: [ANA, BEN] }));
});

it("follows who is in a private channel, and takes all of it away from somebody who is out", async () => {
  await begin();
  const id = "money", room = () => getShared().rooms.find((r) => r.id === id);
  saveShared("rooms", { id, kind: "channel", name: "money", scope: LIS, members: [ANA, BEN], madeBy: ANA }); await tick();
  expect([room()!.members, room()!.madeBy]).toEqual([[ANA, BEN], ANA]);
  // A change that somebody else made arrives by itself.
  rooms = rooms.map((r) => (r.id === id ? { ...r, people: [ANA] } : r)); await tick(5000);
  expect(room()!.members).toEqual([ANA]);
  changeMembers(id, [BEN], []); await tick();
  expect(posts.at(-1)).toEqual({ do: "people", id, add: [BEN], remove: [] });
  write(id, "We can spend more"); await tick(5000);
  expect(texts(id)).toEqual(["We can spend more"]);
  rooms = rooms.map((r) => (r.id === id ? { ...r, people: [BEN] } : r)); await tick(5000);
  expect([room(), texts(id)]).toEqual([undefined, []]);
});

it("takes a refused change of people back, and leaves a channel at once", async () => {
  rooms.push({ id: "quiet", kind: "channel", name: "quiet", scope: LIS, people: [ANA, BEN], private: true, madeBy: BEN }); write("quiet", "Hush");
  await begin();
  const quiet = () => getShared().rooms.find((r) => r.id === "quiet");
  expect(mayTakeOut(quiet()!)).toBe(false);
  refuse = (op) => (op.do === "people" ? Response.json({ error: "You are the last one here. Add somebody before you leave." }, { status: 422 }) : null);
  changeMembers("quiet", [], [ANA]);
  expect([quiet(), texts("quiet")]).toEqual([undefined, []]);
  await tick();
  expect([quiet()?.members, texts("quiet"), noticeNow()]).toEqual([[ANA, BEN], ["Hush"], expect.stringContaining("last one here")]);
  refuse = () => null; changeMembers("quiet", [], [ANA]); await tick(5000);
  expect([quiet(), texts("quiet"), rooms.find((r) => r.id === "quiet")!.people]).toEqual([undefined, [], [BEN]]);
  // With somebody who may not be in it, the channel is not made.
  refuse = (op) => (op.do === "channel" ? Response.json({ error: "Ben does not work in this event." }, { status: 422 }) : null);
  saveShared("rooms", { id: "nope", kind: "channel", name: "nope", scope: LIS, members: [ANA, BEN], madeBy: ANA }); await tick();
  expect([getShared().rooms.some((r) => r.id === "nope"), noticeNow()]).toEqual([false, expect.stringContaining("# nope was not made. Ben does not work")]);
});

it("refuses what the chat never makes", () => {
  const m = { do: "message", id: ANA, roomId: "doors", text: "Hi", parentId: null, workId: null, assetIds: [] };
  expect([m, { ...m, roomId: DM }, { ...m, text: "", assetIds: ["a2"] }, { do: "react", id: ANA, emoji: "❤️", on: false }].map(isChatOp)).toEqual([true, true, true, true]);
  const bad = [{ ...m, text: " " }, { ...m, roomId: "dm:x" }, { ...m, id: "1" }, { do: "react", id: ANA, emoji: "x", on: true }, { do: "channel", id: "a", name: "Not Clean", scope: LIS }, { do: "seen", roomId: "doors", at: "soon" }, { do: "toString" }, null];
  expect(bad.map(isChatOp)).toEqual(bad.map(() => false));
});

it("offers only people of a private channel for a mention", async () => {
  await begin();
  expect([openMention("@B").people.map((p) => p.id), openMention("@B", [ANA]).people]).toEqual([[BEN], []]);
  const op = { do: "channel", id: "c", name: "c", scope: LIS };
  expect([op, { ...op, members: [BEN] }, { ...op, members: ["ben"] }, { do: "people", id: "c", add: [BEN], remove: [] }, { do: "people", id: "c", add: [BEN] }].map(isChatOp)).toEqual([true, true, false, true, false]);
});
