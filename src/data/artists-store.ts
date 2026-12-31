"use client";

/** Keeps artists in this browser. For somebody who is signed in, business-sync.ts also keeps them in the database. */
import { SAMPLE_ARTISTS, type Artists } from "./artists";
import { keepShared, tellChanges } from "./business-changes";
import type { Act, Case } from "./cases";
import { getCases, saveCases } from "./cases-store";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Artists>("fon-artists-v1", SAMPLE_ARTISTS, (s) => !!s && (["bookings", "approvals", "outputs", "cues"] as const).every((k) => Array.isArray((s as Artists)[k])));
export const useArtists = store.use;
/** For business-sync.ts: everything, and a change that came from the database. */
export const getArtists = store.get;
export const setArtists = store.set;
/** Brings back the samples. What is shared with others stays. */
export function resetArtists() {
  const s = store.get(), all = SAMPLE_ARTISTS;
  store.set({ bookings: keepShared(all.bookings, s.bookings), approvals: keepShared(all.approvals, s.approvals), outputs: keepShared(all.outputs, s.outputs), cues: keepShared(all.cues, s.cues) });
}
function save(next: Artists) {
  const before = store.get();
  store.set(next);
  tellChanges("booking", before.bookings, next.bookings);
  tellChanges("approval", before.approvals, next.approvals);
  tellChanges("output", before.outputs, next.outputs);
  tellChanges("cue", before.cues, next.cues);
}

const now = (by: string): Act => ({ by, at: new Date().toISOString() });
/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeArtists(change: (s: Artists, act: Act, cases: Case[]) => Artists | string, by: string = CURRENT_PERSON_ID): string {
  const next = change(store.get(), now(by), getCases());
  if (typeof next === "string") return next;
  save(next);
  return "";
}
/** For the two changes that touch a booking and its case together. */
export function changeArtistsAndCases(change: (s: Artists, cases: Case[], act: Act) => { artists: Artists; cases: Case[] } | string): string {
  const next = change(store.get(), getCases(), now(CURRENT_PERSON_ID));
  if (typeof next === "string") return next;
  saveCases(next.cases);
  save(next.artists);
  return "";
}
