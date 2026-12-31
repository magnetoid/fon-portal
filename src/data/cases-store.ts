"use client";

/** Keeps the cases in this browser. For somebody who is signed in, business-sync.ts also keeps them in the database. */
import { useMemo } from "react";
import { keepShared, tellChanges } from "./business-changes";
import { SAMPLE_CASES, caseType, openCase, type Act, type Case, type NewCase, type Result } from "./cases";
import { accessOf } from "./me";
import { createSavedState } from "./saved-state";
import { FUNCTIONS, type Grants, type Right } from "./settings";
import { queueSteps, useSettings } from "./settings-store";
import { episodeName } from "./setup-store";
import { caseMessages } from "./step-mail";
import { CURRENT_PERSON_ID } from "./work";

const isCases = (saved: unknown) => Array.isArray(saved) && saved.every((c) => typeof c?.code === "string" && [c.items, c.documents, c.notes, c.messages, c.history].every(Array.isArray));
const store = createSavedState<Case[]>("fon-cases-v1", SAMPLE_CASES, isCases);
/** Brings back the samples. What is shared with others stays. */
export const resetCases = () => store.set(keepShared(SAMPLE_CASES, store.get()));
/** For an accepted offer, which opens a case and closes an application in one step. */
export const getCases = store.get;
/** Whatever the role may read: for checks before an episode is archived. */
export const useAllCases = store.use;
/** A change by a person, so others get it too. `mail` is off when the same step already writes its own message. */
export function saveCases(next: Case[], mail = true) {
  const before = store.get();
  store.set(next);
  tellChanges("case", before, next);
  if (mail) queueSteps((s) => caseMessages(before, next, { ...s, episode: episodeName }));
}
/** For business-sync.ts: a change that came from the database. */
export const setCases = store.set;

const now = (by: string): Act => ({ by, at: new Date().toISOString() });
/** Applies the change to the latest saved case. Returns the reason when nothing changed. */
export function changeCase(id: string, change: (c: Case, act: Act) => Result, by: string = CURRENT_PERSON_ID): string {
  const next = change(store.get().find((c) => c.id === id)!, now(by));
  if (typeof next === "string") return next;
  saveCases(store.get().map((c) => (c.id === id ? next : c)));
  return "";
}
export function startCase(input: NewCase): Result {
  const next = openCase(store.get(), input, now(CURRENT_PERSON_ID));
  if (typeof next !== "string") saveCases([...store.get(), next]);
  return next;
}

/** The case follows the permissions of its own function. For somebody who is signed in, the database checks them again. */
export const mayUseCase = (grants: Grants, roleId: string, c: Pick<Case, "typeId" | "scope">, right: Right) =>
  accessOf(grants, c.scope, roleId, FUNCTIONS.find((f) => f.name === caseType(c.typeId).fn)!, right).allowed;
export function useCases(roleId: string): Case[] {
  const cases = store.use();
  const { grants } = useSettings();
  return useMemo(() => cases.filter((c) => mayUseCase(grants, roleId, c, "read")), [cases, grants, roleId]);
}
