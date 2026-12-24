"use client";

/** Keeps file records in this browser only. The database and the drive will replace this file. */
import type { Act } from "./cases";
import { EMPTY_MEDIA, type Media } from "./media";
import { SAMPLE_MEDIA } from "./media-sample";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Media>("fon-media-v1", SAMPLE_MEDIA, (s) => !!s && Object.keys(EMPTY_MEDIA).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const useMedia = store.use;
export const getMedia = store.get;
export const resetMedia = store.reset;

/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeMedia(change: (s: Media, act: Act) => Media | string): string {
  const next = change(store.get(), { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
