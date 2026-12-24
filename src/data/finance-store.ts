"use client";

/** Keeps Finance in this browser only. The database will replace this file. */
import { useMemo } from "react";
import { useArtists } from "./artists-store";
import type { Act } from "./cases";
import { useCases } from "./cases-store";
import { useCommercial } from "./commercial-store";
import { EMPTY_FINANCE, type Finance } from "./finance";
import { SAMPLE_FINANCE } from "./finance-sample";
import type { Sources } from "./obligations";
import { useHiring } from "./people-store";
import { useProduction } from "./production-store";
import { usePurchasing } from "./purchases-store";
import { createSavedState } from "./saved-state";
import { useSetup } from "./setup-store";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Finance>("fon-finance-v1", SAMPLE_FINANCE, (s) => !!s && Object.keys(EMPTY_FINANCE).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const useFinance = store.use;
export const resetFinance = store.reset;
/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeFinance(change: (s: Finance, act: Act) => Finance | string): string {
  const next = change(store.get(), { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
/** Finance reads every module, also the ones the role may not open, because the amounts have to be complete. */
export function useSources(): Sources {
  const purchasing = usePurchasing();
  const artists = useArtists();
  const hiring = useHiring();
  const production = useProduction();
  const commercial = useCommercial();
  const cases = useCases("full");
  const { episodes } = useSetup();
  return useMemo(() => ({ purchasing, artists, hiring, production, commercial, cases, episodes }), [purchasing, artists, hiring, production, commercial, cases, episodes]);
}
