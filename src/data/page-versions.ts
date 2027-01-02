"use client";

/** Earlier versions of a page. Shared pages have theirs in the database; pages that stay in this browser keep them here, by the same rule. */
import { same } from "./checks";
import { createSavedState } from "./saved-state";
import type { Block, Page } from "./shared";
import { CURRENT_PERSON_ID, personName } from "./work";

export type VersionText = { title: string; blocks: Block[] };
/** `by` is a name: that person may be gone from the list of colleagues. `n` is the number of the version. */
export type VersionLine = { id: number; n: number; at: string; by: string; title: string };

/* ---------- What is different ---------- */

export type Mark = "same" | "changed" | "gone";
/** Each part of the earlier version beside the page as it is now, and how many parts were added since. Moving a part changes nothing in it. */
export function compare(was: VersionText, now: VersionText): { marks: Map<string, Mark>; added: number; title: boolean; moved: boolean } {
  const here = new Map(now.blocks.map((b) => [b.id, b])), before = new Set(was.blocks.map((b) => b.id));
  const both = (list: Block[], other: { has(id: string): boolean }) => list.filter((b) => other.has(b.id)).map((b) => b.id).join();
  return {
    marks: new Map(was.blocks.map((b) => { const x = here.get(b.id); return [b.id, !x ? "gone" : same(x, b) ? "same" : "changed"]; })),
    added: now.blocks.filter((b) => !before.has(b.id)).length, title: was.title !== now.title, moved: both(was.blocks, here) !== both(now.blocks, before),
  };
}
const parts = (n: number) => `${n} ${n === 1 ? "part" : "parts"}`;
export function compareText(c: ReturnType<typeof compare>): string {
  const count = (m: Mark) => [...c.marks.values()].filter((x) => x === m).length, changed = count("changed"), gone = count("gone");
  const all = [c.title && "the title is different", changed && `${parts(changed)} changed`, gone && `${parts(gone)} ${gone === 1 ? "was" : "were"} deleted`, c.added && `${parts(c.added)} ${c.added === 1 ? "was" : "were"} added`, c.moved && "the order is different"].filter(Boolean);
  return all.length ? `Since then ${all.join(", ")}.` : "The page says the same now.";
}

/* ---------- Pages that are only in this browser ---------- */

const KEEP = 10, TURN = 15 * 60_000;
type Local = VersionText & { id: number; pageId: string; n: number; at: string; by: string; keptAt: string };
const store = createSavedState<Local[]>("fon-page-versions-v1", [], Array.isArray);
export const forgetPageVersions = store.reset;
/** Before a change. During a long turn it keeps one every fifteen minutes, and `always` before something is brought back. */
export function keepVersion(old: Page, always = false, now = new Date()) {
  const all = store.get(), mine = all.filter((x) => x.pageId === old.id), last = mine.at(-1);
  if (!always && last && now.getTime() - Date.parse(last.keptAt) < TURN) return;
  const next: Local = { id: Math.max(0, ...all.map((x) => x.id)) + 1, pageId: old.id, n: (last?.n ?? 0) + 1, title: old.title, blocks: old.blocks, at: old.updatedAt, by: last ? CURRENT_PERSON_ID : old.creatorId ?? "", keptAt: now.toISOString() };
  const drop = mine.length >= KEEP ? mine[0].id : 0;
  store.set([...all.filter((x) => x.id !== drop), next].slice(-KEEP * 10));
}
export const useLocalVersions = (pageId: string) => store.use().filter((x) => x.pageId === pageId).toReversed();
export const lineOf = (x: Local): VersionLine => ({ id: x.id, n: x.n, at: x.at, by: x.by ? personName(x.by) : "", title: x.title });
