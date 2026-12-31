"use client";

/** Merchandise for the screens. growth-store.ts keeps it. */
import type { Act } from "./cases";
import { isClosed } from "./finance";
import { changeGrowth, resetParts, shownNow, useGrowth } from "./growth-store";
import type { Merchandise } from "./merchandise";
import { CURRENT_PERSON_ID } from "./work";

export const useMerchandise = () => useGrowth().merchandise;
export const getMerchandise = () => shownNow().merchandise;
export const resetMerchandise = () => resetParts("merchandise");

/** Works on the latest saved state and returns the reason when nothing changed. */
export const changeMerchandise = (change: (s: Merchandise, act: Act) => Merchandise | string): string => changeGrowth("merchandise", (now, act) => {
  const next = change(now, act);
  // Finance counts till lines, so a closed report there would no longer be true.
  return typeof next !== "string" && next.till.slice(now.till.length).some((x) => isClosed(shownNow().finance, x.scope)) ? "Finance is closed for this episode. Reopen it there first." : next;
}, CURRENT_PERSON_ID);
