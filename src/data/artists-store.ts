"use client";

/** Keeps artists in this browser only. The database will replace this file. */
import { SAMPLE_ARTISTS, type Artists } from "./artists";
import type { Act, Case } from "./cases";
import { getCases, saveCases } from "./cases-store";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Artists>("fon-artists-v1", SAMPLE_ARTISTS, (s) => !!s && (["bookings", "approvals", "outputs", "cues"] as const).every((k) => Array.isArray((s as Artists)[k])));
export const useArtists = store.use;
export const resetArtists = store.reset;

const now = (by: string): Act => ({ by, at: new Date().toISOString() });
/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeArtists(change: (s: Artists, act: Act, cases: Case[]) => Artists | string, by: string = CURRENT_PERSON_ID): string {
  const next = change(store.get(), now(by), getCases());
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
/** For the two changes that touch a booking and its case together. */
export function changeArtistsAndCases(change: (s: Artists, cases: Case[], act: Act) => { artists: Artists; cases: Case[] } | string): string {
  const next = change(store.get(), getCases(), now(CURRENT_PERSON_ID));
  if (typeof next === "string") return next;
  saveCases(next.cases);
  store.set(next.artists);
  return "";
}
