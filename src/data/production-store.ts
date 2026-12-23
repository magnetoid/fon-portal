"use client";

/** Keeps production in this browser only. The database will replace this file. */
import { useSyncExternalStore } from "react";
import type { Act } from "./cases";
import type { Production } from "./production";
import { EMPTY_PRODUCTION, SAMPLE_PRODUCTION } from "./production-sample";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Production>("fon-production-v1", SAMPLE_PRODUCTION, (s) => !!s && Object.keys(EMPTY_PRODUCTION).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const useProduction = store.use;
export const resetProduction = store.reset;

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeProduction(change: (s: Production, act: Act) => Production | string): string {
  const next = change(store.get(), { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}

const MINUTE = 60_000;
/** The current minute. Zero while the page is rendered on the server. */
export const useNow = () => useSyncExternalStore((notify) => { const timer = setInterval(notify, 10_000); return () => clearInterval(timer); }, () => Math.floor(Date.now() / MINUTE) * MINUTE, () => 0);
