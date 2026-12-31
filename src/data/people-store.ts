"use client";

/** Keeps people and hiring in this browser only. The database will replace this file. */
import type { Act, Case } from "./cases";
import { getCases, saveCases } from "./cases-store";
import { SAMPLE_HIRING, type Hiring, type NewApplication } from "./hiring";
import { newPerson, SAMPLE_PEOPLE, type People, type PeopleResult } from "./people";
import { createSavedState } from "./saved-state";
import type { Right } from "./settings";
import { queueSteps, useAccess } from "./settings-store";
import { episodeName } from "./setup-store";
import { hiringMessages } from "./step-mail";
import { CURRENT_PERSON_ID, type Scope } from "./work";

const lists = (o: unknown, keys: string[]) => !!o && keys.every((k) => Array.isArray((o as Record<string, unknown>)[k]));
const people = createSavedState<People>("fon-people-v1", SAMPLE_PEOPLE, (s) => Array.isArray(s) && s.length > 0 && s.every((p) => typeof p?.name === "string" && Array.isArray(p.places)));
const hiring = createSavedState<Hiring>("fon-hiring-v1", SAMPLE_HIRING, (s) => lists(s, ["vacancies", "candidates", "applications", "slots", "shifts", "hours"]));
/** What a visitor has typed on a job page so far. It stays in their browser until they send it. */
const drafts = createSavedState<Record<string, NewApplication>>("fon-job-drafts-v1", {}, (s) => !!s && typeof s === "object" && Object.values(s).every((d) => typeof d?.email === "string" && Array.isArray(d.answers)));
export const useJobDrafts = drafts.use;
export const saveJobDraft = (d: NewApplication) => drafts.set({ ...drafts.get(), [d.vacancyId]: d });
export const clearJobDraft = (vacancyId: string) => drafts.set(Object.fromEntries(Object.entries(drafts.get()).filter(([id]) => id !== vacancyId)));
export const usePeople = people.use;
/** Gives somebody who signs in for the first time a profile to fill in. What they already saved stays. */
export function keepProfile({ id, name, title }: { id: string; name: string; title: string }) {
  if (!people.get().some((p) => p.id === id)) people.set([...people.get(), { ...newPerson(id), name, title }]);
}
export const useHiring = hiring.use;
export const getHiring = hiring.get;
function saveHiring(next: Hiring) {
  const before = hiring.get();
  hiring.set(next);
  queueSteps((s) => hiringMessages(before, next, { ...s, episode: episodeName }));
}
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
  saveHiring(next);
  return "";
}
/** For the two changes that touch an application and its case together. */
export function changeBoth(change: (h: Hiring, cases: Case[], act: Act) => { hiring: Hiring; cases: Case[] } | string, by: string = CURRENT_PERSON_ID): string {
  const next = change(hiring.get(), getCases(), now(by));
  if (typeof next === "string") return next;
  // The hiring step writes the message. The case it opens or stops would only repeat it.
  saveCases(next.cases, false);
  saveHiring(next.hiring);
  return "";
}

export type PeopleFunction = "People & organisation" | "Crew & freelancers" | "Contracts & onboarding";
export const usePeopleAccess: (roleId: string) => (name: PeopleFunction, scope: Scope, right: Right) => boolean = useAccess;
