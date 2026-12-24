"use client";

/** Keeps marketing in this browser only. The database will replace this file. */
import { EMPTY_AUDIENCE, type Audience } from "./audience";
import type { Act } from "./cases";
import { EMPTY_MARKETING, type Marketing } from "./marketing";
import { SAMPLE_AUDIENCE, SAMPLE_MARKETING, SAMPLE_PRESS, SAMPLE_SERVICE } from "./marketing-sample";
import { EMPTY_PRESS, type Press } from "./press";
import { createSavedState } from "./saved-state";
import { EMPTY_SERVICE, type Service } from "./service";
import { CURRENT_PERSON_ID } from "./work";

function saved<T extends object>(key: string, sample: T, empty: T) {
  const store = createSavedState<T>(key, sample, (s) => !!s && Object.entries(empty).every(([k, v]) => { const x = (s as Record<string, unknown>)[k]; return Array.isArray(v) ? Array.isArray(x) : typeof x === "object" && !!x; }));
  /** Works on the latest saved state and returns the reason when nothing changed. */
  const change = (f: (s: T, act: Act) => T | string): string => {
    const next = f(store.get(), { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
    if (typeof next === "string") return next;
    store.set(next);
    return "";
  };
  return { ...store, change };
}
const marketing = saved<Marketing>("fon-marketing-v1", SAMPLE_MARKETING, EMPTY_MARKETING);
const audience = saved<Audience>("fon-audience-v1", SAMPLE_AUDIENCE, EMPTY_AUDIENCE);
const press = saved<Press>("fon-press-v1", SAMPLE_PRESS, EMPTY_PRESS);
const service = saved<Service>("fon-service-v1", SAMPLE_SERVICE, EMPTY_SERVICE);
export const useMarketing = marketing.use;
export const useAudience = audience.use;
export const usePress = press.use;
export const useService = service.use;
export const changeMarketing = marketing.change;
export const changeAudience = audience.change;
export const changePress = press.change;
export const changeService = service.change;
export const resetMarketing = () => [marketing, audience, press, service].forEach((s) => s.reset());
