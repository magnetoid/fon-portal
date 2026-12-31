/** The list of work an episode needs, in versions. Existing tasks never disappear with a new version. */
import type { Act } from "./cases";
import { DELIVERABLES } from "./catalogue";
import { taskId, type Episode } from "./setup";
import type { WorkItem } from "./work";

/** Version 1 of an older episode has no author: nobody wrote it down then. */
export type ScopeVersion = { n: number; scope: string[]; note: string } & Act;
const KEEP = 30;
const nameOf = (id: string) => DELIVERABLES.find((d) => d.id === id)?.name ?? id;

export type ScopeChange = { id: string; name: string; /** There is already a task for it. */ task: boolean };
export function scopeChanges(e: Pick<Episode, "id" | "scope">, next: string[], work: Pick<WorkItem, "id">[]) {
  const line = (id: string): ScopeChange => ({ id, name: nameOf(id), task: work.some((w) => w.id === taskId(e.id, id)) });
  return { added: next.filter((id) => !e.scope.includes(id)).map(line), removed: e.scope.filter((id) => !next.includes(id)).map(line) };
}
export const scopeVersions = (e: Episode): ScopeVersion[] => e.scopeVersions ?? [{ n: 1, scope: e.scope, note: "", by: "", at: "" }];
/** Saves the list as the next version. The earlier ones stay. */
export function saveScope(e: Episode, next: string[], note: string, act: Act): Pick<Episode, "scope" | "scopeVersions"> | string {
  const { added, removed } = scopeChanges(e, next, []);
  if (!added.length && !removed.length) return "Nothing changed in the list.";
  const before = scopeVersions(e);
  return { scope: next, scopeVersions: [...before, { n: before.at(-1)!.n + 1, scope: next, note: note.trim(), ...act }].slice(-KEEP) };
}
