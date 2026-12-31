"use client";

/** The history of work that is only in this browser. Shared work has its history in the database. */
import { createSavedState } from "./saved-state";
import { changesIn, type HistoryLine } from "./work-changes";
import { CURRENT_PERSON_ID, personName, type WorkItem } from "./work";

const KEEP = 1000;
type Line = Omit<HistoryLine, "by"> & { workId: string; personId: string };
const store = createSavedState<Line[]>("fon-work-history-v1", [], Array.isArray);
export const forgetHistory = store.reset;
export function noteChange(before: WorkItem | null, now: WorkItem) {
  const changes = before ? changesIn(before, now) : [];
  if (before && !changes.length) return;
  store.set([...store.get(), { id: crypto.randomUUID(), workId: now.id, personId: CURRENT_PERSON_ID, at: new Date().toISOString(), made: !before, changes: changes.map((c) => (c.field === "brief" ? { ...c, from: "", to: "" } : c)) }].slice(-KEEP));
}
/** The newest first. */
export const useLocalHistory = (workId: string): HistoryLine[] =>
  store.use().filter((l) => l.workId === workId).map(({ personId, ...l }) => ({ ...l, by: personName(personId) })).reverse();
