"use client";

/** Keeps production in this browser. For somebody who is signed in, business-sync.ts also keeps it in the database. */
import { useMemo, useSyncExternalStore } from "react";
import type { Artists } from "./artists";
import { getArtists, useArtists } from "./artists-store";
import { tellChanges } from "./business-changes";
import type { Act } from "./cases";
import { isSignedIn } from "./me";
import type { Production } from "./production";
import { EMPTY_PRODUCTION, SAMPLE_PRODUCTION } from "./production-sample";
import { createSavedState } from "./saved-state";
import { keepRest, PRODUCTION_LISTS, resetTo, shownSite, siteId, type SiteKind } from "./shared-production";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Production>("fon-production-v1", SAMPLE_PRODUCTION, (s) => !!s && Object.keys(EMPTY_PRODUCTION).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
/** What the screens show. Samples step aside in an event that has records of its own. */
const shown = (s: Production, artists: Artists) => shownSite(s, artists.bookings, isSignedIn());
export function useProduction(): Production {
  const s = store.use(), artists = useArtists(), signedIn = isSignedIn();
  return useMemo(() => shownSite(s, artists.bookings, signedIn), [s, artists, signedIn]);
}
/** Brings back the samples. What is shared with others stays. */
export const resetProduction = () => store.set(resetTo(SAMPLE_PRODUCTION, store.get(), isSignedIn()));
/** For business-sync.ts: everything, and a change that came from the database. */
export const getProduction = store.get;
export const setProduction = store.set;

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeProduction(change: (s: Production, act: Act) => Production | string): string {
  const all = store.get(), before = shown(all, getArtists()), act = { by: CURRENT_PERSON_ID, at: new Date().toISOString() };
  const next = change(before, act);
  if (typeof next === "string") return next;
  const kept = keepRest(all, before, next, act);
  store.set(kept);
  for (const [kind, key] of Object.entries(PRODUCTION_LISTS)) tellChanges(kind as SiteKind, all[key] ?? [], kept[key] ?? [], (x) => siteId(kind, x));
  return "";
}

const MINUTE = 60_000;
/** The current minute. Zero while the page is rendered on the server. */
export const useNow = () => useSyncExternalStore((notify) => { const timer = setInterval(notify, 10_000); return () => clearInterval(timer); }, () => Math.floor(Date.now() / MINUTE) * MINUTE, () => 0);
