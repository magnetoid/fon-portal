"use client";

/** Reports in this browser. The words are small and stay with the other records; pictures need more room and go to the browser's own database. */
import { feedbackFile, pictureName, zip, type Feedback } from "./feedback";
import { createSavedState } from "./saved-state";

const store = createSavedState<Feedback[]>("fon-feedback-v1", [], (saved) => Array.isArray(saved) && saved.every((f) => typeof f?.id === "string" && typeof f.context?.path === "string"));
export const useFeedback = store.use;
export const resetFeedback = store.reset;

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
export const pictureOf = (id: string): Promise<Blob | undefined> => pictures<Blob | undefined>("readonly", (s) => s.get(id)).catch(() => undefined);

/** False when the picture did not fit. The words are saved either way. */
export async function addFeedback(f: Omit<Feedback, "picture">, picture: Blob | null): Promise<boolean> {
  let kept = false;
  if (picture) try { await pictures("readwrite", (s) => s.put(picture, f.id)); kept = true; } catch { /* Full or blocked. */ }
  store.set([{ ...f, picture: kept }, ...store.get()]);
  return kept || !picture;
}
export const markFeedback = (id: string, done: boolean) => store.set(store.get().map((f) => (f.id === id ? { ...f, done } : f)));
export async function removeFeedback(id: string) {
  store.set(store.get().filter((f) => f.id !== id));
  try { await pictures("readwrite", (s) => s.delete(id)); } catch { /* It was never kept. */ }
}

/** One ZIP with the reports in words and the pictures beside them. */
export async function downloadFeedback(list: Feedback[]) {
  const files: { name: string; bytes: Uint8Array }[] = [], shown: Feedback[] = [];
  for (const f of list) {
    const blob = f.picture ? await pictureOf(f.id) : undefined;
    shown.push({ ...f, picture: !!blob });
    if (blob) files.push({ name: pictureName(f), bytes: new Uint8Array(await blob.arrayBuffer()) });
  }
  const url = URL.createObjectURL(new Blob([zip([{ name: "feedback.md", bytes: new TextEncoder().encode(feedbackFile(shown)) }, ...files])], { type: "application/zip" }));
  Object.assign(document.createElement("a"), { href: url, download: `fon-feedback-${new Date().toISOString().slice(0, 10)}.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
