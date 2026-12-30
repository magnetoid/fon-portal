"use client";

/** Reports in this browser. For somebody who is signed in, feedback-sync.ts also keeps them in the database. The words are small and stay with the other records; pictures need more room and go to the browser's own database. */
import { feedbackFile, pictureName, zip, type Feedback } from "./feedback";
import { isSignedIn } from "./me";
import { saySaveProblem } from "./record-sync";
import { createSavedState, watched } from "./saved-state";
import { CURRENT_PERSON_ID } from "./work";

const store = createSavedState<Feedback[]>("fon-feedback-v1", [], (saved) => Array.isArray(saved) && saved.every((f) => typeof f?.id === "string" && typeof f.context?.path === "string"));
export const useFeedback = store.use;
export const resetFeedback = store.reset;
/** For feedback-sync.ts. */
export const getFeedback = store.get;
export const setFeedback = store.set;
const changes = watched<[id?: string]>();
export const onFeedbackChange = changes.on;

function pictures<T>(mode: IDBTransactionMode, use: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const open = indexedDB.open("fon-feedback", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("pictures");
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result, t = db.transaction("pictures", mode), asked = use(t.objectStore("pictures"));
      t.oncomplete = () => { db.close(); done(asked.result); };
      t.onabort = t.onerror = () => { db.close(); fail(t.error); };
    };
  });
}
export const keptPicture = (id: string): Promise<Blob | undefined> => pictures<Blob | undefined>("readonly", (s) => s.get(id)).catch(() => undefined);

export async function forgetPicture(id: string) {
  try { await pictures("readwrite", (s) => s.delete(id)); } catch { /* It was never kept. */ }
}
/** The picture from this browser, or from the database when somebody else took it. */
export async function pictureOf(f: Feedback): Promise<Blob | undefined> {
  const kept = await keptPicture(f.id);
  if (kept || !f.by) return kept;
  const r = await fetch(`/api/feedback/picture?id=${f.id}`).catch(() => null);
  return r?.ok ? r.blob() : undefined;
}

/** False when the picture did not fit. The words are saved either way. */
export async function addFeedback(f: Omit<Feedback, "picture">, picture: Blob | null): Promise<boolean> {
  let kept = false;
  if (picture) try { await pictures("readwrite", (s) => s.put(picture, f.id)); kept = true; } catch { /* Full or blocked. */ }
  store.set([{ ...f, picture: kept, ...(isSignedIn() ? { by: CURRENT_PERSON_ID, ...(kept ? { pictureUnsent: true as const } : {}) } : {}) }, ...store.get()]);
  changes.tell(f.id);
  return kept || !picture;
}
export function markFeedback(id: string, done: boolean) {
  store.set(store.get().map((f) => (f.id === id ? { ...f, done } : f)));
  changes.tell(id);
}
export async function removeFeedback(id: string) {
  if (isSignedIn() && store.get().find((f) => f.id === id)?.by) {
    // First where others see it. Otherwise it would come back here.
    const r = await fetch(`/api/feedback?id=${id}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return saySaveProblem("This feedback was not deleted. Try again in a moment.");
  }
  store.set(store.get().filter((f) => f.id !== id));
  await forgetPicture(id);
}

/** One ZIP with the reports in words and the pictures beside them. */
export async function downloadFeedback(list: Feedback[]) {
  const files: { name: string; bytes: Uint8Array }[] = [], shown: Feedback[] = [];
  for (const f of list) {
    const blob = f.picture ? await pictureOf(f) : undefined;
    shown.push({ ...f, picture: !!blob });
    if (blob) files.push({ name: pictureName(f), bytes: new Uint8Array(await blob.arrayBuffer()) });
  }
  const url = URL.createObjectURL(new Blob([zip([{ name: "feedback.md", bytes: new TextEncoder().encode(feedbackFile(shown)) }, ...files])], { type: "application/zip" }));
  Object.assign(document.createElement("a"), { href: url, download: `fon-feedback-${new Date().toISOString().slice(0, 10)}.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
