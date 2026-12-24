"use client";

/** Keeps merchandise in this browser only. The database will replace this file. */
import type { Act } from "./cases";
import { isClosed } from "./finance";
import { getFinance } from "./finance-store";
import { EMPTY_MERCHANDISE, type Merchandise } from "./merchandise";
import { SAMPLE_MERCHANDISE } from "./merchandise-sample";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Merchandise>("fon-merchandise-v1", SAMPLE_MERCHANDISE, (s) => !!s && Object.keys(EMPTY_MERCHANDISE).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const useMerchandise = store.use;
export const getMerchandise = store.get;
export const resetMerchandise = store.reset;

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeMerchandise(change: (s: Merchandise, act: Act) => Merchandise | string): string {
  const now = store.get();
  const next = change(now, { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  // Finance counts till lines, so a closed report there would no longer be true.
  if (next.till.slice(now.till.length).some((x) => isClosed(getFinance(), x.scope))) return "Finance is closed for this episode. Reopen it there first.";
  store.set(next);
  return "";
}
