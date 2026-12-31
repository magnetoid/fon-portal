"use client";

/** Keeps the settings in this browser. For somebody who is signed in, settings-sync.ts also keeps most of them in the database. */
import { accessOf, colleagues, isSignedIn } from "./me";
import { createSavedState, watched } from "./saved-state";
import { forgetSettingsHistory, noteSettings } from "./settings-history";
import { settingsEntries } from "./shared-records";
import { CURRENT_PERSON_ID, type Scope } from "./work";
import { fillIn, FUNCTIONS, SAMPLE_SETTINGS, testValues, type EmailRule, type Message, type Right, type Settings } from "./settings";

const isSettings = (saved: unknown) => {
  const s = saved as Settings | null;
  return !!s?.defaults && !!s.grants && !!s.connections && [s.teams, s.users, s.rules, s.messages, s.knowledge].every(Array.isArray);
};
const store = createSavedState<Settings>("fon-settings-v1", SAMPLE_SETTINGS, isSettings);

export const useSettings = store.use;
/** What the person, or the previewed role, may do in one place. It tidies the screens; the database checks for itself. */
export function useAccess(roleId: string) {
  const { grants } = store.use();
  return (name: string, scope: Scope, right: Right) => accessOf(grants, scope, roleId, FUNCTIONS.find((f) => f.name === name)!, right).allowed;
}
/** Real people when somebody is signed in, the samples otherwise. */
export function useTeams() {
  const { teams, users } = store.use();
  const people = isSignedIn() ? colleagues().map((c) => ({ id: c.id, name: c.name, teamId: c.team ?? "" })) : users;
  return { teams, members: (teamId: string) => people.filter((p) => p.teamId === teamId), mine: teams.find((t) => t.id === people.find((p) => p.id === CURRENT_PERSON_ID)?.teamId) };
}
/** For settings-sync.ts: all settings, a change that came from the database, and which record a person changed. */
export const getSettings = store.get;
export const setSettings = store.set;
const changes = watched<[id?: string]>();
export const onSettingsChange = changes.on;
/** Brings back the sample. What is shared with others comes back from the database. */
export function resetSettings() { store.reset(); forgetSettingsHistory(); changes.tell(); }
export function updateSettings(change: Partial<Settings>) {
  const old = store.get();
  const before = new Set(settingsEntries(old));
  store.set({ ...old, ...change });
  if (!isSignedIn()) noteSettings(old, store.get());
  settingsEntries(store.get()).filter((e) => !before.has(e)).forEach((e) => changes.tell(e.id));
}

type Lists = "teams" | "users" | "rules" | "knowledge";
/** Replaces the record with the same id, or adds it. */
export function saveRecord<K extends Lists>(list: K, record: Settings[K][number]) {
  const all = store.get()[list] as { id: string }[];
  const next = all.some((r) => r.id === record.id) ? all.map((r) => (r.id === record.id ? record : r)) : [...all, record];
  updateSettings({ [list]: next } as Partial<Settings>);
}

export function queueTest(rule: EmailRule) {
  const { defaults, messages } = store.get();
  const values = testValues(rule, defaults);
  const due = Date.now() + (rule.delay ?? defaults.delay) * 60_000;
  updateSettings({
    messages: [...messages, { id: crypto.randomUUID(), ruleId: rule.id, subject: fillIn(rule.subject, values), body: fillIn(rule.body, values), sender: defaults.sender, dueAt: new Date(due).toISOString(), outcome: null, reason: "" }],
  });
}

/** Adds the messages that a step in a case or in hiring asks for. */
export function queueSteps(make: (s: Settings) => Message[]) {
  const found = make(store.get());
  if (found.length) updateSettings({ messages: [...store.get().messages, ...found] });
}
