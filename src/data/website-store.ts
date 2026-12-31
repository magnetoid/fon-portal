"use client";

/** The website for the screens of the portal. growth-store.ts keeps it. */
import type { Act } from "./cases";
import { changeGrowth, resetParts, useGrowth } from "./growth-store";
import type { Website } from "./website";
import { CURRENT_PERSON_ID } from "./work";

export const useWebsite = () => useGrowth().website;
export const resetWebsite = () => resetParts("website");
/** Works on the latest saved state and returns the reason when nothing changed. */
export const changeWebsite = (change: (s: Website, act: Act) => Website | string) => changeGrowth("website", change, CURRENT_PERSON_ID);
