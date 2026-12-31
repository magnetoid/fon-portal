"use client";

/** The access of outside people for the screens of the portal. growth-store.ts keeps it. */
import { useMemo } from "react";
import type { Act } from "./cases";
import { getCases } from "./cases-store";
import { useFinance, useSources } from "./finance-store";
import { changeGrowth, resetParts, useGrowth } from "./growth-store";
import type { Portal, Sources } from "./portal";
import { CURRENT_PERSON_ID } from "./work";

export const usePortal = () => useGrowth().portal;
export const resetPortal = () => resetParts("portal");

export function usePortalData(): Sources {
  const portal = usePortal();
  const { cases, hiring, artists, purchasing, commercial, production, episodes } = useSources();
  const finance = useFinance();
  return useMemo(() => ({ portal, cases, hiring, artists, purchasing, commercial, production, episodes, finance }), [portal, cases, hiring, artists, purchasing, commercial, production, episodes, finance]);
}
/** Works on the latest saved state and returns the reason when nothing changed. `d` brings the records of the other modules. */
export const changePortal = (d: Omit<Sources, "portal" | "cases">, change: (d: Sources, act: Act) => Portal | string, by: string = CURRENT_PERSON_ID): string =>
  changeGrowth("portal", (portal, act) => change({ ...d, portal, cases: getCases() }, act), by);
