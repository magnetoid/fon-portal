"use client";

/** Keeps purchasing in this browser only. The database will replace this file. */
import type { Act } from "./cases";
import { SAMPLE_PURCHASING, type Purchasing } from "./purchases";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Purchasing>("fon-purchases-v1", SAMPLE_PURCHASING, (s) => !!s && (["vendors", "purchases", "orders"] as const).every((k) => Array.isArray((s as Purchasing)[k])));
export const usePurchasing = store.use;
export const resetPurchasing = store.reset;

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changePurchasing(change: (s: Purchasing, act: Act) => Purchasing | string, by: string = CURRENT_PERSON_ID): string {
  const next = change(store.get(), { by, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
