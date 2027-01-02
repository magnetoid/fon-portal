"use client";

/** Keeps pages, their comments and calendar dates the same as in the database. */
import { createRecordSync, keepApart, saySaveProblem } from "./record-sync";
import { same } from "./checks";
import { createSavedState } from "./saved-state";
import { getEpisodes } from "./setup-store";
import { isSharedPageEntry, pageEntries, pageEntryId, toEntryInput, toLists, toPageEntry, type PageEntry, type SavedEntry } from "./shared-pages";
import { getShared, onSharedChange, onSharedRemove, setShared } from "./shared-store";

const all = () => pageEntries(getShared());
function setAll(entries: PageEntry[]) {
  const lists = toLists(entries);
  // A link to a page that somebody deleted leads nowhere.
  setShared({ ...lists, links: lists.links.filter((x) => lists.pages.some((p) => p.id === x.pageId)) });
}
const titleOf = (pageId: string) => getShared().pages.find((p) => p.id === pageId)?.title ?? "a page";
const nameOf = (e: PageEntry) => (e.kind === "comment" ? `Your comment on ${titleOf(e.record.pageId)}` : e.kind === "link" ? `The link for ${e.record.audience}` : e.record.title);

/** What each person deleted here and the database does not know yet. */
const removed = createSavedState<Record<string, string[]>>("fon-pages-removed-v1", {}, (s) => !!s && typeof s === "object" && !Array.isArray(s));
let who = "";
const mine = () => removed.get()[who] ?? [];
const setMine = (ids: string[]) => { const { [who]: _old, ...others } = removed.get(); removed.set(ids.length ? { ...others, [who]: ids } : others); };

async function sendRemoved() {
  const person = who;
  for (const id of mine()) {
    const r = await fetch(`/api/pages?id=${encodeURIComponent(id)}`, { method: "DELETE", signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (person !== who || !r || r.status >= 500 || r.status === 401) return;
    setMine(mine().filter((x) => x !== id));
    // It comes back with the next answer.
    if (!r.ok) saySaveProblem(`It was not deleted. ${((await r.json().catch(() => ({}))) as { error?: string }).error ?? ""}`.trim());
  }
}

const sync = createRecordSync<PageEntry, SavedEntry>({
  key: "fon-pages-sync-v1", url: "/api/pages", afterTyping: 800, lookAgain: 20_000,
  all, setAll, name: nameOf, isShared: (e) => isSharedPageEntry(e, getShared(), getEpisodes()), toInput: toEntryInput, fromSaved: toPageEntry, onChange: onSharedChange,
  // The database writes down who and when.
  differs: (s, here) => s.kind === "link" && !same(s.record, here.record),
  parent: (e) => (e.kind === "link" ? pageEntryId("page", e.record.pageId) : e.kind !== "comment" ? null : e.record.parentId ? pageEntryId("comment", e.record.parentId) : pageEntryId("page", e.record.pageId)),
  within: (id) => all().filter((e) => (e.kind === "comment" || e.kind === "link") && pageEntryId("page", e.record.pageId) === id).map((e) => e.id),
  hidden: (s) => mine().includes(s.kind === "comment" || s.kind === "link" ? pageEntryId("page", s.record.pageId) : s.id),
  refusedNew: () => "It stays in this browser only.", join: "plain",
  also: sendRemoved, onSwitch: keepApart("fon-pages-kept-v1", all, setAll),
});

/** Starts for one person. Call the answer to stop. */
export function syncPages(personId: string): () => void {
  who = personId;
  const off = onSharedRemove((id) => { if (sync.isKnown(id) || sync.isWaiting(id)) { setMine([...mine(), id]); sync.poke(); } });
  const stop = sync.start(personId);
  return () => { off(); stop(); };
}

/** True when everything that was written on this page is in the database. It waits a few seconds for what is on its way. */
export async function pageSaved(pageId: string): Promise<boolean> {
  for (let i = 0; i < 25 && sync.isWaiting(pageEntryId("page", pageId)); i++) await new Promise((r) => setTimeout(r, 200));
  return !sync.isWaiting(pageEntryId("page", pageId));
}
export const readPagesAgain = () => sync.poke();
/** For paper. Empty for a page that is only in this browser. */
export function usePageVersion(pageId: string): string {
  const { n, waiting } = sync.useVersion(pageEntryId("page", pageId));
  return n ? `Version ${n}${waiting ? " with newer changes" : ""}` : "";
}
