"use client";

/** Keeps people and hiring in this browser. For somebody who is signed in, business-sync.ts and people-sync.ts also keep them in the database. */
import { useMemo } from "react";
import { tellChanges } from "./business-changes";
import type { Act, Case } from "./cases";
import { getCases, saveCases } from "./cases-store";
import { SAMPLE_HIRING, type Hiring, type NewApplication } from "./hiring";
import { isSignedIn } from "./me";
import { newPerson, SAMPLE_PEOPLE, type People, type PeopleResult } from "./people";
import { createSavedState, watched } from "./saved-state";
import type { Right } from "./settings";
import { queueSteps, useAccess } from "./settings-store";
import { episodeName } from "./setup-store";
import { shownPeople } from "./shared-people";
import { HIRING_LISTS, keepRest, resetTo, shownSite, siteId, type SiteKind } from "./shared-production";
import { hiringMessages } from "./step-mail";
import { CURRENT_PERSON_ID, type Scope } from "./work";

const lists = (o: unknown, keys: string[]) => !!o && keys.every((k) => Array.isArray((o as Record<string, unknown>)[k]));
const people = createSavedState<People>("fon-people-v1", SAMPLE_PEOPLE, (s) => Array.isArray(s) && s.length > 0 && s.every((p) => typeof p?.name === "string" && Array.isArray(p.places)));
const hiring = createSavedState<Hiring>("fon-hiring-v1", SAMPLE_HIRING, (s) => lists(s, ["vacancies", "candidates", "applications", "slots", "shifts", "hours"]));
/** What a visitor has typed on a job page so far. It stays in their browser until they send it. */
/** A CV that was sent already, and the secret that goes with it. Without an id it is only a sample. */
export type SentCv = { id: string; key: string; name: string };
export type JobDraft = NewApplication & { file?: SentCv };
const drafts = createSavedState<Record<string, JobDraft>>("fon-job-drafts-v1", {}, (s) => !!s && typeof s === "object" && Object.values(s).every((d) => typeof d?.email === "string" && Array.isArray(d.answers)));
export const useJobDrafts = drafts.use;
export const saveJobDraft = (d: JobDraft) => drafts.set({ ...drafts.get(), [d.vacancyId]: d });
export const clearJobDraft = (vacancyId: string) => drafts.set(Object.fromEntries(Object.entries(drafts.get()).filter(([id]) => id !== vacancyId)));
const changes = watched<[id?: string]>();
/** For people-sync.ts: which card a person changed, everything, and a change that came from the database. */
export const onPeopleChange = changes.on;
export const getPeople = people.get;
export const setPeople = people.set;
export function usePeople(): People {
  const all = people.use(), signedIn = isSignedIn();
  return useMemo(() => shownPeople(all, signedIn), [all, signedIn]);
}
/** Gives somebody who signs in for the first time a profile to fill in. What they already saved stays. */
export function keepProfile({ id, name, title }: { id: string; name: string; title: string }) {
  if (!people.get().some((p) => p.id === id)) people.set([...people.get(), { ...newPerson(id), name, title }]);
}
const shown = (h: Hiring) => shownSite(h, [], isSignedIn());
export function useHiring(): Hiring {
  const all = hiring.use();
  return useMemo(() => shownSite(all, [], false), [all]);
}
export const getHiring = () => shown(hiring.get());
/** For business-sync.ts: also what was removed here and is still on its way. */
export const getAllHiring = hiring.get;
export const setHiring = hiring.set;
function saveHiring(next: Hiring, act: Act) {
  const all = hiring.get(), before = shown(all), kept = keepRest(all, before, next, act);
  hiring.set(kept);
  for (const [kind, key] of Object.entries(HIRING_LISTS)) tellChanges(kind as SiteKind, all[key], kept[key], (x) => siteId(kind, x));
  queueSteps((s) => hiringMessages(before, next, { ...s, episode: episodeName }));
}
/** Brings back the samples. What is shared with others stays. */
export const resetPeople = () => {
  people.set(isSignedIn() ? [...SAMPLE_PEOPLE, ...people.get().filter((p) => !SAMPLE_PEOPLE.some((x) => x.id === p.id))] : SAMPLE_PEOPLE);
  hiring.set(resetTo(SAMPLE_HIRING, hiring.get(), isSignedIn()));
};

const now = (by: string): Act => ({ by, at: new Date().toISOString() });
/** Each change works on the latest saved state and returns the reason when nothing changed. */
export function changePeople(change: (p: People) => PeopleResult): string {
  const all = people.get(), before = shownPeople(all, isSignedIn()), next = change(before);
  if (typeof next === "string") return next;
  // Samples that stepped aside are not in the changed list, and nobody deletes a card.
  const now = new Map(next.map((p) => [p.id, p])), was = new Map(before.map((p) => [p.id, p])), old = new Set(all.map((p) => p.id));
  const kept = [...all.map((p) => { const x = now.get(p.id); return x && x !== was.get(p.id) ? x : p; }), ...next.filter((p) => !old.has(p.id))];
  people.set(kept);
  const same = new Set(all);
  kept.filter((p) => !same.has(p)).forEach((p) => changes.tell(p.id));
  return "";
}
export function changeHiring(change: (h: Hiring, act: Act, cases: Case[]) => Hiring | string, by: string = CURRENT_PERSON_ID): string {
  const act = now(by), next = change(getHiring(), act, getCases());
  if (typeof next === "string") return next;
  saveHiring(next, act);
  return "";
}
/** For the two changes that touch an application and its case together. */
export function changeBoth(change: (h: Hiring, cases: Case[], act: Act) => { hiring: Hiring; cases: Case[] } | string, by: string = CURRENT_PERSON_ID): string {
  const act = now(by), next = change(getHiring(), getCases(), act);
  if (typeof next === "string") return next;
  // The hiring step writes the message. The case it opens or stops would only repeat it.
  saveCases(next.cases, false);
  saveHiring(next.hiring, act);
  return "";
}

export type PeopleFunction = "People & organisation" | "Crew & freelancers" | "Contracts & onboarding";
export const usePeopleAccess: (roleId: string) => (name: PeopleFunction, scope: Scope, right: Right) => boolean = useAccess;
