"use client";

/** Keeps the work records in this browser. For somebody who is signed in, work-sync.ts also keeps them in the database. */
import { useMemo, useSyncExternalStore } from "react";
import { isSignedIn, maySee } from "./me";
import { createSavedState, watched } from "./saved-state";
import { getEpisodes, useSetup } from "./setup-store";
import { isSharedWork } from "./shared-work";
import { forgetHistory, noteChange } from "./work-history";
import { createItem, CURRENT_PERSON_ID, SAMPLE_WORK, type NewWork, type Scope, type WorkItem } from "./work";

const isWork = (saved: unknown) =>
  Array.isArray(saved) && saved.every((i) => i && typeof i.id === "string" && typeof i.title === "string");
const { get: current, set: save, use } = createSavedState<WorkItem[]>("fon-work-v1", SAMPLE_WORK, isWork);

/** Everything, with the work of archived episodes. */
export const useAllWork = use;
/** Current work. What belongs to an archived episode stays saved, but is on nobody's list. Nor is work from an event somebody does not belong to. */
export function useWork(): WorkItem[] {
  const items = use();
  const { episodes } = useSetup();
  return useMemo(() => { const past = new Set(episodes.filter((e) => e.status === "archived").map((e) => e.id)); const hidden = (i: WorkItem) => past.has(i.scope) || !maySee(i.scope); return items.some(hidden) ? items.filter((i) => !hidden(i)) : items; }, [items, episodes]);
}
/** For work-sync.ts: all saved work, and a change that came from the database. */
export const getWork = current;
export const setWork = save;
/** Tells which work a person changed, and when somebody wrote a comment. */
const changes = watched<[id?: string]>(), said = watched<[]>();
export const onWorkChange = changes.on;
export const onComment = said.on;

/** Brings back the sample. Work that is shared with others stays. */
export const resetWork = () => { forgetHistory(); save(isSignedIn() ? [...SAMPLE_WORK, ...current().filter((i) => isSharedWork(i, current(), getEpisodes()))] : SAMPLE_WORK); };
/** The database writes the history of shared work itself. Here it is kept for work that is only in this browser. */
function note(before: WorkItem[], ids: string[]) {
  const all = current(), episodes = getEpisodes();
  ids.forEach((id) => {
    const now = all.find((i) => i.id === id);
    if (now && !(isSignedIn() && isSharedWork(now, all, episodes))) noteChange(before.find((i) => i.id === id) ?? null, now);
  });
}
/** New work remembers who made it, because that person may change it later. */
function add(items: WorkItem[]) {
  const before = current();
  save([...current(), ...(isSignedIn() ? items.map((i) => ({ ...i, creatorId: CURRENT_PERSON_ID })) : items)]);
  note(before, items.map((i) => i.id));
  items.forEach((i) => changes.tell(i.id));
}

/** Adds an item, and for a project one task per action item. Returns the new id. */
export function addWork(input: NewWork, actionItems: string[] = []): string {
  const item = createItem(crypto.randomUUID(), input);
  const tasks = actionItems.map((title) =>
    createItem(crypto.randomUUID(), { type: "task", title, scope: item.scope, department: item.department, projectId: item.id }));
  add([item, ...tasks]);
  return item.id;
}

export function updateWork(id: string, change: Partial<Omit<WorkItem, "id" | "type">>) {
  const before = current();
  save(before.map((item) => (item.id === id ? { ...item, ...change, ...(item.movedAt ? { movedAt: new Date().toISOString() } : {}) } : item)));
  note(before, [id]);
  changes.tell(id);
}
/** Moves work to another event. The tasks of a project always go with it. */
export function moveWork(id: string, scope: Scope) {
  const before = current();
  save(before.map((item) => (item.id === id || item.projectId === id ? { ...item, scope } : item)));
  note(before, before.filter((i) => i.id === id || i.projectId === id).map((i) => i.id));
  changes.tell(id);
}

export function addComment(id: string, text: string) {
  const comment = { id: crypto.randomUUID(), authorId: CURRENT_PERSON_ID, text, at: new Date().toISOString(), ...(isSignedIn() ? { unsent: true as const } : {}) };
  save(current().map((item) => (item.id === id ? { ...item, comments: [...item.comments, comment] } : item)));
  said.tell();
}

/** Adds ready-made items, and changes the deadlines of generated ones. */
export const addItems = add;
export function moveDeadlines(moves: { item: WorkItem; to: string | null }[]) {
  const to = new Map(moves.map((c) => [c.item.id, c.to]));
  const before = current();
  save(before.map((i) => (to.has(i.id) && i.template ? { ...i, due: to.get(i.id)!, template: { ...i.template, due: to.get(i.id)! } } : i)));
  note(before, [...to.keys()]);
  to.forEach((_due, id) => changes.tell(id));
}

/** Today's date where the user is. Empty while the page is rendered on the server. */
export const useToday = () => useSyncExternalStore(noSubscription, todayHere, () => "");
const noSubscription = () => () => {};
export function todayHere() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}
