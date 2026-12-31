"use client";

/** Marketing, the audience, press and visitor service for the screens. growth-store.ts keeps them. */
import type { Audience } from "./audience";
import type { Act } from "./cases";
import { changeGrowth, resetParts, useGrowth } from "./growth-store";
import type { Marketing } from "./marketing";
import type { Press } from "./press";
import type { Service } from "./service";
import { CURRENT_PERSON_ID } from "./work";

export const useMarketing = () => useGrowth().marketing;
export const useAudience = () => useGrowth().audience;
export const usePress = () => useGrowth().press;
export const useService = () => useGrowth().service;
type Change<T> = (s: T, act: Act) => T | string;
/** Works on the latest saved state and returns the reason when nothing changed. */
export const changeMarketing = (change: Change<Marketing>) => changeGrowth("marketing", change, CURRENT_PERSON_ID);
export const changeAudience = (change: Change<Audience>) => changeGrowth("audience", change, CURRENT_PERSON_ID);
export const changePress = (change: Change<Press>) => changeGrowth("press", change, CURRENT_PERSON_ID);
export const changeService = (change: Change<Service>) => changeGrowth("service", change, CURRENT_PERSON_ID);
export const resetMarketing = () => resetParts("marketing", "audience", "press", "service");
