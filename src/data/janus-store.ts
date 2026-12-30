"use client";

/** The list of conversations with Janus. Their messages are kept with the other assistant conversations. This browser only. */
import { clearThread } from "./assistant-store";
import { createSavedState } from "./saved-state";

/** `roleId` keeps what one previewed role was told away from the others. */
export type Talk = { id: string; roleId: string; title: string; at: string };
const store = createSavedState<Talk[]>("fon-janus-v1", [], (s) => Array.isArray(s) && s.every((t) => typeof t?.id === "string" && typeof t.roleId === "string"));
export const useTalks = store.use;
export const resetTalks = store.reset;
export const talkKey = (id: string) => `janus|${id}`;
export const DRAFT_TALK = "new";
export function startTalk(id: string, roleId: string, text: string) {
  const title = text.trim().replace(/\s+/g, " ");
  store.set([{ id, roleId, title: title.length > 60 ? `${title.slice(0, 59)}…` : title, at: new Date().toISOString() }, ...store.get()]);
}
export function touchTalk(id: string) {
  const t = store.get().find((x) => x.id === id);
  if (t) store.set([{ ...t, at: new Date().toISOString() }, ...store.get().filter((x) => x.id !== id)]);
}
export function removeTalk(id: string) {
  store.set(store.get().filter((x) => x.id !== id));
  clearThread(talkKey(id));
}
