"use client";

/** The library for the screens of the portal. growth-store.ts keeps it, and the database for somebody who is signed in. */
import type { Act } from "./cases";
import { changeGrowth, resetParts, shownNow, useGrowth } from "./growth-store";
import type { Media } from "./media";
import { CURRENT_PERSON_ID } from "./work";

export const useMedia = () => useGrowth().media;
export const getMedia = () => shownNow().media;
export const resetMedia = () => resetParts("media");
/** Works on the latest saved state and returns the reason when nothing changed. */
export const changeMedia = (change: (s: Media, act: Act) => Media | string) => changeGrowth("media", change, CURRENT_PERSON_ID);
