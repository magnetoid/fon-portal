"use client";

/** Remembers the last episode and the last task, project or page, in this browser only. */
import { createSavedState } from "./saved-state";

export type Opened = { episodeId: string; record: { kind: "work" | "page"; id: string } | null };
const store = createSavedState<Opened>("fon-last-v1", { episodeId: "s2-e03", record: { kind: "page", id: "p-guide" } }, (saved) => {
  const s = saved as Opened | null;
  return typeof s?.episodeId === "string" && (s.record === null || typeof s.record?.id === "string");
});
export const useLastOpened = store.use;

/** "All operations" and "FON Global" are not episodes, so they do not replace the last one. */
export function rememberEpisode(id: string) {
  if (id !== "all" && id !== "global" && id !== store.get().episodeId) store.set({ ...store.get(), episodeId: id });
}
export function rememberRecord(kind: "work" | "page", id: string) {
  const last = store.get().record;
  if (last?.kind !== kind || last.id !== id) store.set({ ...store.get(), record: { kind, id } });
}
