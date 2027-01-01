/** Reports, goals, followed differences, regular reports, entrance scans and broken sources between the portal and its database. */
import { act, amount, day, list, LONG, maybe, maybeDay, name, oneOf, orNull, same, shape, text, time, who, whole, yes, type Check } from "./checks";
import { isShared as isSharedEvent } from "./events";
import { METRICS, REPORTS, SOURCES, type Off, type Scan } from "./metrics";
import { isSharedId } from "./numbering";
import type { Look, Plan, Report, Reports, Target } from "./reports";
import type { Episode } from "./setup";
import { isRecord, isText } from "./shared-work";

/** Scans travel as the list they came in. */
export type ScanList = { id: string; scope: string; rows: Scan[] };
type Records = { report: Report; target: Target; look: Look; plan: Plan; scans: ScanList; off: Off };
export const REPORT_KINDS = ["report", "target", "look", "plan", "scans", "off"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export type ReportEntry = { [K in ReportKind]: { id: string; kind: K; recordId: string; scope: string; record: Records[K] } }[ReportKind];
export type ReportInputRow = { kind: ReportKind; recordId: string; scope: string; version: number; data: Record<string, unknown> };
export type SavedReportRow = ReportInputRow & { id: string };

export const reportId = (kind: ReportKind, recordId: string) => `${kind}:${recordId}`;
/** Samples count from one, so they never look like this. */
const isOurs = (kind: ReportKind, id: unknown) => (kind === "look" ? isText(id, 180) && /^l-[a-z0-9-]+$/.test(id) : isSharedId(id));
const known = new WeakMap<object, ReportEntry>();
/** The same record always gives the same entry, so a change is a new entry. */
function entry<K extends ReportKind>(kind: K, record: Records[K]): ReportEntry {
  const old = known.get(record);
  if (old) return old;
  const next = { id: reportId(kind, record.id!), kind, recordId: record.id!, scope: record.scope, record } as unknown as ReportEntry;
  known.set(record, next);
  return next;
}
const lists = new WeakMap<Scan, ScanList>();
function scanLists(scans: Scan[]): ScanList[] {
  const byBatch = Map.groupBy(scans.filter((x) => isOurs("scans", x.batch)), (x) => x.batch!);
  return [...byBatch].map(([id, rows]) => {
    const old = lists.get(rows[0]);
    if (old && old.rows.length === rows.length && old.rows.every((x, i) => x === rows[i])) return old;
    const next = { id, scope: rows[0].scope, rows };
    lists.set(rows[0], next);
    return next;
  });
}
/** Everything that is not a sample. */
export function reportEntries(s: Reports): ReportEntry[] {
  const of = <K extends ReportKind>(kind: K, all: Records[K][]) => all.filter((x) => isOurs(kind, x.id)).map((x) => entry(kind, x));
  return [...of("target", s.targets), ...of("report", s.reports), ...of("look", s.looks), ...of("plan", s.plans), ...of("scans", scanLists(s.scans)), ...of("off", s.off)];
}
/** The samples of this browser with what everybody shares after them. */
export function toReports(all: ReportEntry[], here: Reports): Reports {
  const of = <K extends ReportKind>(kind: K) => all.filter((e) => e.kind === kind).map((e) => e.record as Records[K]);
  const both = <T extends { id?: string }>(kind: ReportKind, mine: T[], shared: T[]) => [...mine.filter((x) => !isOurs(kind, x.id)), ...shared];
  const byTime = <T extends { at: string }>(x: T[]) => x.toSorted((a, b) => a.at.localeCompare(b.at));
  return {
    targets: both("target", here.targets, byTime(of("target"))), reports: both("report", here.reports, byTime(of("report"))), looks: both("look", here.looks, byTime(of("look"))),
    plans: both("plan", here.plans, of("plan")), off: both("off", here.off, byTime(of("off"))), scans: [...here.scans.filter((x) => !isOurs("scans", x.batch)), ...of("scans").flatMap((x) => x.rows)],
  };
}
export const isSharedReport = (e: ReportEntry, episodes: Episode[]) => e.scope === "company" || episodes.some((x) => x.id === e.scope && isSharedEvent(x));
export function toReportInput(e: ReportEntry, version: number): ReportInputRow {
  const { id: _id, scope: _scope, ...data } = e.record as Record<string, unknown>;
  if (e.kind === "scans") data.rows = e.record.rows.map(({ scope: _s, batch: _b, ...x }) => x);
  return { kind: e.kind, recordId: e.recordId, scope: e.scope, version, data };
}
export function toReportEntry(s: SavedReportRow): ReportEntry {
  const record = { ...s.data, id: s.recordId, scope: s.scope } as Record<string, unknown>;
  if (s.kind === "scans") record.rows = (s.data.rows as Scan[]).map((x) => ({ ...x, scope: s.scope, batch: s.recordId }));
  const next = entry(s.kind, record as never);
  if (next.kind === "scans") lists.set(next.record.rows[0], next.record);
  return next;
}
/** The database gives numbers and times, and hides figures when somebody loses a right, all without a new version. */
export const differs = (s: SavedReportRow, here: ReportEntry) => !same(s.data, toReportInput(here, 0).data);
export function reportName(e: ReportEntry): string {
  switch (e.kind) {
    case "report": return `Report ${e.record.n}`;
    case "target": return `The goal for ${METRICS.find((m) => m.id === e.record.metricId)?.name ?? "a figure"}`;
    case "look": return e.record.title;
    case "plan": return "The regular report";
    case "scans": return "The list of scans";
    case "off": return `The note about ${SOURCES.find((x) => x.id === e.record.source)?.label ?? "a source"}`;
  }
}

/* ---------- What the portal's server accepts ---------- */

const number: Check = (x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) < 1e12;
const metricId = oneOf(METRICS.map((m) => m.id)), part = oneOf(REPORTS.map((r) => r.id)), source = oneOf(SOURCES.map((x) => x.id)), key: Check = (x) => isText(x, 200) && /^[a-z0-9-]+\|(metric|source)\|[a-z0-9-]+$/.test(x);
/** Other people click these. They only lead to pages of the portal. */
const page: Check = (x) => x === "" || (isText(x, 2000) && /^\/(?![/\\])/.test(x));
const goal = orNull(shape({ value: number, label: text(5000), due: maybeDay }));
const parts: Check = (x) => list(part, REPORTS.length)(x) && !!(x as unknown[]).length;
const frozen = shape({
  id: metricId, state: oneOf(["ok", "partial", "none", "empty", "hidden"]), value: orNull(number), asOf: text(80), notes: list(text(5000), 500), goal,
  records: list(shape({ id: text(300), label: text(2000), value: orNull(number), href: page }), 20_000),
  report: part, name, unit: oneOf(["count", "eur", "percent", "times"]), version: whole, counts: text(2000), per: text(2000), leavesOut: text(2000), owner: who,
});
const CHECKS: Record<ReportKind, Check> = {
  report: shape({
    n: whole, from: maybeDay, to: maybeDay, channel: text(200), reports: parts, cutoff: day, note: LONG, replaces: text(80), ...act, values: list(frozen, 200),
    sources: list(shape({ id: source, state: oneOf(["fresh", "old", "off", "none"]), lastDay: text(20), reason: LONG }), 20), looks: list(shape({ key, title: text(), evidence: LONG, state: LONG }), 500),
  }),
  target: shape({ metricId, value: number, due: maybeDay, note: (x) => LONG(x) && !!(x as string).trim(), removed: yes, ...act }),
  look: shape({
    key, title: name, evidence: LONG, severity: oneOf(["high", "normal"]), ownerId: name, due: day, taskId: name, seen: list(shape(act), 1000), ...act,
    closed: orNull(shape({ how: oneOf(["fixed", "accepted"]), text: (x) => LONG(x) && !!(x as string).trim(), evidence: LONG, ...act })),
  }),
  plan: shape({ reports: parts, every: (x) => whole(x) && amount(x) && (x as number) > 0 && (x as number) <= 366, next: day, ownerId: name, forIds: list(name, 500), stopped: yes }),
  scans: shape({ rows: (x) => list(shape({ id: name, order: name, ticket: name, person: text(), time: (t) => isText(t, 40) && !Number.isNaN(Date.parse(t)) }), 500)(x) && !!(x as unknown[]).length }),
  off: shape({ source, reason: name, ...act, back: orNull(time) }),
};
export function isReportInput(x: unknown): x is ReportInputRow {
  return isRecord(x) && REPORT_KINDS.includes(x.kind as ReportKind) && isOurs(x.kind as ReportKind, x.recordId) && isText(x.scope, 80) && whole(x.version) && Object.keys(x).length === 5 && maybe(CHECKS[x.kind as ReportKind])(x.data) && isRecord(x.data);
}
