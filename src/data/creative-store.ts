"use client";

/** Creative work for the screens of the portal. growth-store.ts keeps it, and the database for somebody who is signed in. */
import type { Act } from "./cases";
import { makePieces, type Creative } from "./creative";
import { changeGrowth, resetParts, useGrowth } from "./growth-store";
import { CURRENT_PERSON_ID, type WorkItem } from "./work";
import { addItems } from "./work-store";

export const useCreative = () => useGrowth().creative;
export const resetCreative = () => resetParts("creative");
/** Works on the latest saved state and returns the reason when nothing changed. */
export const changeCreative = (change: (s: Creative, act: Act) => Creative | string) => changeGrowth("creative", change, CURRENT_PERSON_ID);
/** The tasks first, because a piece without its task means nothing. */
export function makeWork(work: WorkItem[], outputId: string) {
  let items: WorkItem[] = [];
  changeCreative((s) => { const made = makePieces(s, work, outputId); items = made.items; return made.state; });
  if (items.length) addItems(items);
}
