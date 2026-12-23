"use client";

/** Keeps people and hiring in this browser only. The database will replace this file. */
import type { Act, Case } from "./cases";
import { getCases, saveCases } from "./cases-store";
import { SAMPLE_HIRING, type Hiring } from "./hiring";
import { SAMPLE_PEOPLE, type People, type PeopleResult } from "./people";
import { createSavedState } from "./saved-state";
import { accessFor, FUNCTIONS, type Right } from "./settings";
import { useSettings } from "./settings-store";
import { CURRENT_PERSON_ID, type Scope } from "./work";

const lists = (o: unknown, keys: string[]) => !!o && keys.every((k) => Array.isArray((o as Record<string, unknown>)[k]));
const people = createSavedState<People>("fon-people-v1", SAMPLE_PEOPLE, (s) => Array.isArray(s) && s.length > 0 && s.every((p) => typeof p?.name === "string" && Array.isArray(p.places)));
const hiring = createSavedState<Hiring>("fon-hiring-v1", SAMPLE_HIRING, (s) => lists(s, ["vacancies", "candidates", "applications", "slots", "shifts", "hours"]));
export const usePeople = people.use;
export const useHiring = hiring.use;
export const resetPeople = () => { people.reset(); hiring.reset(); };

const now = (by: string): Act => ({ by, at: new Date().toISOString() });
/** Each change works on the latest saved state and returns the reason when nothing changed. */
export function changePeople(change: (p: People) => PeopleResult): string {
  const next = change(people.get());
  if (typeof next === "string") return next;
  people.set(next);
  return "";
}
export function changeHiring(change: (h: Hiring, act: Act, cases: Case[]) => Hiring | string, by: string = CURRENT_PERSON_ID): string {
  const next = change(hiring.get(), now(by), getCases());
  if (typeof next === "string") return next;
  hiring.set(next);
  return "";
}
/** For the two changes that touch an application and its case together. */
export function changeBoth(change: (h: Hiring, cases: Case[], act: Act) => { hiring: Hiring; cases: Case[] } | string, by: string = CURRENT_PERSON_ID): string {
  const next = change(hiring.get(), getCases(), now(by));
  if (typeof next === "string") return next;
  saveCases(next.cases);
  hiring.set(next.hiring);
  return "";
}

export type PeopleFunction = "People & organisation" | "Crew & freelancers" | "Contracts & onboarding";
/** Preview only, like every role in the portal. */
export function usePeopleAccess(roleId: string) {
  const { grants } = useSettings();
  return (name: PeopleFunction, scope: Scope, right: Right) => accessFor(grants, scope, { presetId: roleId }, FUNCTIONS.find((f) => f.name === name)!, right).allowed;
}
