"use client";

/** Suggested changes, kept in this browser only. */
import { approve, suggest, type NewSuggestion, type Suggestion } from "./knowledge-review";
import { createSavedState } from "./saved-state";
import type { Knowledge } from "./settings";
import { saveRecord } from "./settings-store";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Suggestion[]>("fon-knowledge-review-v1", [], (s) => Array.isArray(s) && s.every((x) => typeof x?.id === "string" && typeof x.text === "string" && !!x.source));
export const useSuggestions = store.use;
export const resetSuggestions = store.reset;
export const actNow = () => ({ by: CURRENT_PERSON_ID, at: new Date().toISOString() });
const put = (s: Suggestion) => store.set(store.get().map((x) => (x.id === s.id ? s : x)));

/** Each returns the reason when nothing was saved. */
export function addSuggestion(records: Knowledge[], input: NewSuggestion): string {
  const next = suggest(records, store.get(), input, crypto.randomUUID(), actNow());
  if (typeof next === "string") return next;
  store.set(next);
  return "";
}
export function decide(next: Suggestion | string): string {
  if (typeof next === "string") return next;
  put(next);
  return "";
}
export function approveSuggestion(records: Knowledge[], s: Suggestion, text: string, owner: string): string {
  const next = approve(records, s, text, owner, actNow());
  if (typeof next === "string") return next;
  saveRecord("knowledge", next.record);
  put(next.suggestion);
  return "";
}
