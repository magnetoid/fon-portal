"use client";

/**
 * Keeps the work records and saves them in this browser only.
 * When the database arrives, replace this file and keep the function names.
 */
import { useMemo, useSyncExternalStore } from "react";
import { maySee } from "./me";
import { createSavedState } from "./saved-state";
import { useSetup } from "./setup-store";
import { createItem, CURRENT_PERSON_ID, SAMPLE_WORK, type NewWork, type WorkItem } from "./work";

const isWork = (saved: unknown) =>
  Array.isArray(saved) && saved.every((i) => i && typeof i.id === "string" && typeof i.title === "string");
const { get: current, set: save, reset, use } = createSavedState<WorkItem[]>("fon-work-v1", SAMPLE_WORK, isWork);

/** Everything, with the work of archived episodes. */
export const useAllWork = use;
/** Current work. What belongs to an archived episode stays saved, but is on nobody's list. Nor is work from an event somebody does not belong to. */
export function useWork(): WorkItem[] {
  const items = use();
  const { episodes } = useSetup();
  return useMemo(() => { const past = new Set(episodes.filter((e) => e.status === "archived").map((e) => e.id)); const hidden = (i: WorkItem) => past.has(i.scope) || !maySee(i.scope); return items.some(hidden) ? items.filter((i) => !hidden(i)) : items; }, [items, episodes]);
}
export const resetWork = reset;

/** Adds an item, and for a project one task per action item. Returns the new id. */
export function addWork(input: NewWork, actionItems: string[] = []): string {
  const item = createItem(crypto.randomUUID(), input);
  const tasks = actionItems.map((title) =>
    createItem(crypto.randomUUID(), { type: "task", title, scope: item.scope, department: item.department, projectId: item.id }));
  save([...current(), item, ...tasks]);
  return item.id;
}

export function updateWork(id: string, change: Partial<Omit<WorkItem, "id" | "type">>) {
  save(current().map((item) => (item.id === id ? { ...item, ...change } : item)));
}

export function addComment(id: string, text: string) {
  const comment = { id: crypto.randomUUID(), authorId: CURRENT_PERSON_ID, text, at: new Date().toISOString() };
  save(current().map((item) => (item.id === id ? { ...item, comments: [...item.comments, comment] } : item)));
}

/** Adds ready-made items, and changes the deadlines of generated ones. */
export const addItems = (items: WorkItem[]) => save([...current(), ...items]);
export function moveDeadlines(changes: { item: WorkItem; to: string | null }[]) {
  const to = new Map(changes.map((c) => [c.item.id, c.to]));
  save(current().map((i) => (to.has(i.id) && i.template ? { ...i, due: to.get(i.id)!, template: { ...i.template, due: to.get(i.id)! } } : i)));
}

/** Today's date where the user is. Empty while the page is rendered on the server. */
export const useToday = () => useSyncExternalStore(noSubscription, localToday, () => "");
const noSubscription = () => () => {};
function localToday() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}
