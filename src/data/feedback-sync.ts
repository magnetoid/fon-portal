"use client";

/** Keeps the feedback of feedback-store.ts the same as in the database, and sends the pictures. */
import { forgetPicture, getFeedback, keptPicture, onFeedbackChange, setFeedback } from "./feedback-store";
import type { Feedback } from "./feedback";
import { createRecordSync, keepApart, saySaveProblem, TRYING } from "./record-sync";
import { toFeedback, toFeedbackInput, type SavedFeedback } from "./shared-feedback";

const byDate = (list: Feedback[]) => setFeedback(list.toSorted((a, b) => b.at.localeCompare(a.at)));
const change = (id: string, next: Partial<Feedback>) => setFeedback(getFeedback().map((f) => (f.id === id ? { ...f, ...next } : f)));

async function sendPictures() {
  for (const f of getFeedback().filter((x) => x.by && x.pictureUnsent)) {
    if (!sync.isKnown(f.id)) { if (!sync.isWaiting(f.id)) sync.touch(f.id); continue; }
    const picture = await keptPicture(f.id);
    if (!picture) { change(f.id, { picture: false, pictureUnsent: undefined }); continue; }
    const r = await fetch(`/api/feedback/picture?id=${f.id}`, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: picture, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!r || r.status >= 500 || r.status === 401) return saySaveProblem(`The picture of your feedback${TRYING}`);
    if (r.status === 424) continue;
    change(f.id, { picture: r.ok, pictureUnsent: undefined });
    // The database has it now. On a shared computer it should not stay behind.
    await forgetPicture(f.id);
    if (!r.ok) saySaveProblem("The picture of your feedback was not saved. Your words were.");
  }
}

const sync = createRecordSync<Feedback, SavedFeedback>({
  key: "fon-feedback-sync-v1", url: "/api/feedback", afterTyping: 100, lookAgain: 60_000,
  all: getFeedback, setAll: byDate, onChange: onFeedbackChange,
  name: () => "Your feedback",
  // What was written before sign-in reached feedback was promised to stay in this browser.
  isShared: (f) => !!f.by, toInput: toFeedbackInput, fromSaved: toFeedback,
  differs: (s, here) => s.picture !== (here.picture && !here.pictureUnsent),
  refusedNew: () => "It stays in this browser only.",
  also: sendPictures, onSwitch: keepApart("fon-feedback-kept-v1", getFeedback, byDate, (f) => !!f.pictureUnsent),
});
export const syncFeedback = sync.start;
