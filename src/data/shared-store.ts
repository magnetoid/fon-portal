"use client";

/** Keeps the calendar, pages and chat in this browser only. The database will replace this file. */
import type { Act } from "./cases";
import type { PageLink } from "./page-share";
import { createSavedState } from "./saved-state";
import { addPageComment, resolvePageComment, SAMPLE_SHARED, toggleReaction, type Page, type Shared } from "./shared";
import { CURRENT_PERSON_ID } from "./work";

const isShared = (saved: unknown) => {
  const s = saved as Shared | null;
  return !!s?.read && !!s.drafts && (!s.comments || Array.isArray(s.comments)) && (!s.links || Array.isArray(s.links)) && [s.dates, s.pages, s.rooms, s.messages].every(Array.isArray);
};
const store = createSavedState<Shared>("fon-shared-v1", SAMPLE_SHARED, isShared);
const update = (change: Partial<Shared>) => store.set({ ...store.get(), ...change });

export const useShared = store.use;
export const resetShared = store.reset;

type Lists = "dates" | "pages" | "rooms";
/** Replaces the record with the same id, or adds it. */
export function saveShared<K extends Lists>(list: K, record: Shared[K][number]) {
  const all = store.get()[list] as { id: string }[];
  update({ [list]: all.some((r) => r.id === record.id) ? all.map((r) => (r.id === record.id ? record : r)) : [...all, record] } as Partial<Shared>);
}
export const removeShared = (list: Lists, id: string) => update({ [list]: (store.get()[list] as { id: string }[]).filter((r) => r.id !== id) } as Partial<Shared>);

/** Deletes a page together with its comments and links. */
export function removePage(id: string) {
  removeShared("pages", id);
  update({ comments: (store.get().comments ?? []).filter((c) => c.pageId !== id), links: (store.get().links ?? []).filter((x) => x.pageId !== id) });
}
/** Returns the reason when nothing changed. */
export function changeLinks(change: (all: PageLink[], act: Act) => PageLink[] | string): string {
  const next = change(store.get().links ?? [], { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  update({ links: next });
  return "";
}
/** Returns the reason when nothing was posted. */
export function postPageComment(page: Page, input: Parameters<typeof addPageComment>[2], draftKey: string): string {
  const next = addPageComment(store.get().comments ?? [], page, input, crypto.randomUUID(), CURRENT_PERSON_ID, new Date().toISOString());
  if (typeof next === "string") return next;
  const { [draftKey]: _sent, ...drafts } = store.get().drafts;
  update({ comments: next, drafts });
  return "";
}
export const resolveComment = (id: string, done: boolean) => update({ comments: resolvePageComment(store.get().comments ?? [], id, done, CURRENT_PERSON_ID, new Date().toISOString()) });

/** Drafts are kept per room, and per thread inside a room. */
export const saveDraft = (key: string, text: string) => update({ drafts: { ...store.get().drafts, [key]: text } });
export function sendMessage(roomId: string, text: string, parentId: string | null, draftKey: string, workId?: string, assetIds: string[] = []) {
  const { messages, drafts } = store.get();
  const { [draftKey]: _sent, ...rest } = drafts;
  update({ drafts: rest, messages: [...messages, { id: crypto.randomUUID(), roomId, authorId: CURRENT_PERSON_ID, text, at: new Date().toISOString(), parentId, reactions: {}, ...(workId ? { workId } : {}), ...(assetIds.length ? { assetIds } : {}) }] });
}
export const react = (id: string, emoji: string) => update({ messages: store.get().messages.map((m) => (m.id === id ? toggleReaction(m, emoji, CURRENT_PERSON_ID) : m)) });
/** Kept beside the rooms, under a name that no room can have. */
export const MENTIONS_SEEN = "@me";
/** Mentions up to this moment were seen. */
export const markMentions = (at: string) => update({ read: { ...store.get().read, [MENTIONS_SEEN]: at } });
/** Marks everything in the room as seen. */
export function markRead(roomId: string) {
  const { messages, read } = store.get();
  const last = messages.filter((m) => m.roomId === roomId).reduce((at, m) => (m.at > at ? m.at : at), "");
  if (last > (read[roomId] ?? "")) update({ read: { ...read, [roomId]: last } });
}
