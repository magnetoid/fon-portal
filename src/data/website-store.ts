"use client";

/** Keeps the website in this browser only. The database will replace this file. */
import type { Act } from "./cases";
import { createSavedState } from "./saved-state";
import { EMPTY_WEBSITE, type Website } from "./website";
import { SAMPLE_WEBSITE } from "./website-sample";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Website>("fon-website-v1", SAMPLE_WEBSITE, (s) => !!s && Object.keys(EMPTY_WEBSITE).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const useWebsite = store.use;
export const resetWebsite = store.reset;

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeWebsite(change: (s: Website, act: Act) => Website | string): string {
  const next = change(store.get(), { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
