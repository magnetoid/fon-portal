"use client";

/** Keeps the access of outside people in this browser only. The database will replace this file. */
import { useMemo } from "react";
import { PARTY, type Act } from "./cases";
import { getCases } from "./cases-store";
import { useFinance, useSources } from "./finance-store";
import { apply } from "./hiring";
import { changeHiring } from "./people-store";
import { addApplication, contactOf, stateOf, type Draft, type Portal, type Sources } from "./portal";
import { EMPTY_PORTAL, SAMPLE_PORTAL } from "./portal-sample";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Portal>("fon-portal-v1", SAMPLE_PORTAL, (s) => !!s && Object.keys(EMPTY_PORTAL).every((k) => Array.isArray((s as Record<string, unknown>)[k])));
export const usePortal = store.use;
export const resetPortal = store.reset;

export function usePortalData(): Sources {
  const portal = store.use();
  const { cases, hiring, artists, purchasing, commercial, production, episodes } = useSources();
  const finance = useFinance();
  return useMemo(() => ({ portal, cases, hiring, artists, purchasing, commercial, production, episodes, finance }), [portal, cases, hiring, artists, purchasing, commercial, production, episodes, finance]);
}
/** Works on the latest saved state and returns the reason when nothing changed. `d` brings the records of the other modules. */
export function changePortal(d: Sources, change: (d: Sources, act: Act) => Portal | string, by: string = CURRENT_PERSON_ID): string {
  const next = change({ ...d, portal: store.get(), cases: getCases() }, { by, at: new Date().toISOString() });
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
/** Sends an application for the person who is signed in. Their name and email come from the access, never from the form. */
export function sendApplication(accessId: string, draft: Draft, today: string): string {
  const access = store.get().accesses.find((a) => a.id === accessId);
  if (!access || access.contactId !== draft.contactId || stateOf(access, today) !== "active") return "Your access has ended.";
  const { name, email } = contactOf(store.get(), access);
  return changeHiring((h, act) => {
    const next = apply(h, { ...draft, name, email }, today, act);
    if (typeof next !== "string") store.set(addApplication(store.get(), draft.contactId, next.applications.at(-1)!, next.vacancies.find((v) => v.id === draft.vacancyId)!.scope, today, act));
    return next;
  }, PARTY);
}
