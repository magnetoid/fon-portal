"use client";

/** Suggested changes, kept in this browser. For somebody who is signed in, settings-sync.ts also keeps them in the database. */
import { approve, suggest, type NewSuggestion, type Suggestion } from "./knowledge-review";
import { createSavedState, watched } from "./saved-state";
import type { Knowledge } from "./settings";
import { saveRecord } from "./settings-store";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Suggestion[]>("fon-knowledge-review-v1", [], (s) => Array.isArray(s) && s.every((x) => typeof x?.id === "string" && typeof x.text === "string" && !!x.source));
export const useSuggestions = store.use;
export const resetSuggestions = store.reset;
export const actNow = () => ({ by: CURRENT_PERSON_ID, at: new Date().toISOString() });
/** For settings-sync.ts. */
export const getSuggestions = store.get;
export const setSuggestions = store.set;
const changes = watched<[id: string]>();
export const onSuggestionChange = changes.on;
function put(s: Suggestion) {
  store.set(store.get().map((x) => (x.id === s.id ? s : x)));
  changes.tell(s.id);
}

/** Each returns the reason when nothing was saved. */
export function addSuggestion(records: Knowledge[], input: NewSuggestion): string {
  const next = suggest(records, store.get(), input, crypto.randomUUID(), actNow());
  if (typeof next === "string") return next;
  store.set(next);
  changes.tell(next[0].id);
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
