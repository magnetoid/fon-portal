"use client";

/** Keeps purchasing in this browser. For somebody who is signed in, business-sync.ts also keeps it in the database. */
import { keepShared, tellChanges } from "./business-changes";
import type { Act } from "./cases";
import { SAMPLE_PURCHASING, type Purchasing } from "./purchases";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Purchasing>("fon-purchases-v1", SAMPLE_PURCHASING, (s) => !!s && (["vendors", "purchases", "orders"] as const).every((k) => Array.isArray((s as Purchasing)[k])));
export const usePurchasing = store.use;
/** For business-sync.ts: everything, and a change that came from the database. */
export const getPurchasing = store.get;
export const setPurchasing = store.set;
/** Brings back the samples. What is shared with others stays. */
export function resetPurchasing() {
  const s = store.get(), all = SAMPLE_PURCHASING;
  store.set({ vendors: keepShared(all.vendors, s.vendors), purchases: keepShared(all.purchases, s.purchases), orders: keepShared(all.orders, s.orders) });
}

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changePurchasing(change: (s: Purchasing, act: Act) => Purchasing | string, by: string = CURRENT_PERSON_ID): string {
  const before = store.get(), next = change(before, { by, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  tellChanges("vendor", before.vendors, next.vendors);
  tellChanges("purchase", before.purchases, next.purchases);
  tellChanges("order", before.orders, next.orders);
  return "";
}
