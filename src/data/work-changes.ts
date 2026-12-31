/** Who changed what on a task or project, in words. The server uses this too. */
import { formatDate, personName, scopeLabel, statusLabel, type ScopeOption, type Status, type WorkItem } from "./work";

const FIELDS = { title: "Title", status: "Status", ownerId: "Owner", due: "Due date", priority: "Priority", department: "Department", scope: "Episode", brief: "Brief", links: "Documents", after: "What it waits for" } as const;
type Field = keyof typeof FIELDS;
type Known = Pick<WorkItem, Field>;
export type Change = { field: Field; from: string; to: string };
/** `made` is the first line. `by` is a name: that person may be gone from the list of colleagues. */
export type HistoryLine = { id: string; at: string; by: string; made: boolean; changes: Change[] };

const asText = (x: unknown) => (Array.isArray(x) ? x.join() : typeof x === "string" ? x : "");
export const changesIn = (before: Partial<Known>, now: Partial<Known>): Change[] =>
  (Object.keys(FIELDS) as Field[]).map((field) => ({ field, from: asText(before[field]), to: asText(now[field]) })).filter((c) => c.from !== c.to);

/** One change in words. Long texts and lists only say that they changed. */
export function changeText({ field, from, to }: Change, scopes: ScopeOption[]): string {
  if (field === "brief" || field === "links" || field === "after") return `${FIELDS[field]} changed`;
  const say = (x: string) => {
    if (field === "ownerId") return personName(x || null);
    if (!x) return "nothing";
    return field === "status" ? statusLabel(x as Status) : field === "due" ? `${formatDate(x)} ${x.slice(0, 4)}` : field === "scope" ? scopeLabel(scopes, x) : x;
  };
  return `${FIELDS[field]}: ${say(from)} → ${say(to)}`;
}

/** A line of the database, as its server sends it. */
export type SavedLine = { id: number; at: string; who: string; before: Row | null; after: Row | null };
type Row = { title: string; status: Status; due: string | null; owner_id: string | null; scope_id: string; details: Partial<Known> & { role?: string } };
const known = ({ title, status, due, owner_id, scope_id, details }: Row): Partial<Known> => ({ title, status, due, ownerId: owner_id ?? details.role ?? null, scope: scope_id, priority: details.priority, department: details.department, brief: details.brief, links: details.links, after: details.after });
export const toHistory = (lines: SavedLine[]): HistoryLine[] =>
  lines.map((l) => ({ id: String(l.id), at: l.at, by: l.who || "Former colleague", made: !l.before, changes: l.before && l.after ? changesIn(known(l.before), known(l.after)) : [] })).filter((l) => l.made || l.changes.length);
