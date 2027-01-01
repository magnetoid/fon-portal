"use client";

/** Keeps templates, the letterhead, drafts of documents and ideas the same as in the database. Events have their own, in events-sync.ts. */
import { createRecordSync, keepApart } from "./record-sync";
import { getEpisodes, getSetup, onSetupChange, updateSetup } from "./setup-store";
import { isSharedSetup, setupEntries, setupName, toSetup, toSetupEntry, toSetupInput, type SavedSetup, type SetupEntry } from "./shared-setup";

const all = () => setupEntries(getSetup());
const setAll = (entries: SetupEntry[]) => updateSetup(toSetup(entries));
const sync = createRecordSync<SetupEntry, SavedSetup>({
  // An idea is saved while somebody types, so it waits a little longer.
  key: "fon-setup-sync-v1", url: "/api/records?part=setup", afterTyping: 1500, lookAgain: 60_000,
  all, setAll, onChange: onSetupChange, name: (e) => setupName(e.kind, e.recordId, e.record), isShared: (e) => isSharedSetup(e, getEpisodes()), toInput: toSetupInput, fromSaved: toSetupEntry,
  refusedNew: () => "It stays in this browser only.", join: "careful",
  onSwitch: keepApart("fon-setup-kept-v1", all, setAll),
});
export const syncSetup = sync.start;
/** Drafts hold fees and ideas hold budgets, so they leave this device with the person. */
export const forgetSetup = sync.forget;
