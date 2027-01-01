"use client";

/** Keeps the shared part of the settings, company knowledge and the suggestions for it the same as in the database. */
import { getSuggestions, onSuggestionChange, setSuggestions } from "./knowledge-review-store";
import { createRecordSync, keepApart } from "./record-sync";
import { getSettings, onSettingsChange, setSettings } from "./settings-store";
import { getEpisodes } from "./setup-store";
import { entryId, isSharedEntry, nameOf, settingsEntries, suggestionEntries, toEntry, toRecordInput, toSettings, toSuggestions, type Entry, type SavedRecord } from "./shared-records";

const all = () => [...settingsEntries(getSettings()), ...suggestionEntries(getSuggestions())];
function setAll(entries: Entry[]) {
  setSettings(toSettings(entries, getSettings()));
  setSuggestions(toSuggestions(entries));
}

const sync = createRecordSync<Entry, SavedRecord>({
  key: "fon-settings-sync-v1", url: "/api/records", afterTyping: 300, lookAgain: 60_000,
  all, setAll, name: nameOf, isShared: (e) => isSharedEntry(e, getEpisodes()), toInput: toRecordInput, fromSaved: toEntry,
  onChange: (f) => { const offs = [onSettingsChange(f), onSuggestionChange((id) => f(entryId("suggestion", id)))]; return () => offs.forEach((off) => off()); },
  // Knowledge goes first, so that a suggestion never points at a record others cannot find.
  parent: (e) => (e.kind === "suggestion" && e.record.recordId ? entryId("knowledge", e.record.recordId) : null),
  within: (id) => all().filter((e) => e.kind === "suggestion" && entryId("knowledge", e.record.recordId) === id).map((e) => e.id),
  refusedNew: (e) => (e.kind === "knowledge" || e.kind === "suggestion" ? "It stays in this browser only." : "Your change stays in this browser only."),
  join: "careful",
  onSwitch: keepApart("fon-settings-kept-v1", all, setAll),
});
export const syncSettings = sync.start;
