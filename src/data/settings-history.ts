"use client";

/** The history of settings that are only in this browser. Shared settings have theirs in the database. */
import { createSavedState } from "./saved-state";
import { changesOf, linesFor, type SettingsLine } from "./settings-changes";
import { settingsEntries } from "./shared-records";
import type { Settings } from "./settings";
import { CURRENT_PERSON_ID, personName } from "./work";

const KEEP = 500;
const store = createSavedState<SettingsLine[]>("fon-settings-history-v1", [], Array.isArray);
export const forgetSettingsHistory = store.reset;
export function noteSettings(before: Settings, now: Settings) {
  const act = { by: personName(CURRENT_PERSON_ID), at: new Date().toISOString() };
  const line = (kind: "user" | "rights", name: string, did: SettingsLine["did"], changes: string[]): SettingsLine => ({ id: crypto.randomUUID(), ...act, kind, name, scope: "company", did, changes });
  const users = now.users.flatMap((u) => { const old = before.users.find((x) => x.id === u.id); const changes = old ? changesOf(old, u) : []; return old && !changes.length ? [] : [line("user", u.name, old ? "changed" : "added", changes)]; });
  const rights = [...new Set([...Object.keys(before.grants), ...Object.keys(now.grants)])].filter((k) => before.grants[k] !== now.grants[k]);
  const say = (x?: string) => (x === "allow" ? "allowed" : x === "deny" ? "not allowed" : "as the role says");
  const lines = [...linesFor(settingsEntries(before), settingsEntries(now), act), ...users, ...rights.map((k) => { const [scope, subject, fn, right] = k.split("|"); return { ...line("rights", `${fn}, ${right}`, "changed", [`${subject.replace("role:", "Role ").replace("person:", "Person ")}: ${say(before.grants[k])} → ${say(now.grants[k])}`]), scope }; })];
  if (lines.length) store.set([...store.get(), ...lines].slice(-KEEP));
}
export const useSettingsHistory = store.use;
