"use client";

/** Keeps AI employees in this browser only. The database will replace this file. */
import { EMPTY_AI, markAdded, taskIdOf, taskProblem, type Ai, type Item, type Known } from "./ai";
import { SAMPLE_AI } from "./ai-sample";
import type { Act } from "./cases";
import { createSavedState } from "./saved-state";
import { createItem, CURRENT_PERSON_ID, type WorkItem } from "./work";
import { addItems } from "./work-store";

const store = createSavedState<Ai>("fon-ai-v1", SAMPLE_AI, (s) => !!s && Object.keys(EMPTY_AI).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const useAi = store.use;
export const resetAi = store.reset;

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeAi(change: (s: Ai, act: Act) => Ai | string): string {
  const next = change(store.get(), { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
/** The only place where work of an AI employee becomes a record. Confirming twice adds one task. */
export function addTask(runId: string, items: Item[], work: WorkItem[], k: Known): string {
  const s = store.get();
  const r = s.runs.find((x) => x.id === runId);
  const problem = taskProblem(s, r, items, work, k);
  if (problem || !r) return problem;
  addItems([createItem(taskIdOf(r), { type: "task", title: `${r.item.text}: ${r.item.title}`, scope: r.scope, ownerId: r.item.ownerId, due: r.item.due, brief: r.text })]);
  store.set(markAdded(s, r));
  return "";
}
