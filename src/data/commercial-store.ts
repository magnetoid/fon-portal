"use client";

/** Sponsors, partners and consent for the screens. growth-store.ts keeps them. */
import type { Act, Case } from "./cases";
import { getCases, saveCases } from "./cases-store";
import { requestDeck, type Commercial } from "./commercial";
import type { Consent } from "./consent";
import { changeGrowth, resetParts, saveGrowth, shownNow, useGrowth } from "./growth-store";
import { CURRENT_PERSON_ID, type WorkItem } from "./work";
import { addItems } from "./work-store";

export const useCommercial = () => useGrowth().commercial;
export const useConsent = () => useGrowth().consent;
export const resetCommercial = () => resetParts("commercial", "consent");

const now = (): Act => ({ by: CURRENT_PERSON_ID, at: new Date().toISOString() });
/** Works on the latest saved state and returns the reason when nothing changed. */
export const changeCommercial = (change: (s: Commercial, act: Act) => Commercial | string, by: string = CURRENT_PERSON_ID) => changeGrowth("commercial", change, by);
export const changeConsent = (change: (s: Consent, act: Act) => Consent | string) => changeGrowth("consent", change, CURRENT_PERSON_ID);
/** For a won deal or an accepted form, which also opens a case. */
export function changeCommercialAndCases(change: (s: Commercial, cases: Case[], act: Act) => { commercial: Commercial; cases: Case[] } | string): string {
  const act = now(), next = change(shownNow().commercial, getCases(), act);
  if (typeof next === "string") return next;
  saveCases(next.cases);
  saveGrowth("commercial", next.commercial, act);
  return "";
}
export function askForDeck(work: WorkItem[], id: string, input: Parameters<typeof requestDeck>[3]): string {
  const act = now(), next = requestDeck(shownNow().commercial, work, id, input, act);
  if (typeof next === "string") return next;
  addItems([next.task]);
  saveGrowth("commercial", next.commercial, act);
  return "";
}
