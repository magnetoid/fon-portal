"use client";

/** The answer of this visitor stays in their browser. It is itself necessary, so it needs no permission. */
import { choose, type Choice, type Kind } from "./cookies";
import { createSavedState } from "./saved-state";

const store = createSavedState<Choice | null>("fon-cookies-v1", null, (s) => !!s && typeof (s as Choice).at === "string" && [(s as Choice).stats, (s as Choice).ads].every((x) => typeof x === "boolean"));
export const useCookies = store.use;
export const resetCookies = store.reset;
export const saveCookies = (yes: Record<Kind, boolean>) => store.set(choose(yes, Date.now()));
