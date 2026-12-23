"use client";

/** Keeps the settings in this browser only. The database will replace this file. */
import { createSavedState } from "./saved-state";
import { fillIn, SAMPLE_SETTINGS, simulateDue, testValues, type EmailRule, type Settings } from "./settings";

const isSettings = (saved: unknown) => {
  const s = saved as Settings | null;
  return !!s?.defaults && !!s.grants && !!s.connections && [s.teams, s.users, s.rules, s.messages, s.knowledge].every(Array.isArray);
};
const store = createSavedState<Settings>("fon-settings-v1", SAMPLE_SETTINGS, isSettings);

export const useSettings = store.use;
export const resetSettings = store.reset;
export const updateSettings = (change: Partial<Settings>) => store.set({ ...store.get(), ...change });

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

export const runOutbox = () => updateSettings({ messages: simulateDue(store.get().messages, store.get().rules, Date.now()) });
