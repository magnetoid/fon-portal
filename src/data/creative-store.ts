"use client";

/** Keeps creative work in this browser only. The database will replace this file. */
import type { Act } from "./cases";
import { EMPTY_CREATIVE, makePieces, type Creative } from "./creative";
import { SAMPLE_CREATIVE } from "./creative-sample";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID, type WorkItem } from "./work";
import { addItems } from "./work-store";

const store = createSavedState<Creative>("fon-creative-v1", SAMPLE_CREATIVE, (s) => !!s && Object.keys(EMPTY_CREATIVE).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const useCreative = store.use;
export const resetCreative = store.reset;

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeCreative(change: (s: Creative, act: Act) => Creative | string): string {
  const next = change(store.get(), { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
export function makeWork(work: WorkItem[], outputId: string) {
  const { state, items } = makePieces(store.get(), work, outputId);
  store.set(state);
  if (items.length) addItems(items);
}
