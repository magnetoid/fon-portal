"use client";

/** Email drafts and the ones marked as sent, kept in this browser only. */
import { sendProblem, type Mail } from "./mail";
import { createSavedState } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Mail[]>("fon-mail-v1", [], (s) => Array.isArray(s) && s.every((m) => typeof m?.id === "string" && Array.isArray(m.assetIds)));
export const useMail = store.use;
export const resetMail = store.reset;
export const saveMail = (m: Mail) => store.set(store.get().some((x) => x.id === m.id) ? store.get().map((x) => (x.id === m.id ? m : x)) : [m, ...store.get()]);
export const removeMail = (id: string) => store.set(store.get().filter((m) => m.id !== id));
export function sendMail(m: Mail, sender: string): string {
  const problem = sendProblem(m, sender);
  if (!problem) saveMail({ ...m, sent: { by: CURRENT_PERSON_ID, at: new Date().toISOString(), sender, result: "Simulated. Gmail is not connected, so nothing left the portal." } });
  return problem;
}
