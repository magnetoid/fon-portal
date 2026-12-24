"use client";

/** Keeps sponsors, partners and consent in this browser only. The database will replace this file. */
import type { Act, Case } from "./cases";
import { getCases, saveCases } from "./cases-store";
import { requestDeck, type Commercial } from "./commercial";
import { EMPTY_COMMERCIAL, SAMPLE_COMMERCIAL } from "./commercial-sample";
import { SAMPLE_CONSENT, type Consent } from "./consent";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID, type WorkItem } from "./work";
import { addItems } from "./work-store";

const hasLists = (keys: string[]) => (s: unknown) => !!s && keys.every((k) => Array.isArray((s as Record<string, unknown>)[k]));
const store = createSavedState<Commercial>("fon-commercial-v1", SAMPLE_COMMERCIAL, hasLists(Object.keys(EMPTY_COMMERCIAL)));
const consent = createSavedState<Consent>("fon-consent-v1", SAMPLE_CONSENT, hasLists(["contacts", "wordings"]));
export const useCommercial = store.use;
export const useConsent = consent.use;
export const resetCommercial = () => { store.reset(); consent.reset(); };

const now = (by: string): Act => ({ by, at: new Date().toISOString() });
/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeCommercial(change: (s: Commercial, act: Act) => Commercial | string, by: string = CURRENT_PERSON_ID): string {
  const next = change(store.get(), now(by));
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
export function changeConsent(change: (s: Consent, act: Act) => Consent | string): string {
  const next = change(consent.get(), now(CURRENT_PERSON_ID));
  if (typeof next === "string") return next;
  consent.set(next);
  return "";
}
/** For a won deal or an accepted form, which also opens a case. */
export function changeCommercialAndCases(change: (s: Commercial, cases: Case[], act: Act) => { commercial: Commercial; cases: Case[] } | string): string {
  const next = change(store.get(), getCases(), now(CURRENT_PERSON_ID));
  if (typeof next === "string") return next;
  saveCases(next.cases);
  store.set(next.commercial);
  return "";
}
export function askForDeck(work: WorkItem[], id: string, input: Parameters<typeof requestDeck>[3]): string {
  const next = requestDeck(store.get(), work, id, input, now(CURRENT_PERSON_ID));
  if (typeof next === "string") return next;
  addItems([next.task]);
  store.set(next.commercial);
  return "";
}
