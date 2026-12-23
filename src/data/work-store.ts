"use client";

/**
 * Keeps the work records and saves them in this browser only.
 * When the database arrives, replace this file and keep the function names.
 */
import { useSyncExternalStore } from "react";
import { createItem, CURRENT_PERSON_ID, SAMPLE_WORK, type NewWork, type WorkItem } from "./work";

const KEY = "fon-work-v1";
const listeners = new Set<() => void>();
let items: WorkItem[] | null = null;

function read(): WorkItem[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(saved) && saved.every((i) => i && typeof i.id === "string" && typeof i.title === "string")) return saved as WorkItem[];
  } catch {
    // Unreadable or blocked storage: start from the sample.
  }
  return SAMPLE_WORK;
}

const current = () => (items ??= read());

function save(next: WorkItem[]) {
  items = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the change lasts until the page is reloaded.
  }
  listeners.forEach((notify) => notify());
}

function onStorage(event: StorageEvent) {
  if (event.key !== KEY && event.key !== null) return;
  items = null;
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  if (!listeners.size) window.addEventListener("storage", onStorage);
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", onStorage);
  };
}

export const useWork = () => useSyncExternalStore(subscribe, current, () => SAMPLE_WORK);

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

export const resetWork = () => save(SAMPLE_WORK);

/** Today's date where the user is. Empty while the page is rendered on the server. */
export const useToday = () => useSyncExternalStore(noSubscription, localToday, () => "");
const noSubscription = () => () => {};
function localToday() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}
