"use client";

/** Keeps the calendar, pages and chat in this browser. For somebody who is signed in, pages-sync.ts and chat-sync.ts also keep them in the database. */
import type { Act } from "./cases";
import type { PageLink } from "./page-share";
import { forgetPageVersions } from "./page-versions";
import { createSavedState, watched } from "./saved-state";
import { addPageComment, resolvePageComment, SAMPLE_SHARED, toggleReaction, type Page, type Shared } from "./shared";
import type { ChatOp } from "./shared-chat";
import { CURRENT_PERSON_ID } from "./work";

const isShared = (saved: unknown) => {
  const s = saved as Shared | null;
  return !!s?.read && !!s.drafts && (!s.comments || Array.isArray(s.comments)) && (!s.links || Array.isArray(s.links)) && [s.dates, s.pages, s.rooms, s.messages].every(Array.isArray);
};
const store = createSavedState<Shared>("fon-shared-v1", SAMPLE_SHARED, isShared);
const update = (change: Partial<Shared>) => store.set({ ...store.get(), ...change });

export const useShared = store.use;
/** For pages-sync.ts and chat-sync.ts: everything, and a change that came from the database. */
export const getShared = store.get;
export const setShared = update;
/** Which page, comment or date a person changed or deleted, and what they did in the chat. Nothing when all starts again. */
const changes = watched<[id?: string]>(), removals = watched<[id: string]>(), chat = watched<[op?: ChatOp]>();
export const onSharedChange = changes.on, onSharedRemove = removals.on, onChat = chat.on;
export function resetShared() { store.reset(); forgetPageVersions(); changes.tell(); chat.tell(); }

type Lists = "dates" | "pages" | "rooms";
/** Replaces the record with the same id, or adds it. */
export function saveShared<K extends Lists>(list: K, record: Shared[K][number]) {
  const all = store.get()[list] as { id: string }[];
  update({ [list]: all.some((r) => r.id === record.id) ? all.map((r) => (r.id === record.id ? record : r)) : [...all, record] } as Partial<Shared>);
  if (list === "rooms") { const r = record as Shared["rooms"][number]; if (r.kind === "channel") chat.tell({ do: "channel", id: r.id, name: r.name, scope: r.scope, ...(r.members ? { members: r.members } : {}) }); }
  else changes.tell(`${list === "pages" ? "page" : "date"}:${record.id}`);
}
/** Lets people into a private channel or takes them out. Somebody who leaves does not keep its messages. */
export function changeMembers(id: string, add: string[], remove: string[]) {
  const s = store.get(), left = remove.includes(CURRENT_PERSON_ID);
  update(left ? { rooms: s.rooms.filter((r) => r.id !== id), messages: s.messages.filter((m) => m.roomId !== id) }
    : { rooms: s.rooms.map((r) => (r.id === id ? { ...r, members: [...new Set([...(r.members ?? []), ...add])].filter((p) => !remove.includes(p)) } : r)) });
  chat.tell({ do: "people", id, add, remove });
}
export function removeDate(id: string) {
  update({ dates: store.get().dates.filter((d) => d.id !== id) });
  removals.tell(`date:${id}`);
}

/** Deletes a page together with its comments and links. */
export function removePage(id: string) {
  update({ pages: store.get().pages.filter((p) => p.id !== id), comments: (store.get().comments ?? []).filter((c) => c.pageId !== id), links: (store.get().links ?? []).filter((x) => x.pageId !== id) });
  removals.tell(`page:${id}`);
}
/** Returns the reason when nothing changed. */
export function changeLinks(change: (all: PageLink[], act: Act) => PageLink[] | string): string {
  const next = change(store.get().links ?? [], { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  const before = new Set(store.get().links);
  update({ links: next });
  next.filter((x) => !before.has(x)).forEach((x) => changes.tell(`link:${x.id}`));
  return "";
}
/** Returns the reason when nothing was posted. */
export function postPageComment(page: Page, input: Parameters<typeof addPageComment>[2], draftKey: string): string {
  const next = addPageComment(store.get().comments ?? [], page, input, crypto.randomUUID(), CURRENT_PERSON_ID, new Date().toISOString());
  if (typeof next === "string") return next;
  const { [draftKey]: _sent, ...drafts } = store.get().drafts;
  update({ comments: next, drafts });
  changes.tell(`comment:${next.at(-1)!.id}`);
  return "";
}
export function resolveComment(id: string, done: boolean) {
  update({ comments: resolvePageComment(store.get().comments ?? [], id, done, CURRENT_PERSON_ID, new Date().toISOString()) });
  changes.tell(`comment:${id}`);
}

/** Drafts are kept per room, and per thread inside a room. */
export const saveDraft = (key: string, text: string) => update({ drafts: { ...store.get().drafts, [key]: text } });
export function sendMessage(roomId: string, text: string, parentId: string | null, draftKey: string, workId?: string, assetIds: string[] = []) {
  const { messages, drafts } = store.get();
  const { [draftKey]: _sent, ...rest } = drafts;
  const id = crypto.randomUUID();
  update({ drafts: rest, messages: [...messages, { id, roomId, authorId: CURRENT_PERSON_ID, text, at: new Date().toISOString(), parentId, reactions: {}, ...(workId ? { workId } : {}), ...(assetIds.length ? { assetIds } : {}) }] });
  chat.tell({ do: "message", id, roomId, text, parentId, workId: workId ?? null, assetIds });
}
export function react(id: string, emoji: string) {
  update({ messages: store.get().messages.map((m) => (m.id === id ? toggleReaction(m, emoji, CURRENT_PERSON_ID) : m)) });
  chat.tell({ do: "react", id, emoji, on: !!store.get().messages.find((m) => m.id === id)?.reactions[emoji]?.includes(CURRENT_PERSON_ID) });
}
/** Kept beside the rooms, under a name that no room can have. */
export const MENTIONS_SEEN = "@me";
/** Mentions up to this moment were seen. */
export function markMentions(at: string) {
  update({ read: { ...store.get().read, [MENTIONS_SEEN]: at } });
  chat.tell({ do: "seen", roomId: MENTIONS_SEEN, at });
}
/** Marks everything in the room as seen. */
export function markRead(roomId: string) {
  const { messages, read } = store.get();
  const last = messages.filter((m) => m.roomId === roomId).reduce((at, m) => (m.at > at ? m.at : at), "");
  if (last <= (read[roomId] ?? "")) return;
  update({ read: { ...read, [roomId]: last } });
  chat.tell({ do: "seen", roomId, at: last });
}
