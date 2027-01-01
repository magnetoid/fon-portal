/**
 * Saved reports, differences somebody has to look at, goals, regular reports and entrance scans.
 * A saved report never changes. Every change returns a new state, or a sentence that says why nothing changed.
 */
import type { Act } from "./cases";
import { ordersOf } from "./credit";
import { toCsv } from "./csv";
import { splitRow, type Finance } from "./finance";
import { isSignedIn } from "./me";
import { cents } from "./money";
import { hasDay, mayRead, measure, metric, METRICS, REPORTS, SOURCES, sourceState, unitText, valueText, type Data, type Goal, type May, type Metric, type Off, type Query, type ReportId, type Scan, type SourceId, type SourceState, type Unit, type Value } from "./metrics";
import { batched, nextId, tag } from "./numbering";
import { addDays, createItem, formatDate, personName, type Scope, type WorkItem } from "./work";

/** What a figure was and how it was worked out on that day. */
export type Frozen = Value & { report: ReportId; name: string; unit: Unit; version: number; counts: string; per: string; leavesOut: string; owner: string };
export type Report = Query & { id: string; n: number; reports: ReportId[]; cutoff: string; sources: SourceState[]; values: Frozen[]; looks: { key: string; title: string; evidence: string; state: string }[]; note: string; replaces: string } & Act;
export type Target = { /** Missing in the samples. */ id?: string; metricId: string; scope: Scope; value: number; due: string | null; note: string; removed: boolean } & Act;
export type Severity = "high" | "normal";
/** One difference that somebody follows up. `taskId` is its only task. */
export type Look = { id: string; key: string; scope: Scope; title: string; evidence: string; severity: Severity; ownerId: string; due: string; taskId: string; seen: Act[]; closed: null | ({ how: "fixed" | "accepted"; text: string; evidence: string } & Act) } & Act;
export type Plan = { id: string; scope: Scope; reports: ReportId[]; every: number; next: string; ownerId: string; forIds: string[]; stopped: boolean };
export type Reports = { reports: Report[]; targets: Target[]; looks: Look[]; plans: Plan[]; scans: Scan[]; off: Off[] };
export const EMPTY_REPORTS: Reports = { reports: [], targets: [], looks: [], plans: [], scans: [], off: [] };
export type R = Reports | string;

/* ---------- Goals ---------- */

export const targetOf = (s: Reports, scope: Scope, metricId: string) => { const t = s.targets.findLast((x) => x.scope === scope && x.metricId === metricId); return t && !t.removed ? t : undefined; };
export function setTarget(s: Reports, input: { metricId: string; scope: Scope; value: number | null; due: string | null; note: string }, act: Act): R {
  if (!metric(input.metricId)) return "Choose a figure.";
  if (input.value === null || !Number.isFinite(input.value)) return "Enter the goal.";
  if (!input.note.trim()) return "Say where this goal comes from.";
  return { ...s, targets: [...s.targets, { ...tag("t", s.targets), ...input, value: input.value, note: input.note.trim(), removed: false, ...act }] };
}
export const removeTarget = (s: Reports, scope: Scope, metricId: string, act: Act): R => { const t = targetOf(s, scope, metricId); return t ? { ...s, targets: [...s.targets, { ...t, ...tag("t", s.targets), removed: true, ...act }] } : "There is no goal of your own."; };

/** All figures of an event, with the goals people set in place of the ones from the plan. A goal is for the whole event, so a period has none. */
export function valuesOf(s: Reports, d: Data, q: Query, may: May, reports: readonly ReportId[] = REPORTS.map((r) => r.id)): Value[] {
  return METRICS.filter((m) => reports.includes(m.report)).map((m) => {
    const v = measure(m, d, q, may);
    if (v.state === "hidden") return v;
    if ((m.period && (q.from || q.to)) || (m.channel && q.channel)) return { ...v, goal: null };
    const t = targetOf(s, q.scope, m.id);
    return t ? { ...v, goal: { value: t.value, label: t.note, due: t.due } } : v;
  });
}
export const known = (v: Pick<Value, "state" | "value">) => (v.state === "ok" || v.state === "partial") && v.value !== null;
/** The days just before a period, as many as the period has. */
export function periodBefore(from: string, to: string): { from: string; to: string } {
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  return { from: addDays(from, -days), to: addDays(from, -1) };
}
/** The first figure minus the second. Null when one of them is not known, because a gap is not a zero. */
export function gapText(a: Pick<Value, "state" | "value">, b: Pick<Value, "state" | "value">, unit: Unit): string | null {
  if (!known(a) || !known(b)) return null;
  const gap = cents(a.value! - b.value!);
  if (!gap) return "No change";
  const size = unitText(unit === "percent" ? "count" : unit, Math.abs(gap));
  const share = unit !== "percent" && b.value! > 0 ? `, ${gap > 0 ? "+" : "−"}${Math.round(Math.abs(gap / b.value!) * 100)}%` : "";
  return `${gap > 0 ? "+" : "−"}${size}${unit === "percent" ? " points" : ""}${share}`;
}
/** How far a figure is on the wrong side of its goal. Null when it is not, or when nobody can say. */
export function behind(v: Pick<Value, "state" | "value" | "goal">, better: Metric["better"]): number | null {
  if (!known(v) || !v.goal || !better) return null;
  const gap = better === "more" ? cents(v.goal.value - v.value!) : cents(v.value! - v.goal.value);
  return gap > 0 ? gap : null;
}
const isDue = (g: Goal, today: string) => !g.due || (!!today && g.due <= today);
export const goalText = (g: Goal, unit: Unit) => `${unitText(unit, g.value)}${hasDay(g) ? ` by ${formatDate(g.due!)}` : ""}`;

/* ---------- Differences ---------- */

export type Found = { key: string; scope: Scope; title: string; evidence: string; severity: Severity; ownerId: string; href: string };
const lookKey = (scope: Scope, kind: "metric" | "source", id: string) => `${scope}|${kind}|${id}`;
export const reportHref = (scope: Scope, report: ReportId, metricId = "") => `/reports?view=report&report=${report}&episode=${scope}${metricId ? `&metric=${metricId}` : ""}`;
/** What is wrong now: a goal that is due and not reached, and a source that is off, old or silent after the event. A gap is a question, never a cause. */
export function findings(d: Data, scope: Scope, values: Value[]): Found[] {
  const date = d.src.episodes.find((e) => e.id === scope)?.date;
  const over = !!date && !!d.today && date < d.today;
  const sources = SOURCES.map((x) => ({ x, st: sourceState(d, scope, x.id) })).filter(({ st }) => st.state === "off" || st.state === "old" || (st.state === "none" && over)).map(({ x, st }): Found => ({
    key: lookKey(scope, "source", x.id), scope, title: x.label, severity: st.state === "old" ? "normal" : "high", ownerId: x.ownerId, href: `/reports?view=sources&episode=${scope}`,
    evidence: st.state === "off" ? `Does not work: ${st.reason}` : st.state === "old" ? `Nothing new since ${formatDate(st.lastDay)}` : "Nothing arrived for this event",
  }));
  const gaps = values.flatMap((v): Found[] => {
    const m = metric(v.id)!;
    const gap = behind(v, m.better);
    if (gap === null || !isDue(v.goal!, d.today)) return [];
    return [{ key: lookKey(scope, "metric", m.id), scope, title: m.name, severity: !v.goal!.value || gap / Math.abs(v.goal!.value) >= 0.25 ? "high" : "normal", ownerId: m.owner, href: reportHref(scope, m.report, m.id), evidence: `${valueText(v, m.unit)}, goal ${goalText(v.goal!, m.unit)}` }];
  });
  return [...sources, ...gaps].toSorted((a, b) => Number(b.severity === "high") - Number(a.severity === "high"));
}
/** A figure the person may not read stays hidden here too. */
export const mayLook = (key: string, may: May) => { const [scope, kind, id] = key.split("|"); const m = metric(id); return kind !== "metric" || (!!m && mayRead(m, scope, may)); };
export const openLook = (s: Reports, key: string) => s.looks.find((x) => x.key === key && !x.closed);
/** An accepted difference stays quiet until its figures change. */
export const accepted = (s: Reports, f: Pick<Found, "key" | "evidence">) => { const x = s.looks.findLast((y) => y.key === f.key); return x?.closed?.how === "accepted" && x.closed.evidence === f.evidence ? x : undefined; };
export const newFindings = (s: Reports, found: Found[]) => found.filter((f) => !openLook(s, f.key) && !accepted(s, f));

/** One difference gets one task. Making the report again adds nothing. */
export function follow(s: Reports, f: Found, input: { ownerId: string; due: string | null }, today: string, act: Act): { reports: Reports; task: WorkItem } | string {
  if (openLook(s, f.key)) return "Somebody already follows this.";
  if (!input.ownerId) return "Choose who looks at it.";
  if (!input.due) return "Choose a day.";
  if (today && input.due < today) return "Choose a day that is not over.";
  // Two people who follow the same difference in the same moment write the same record, so only one task stays.
  const id = isSignedIn() ? `l-${f.key.replaceAll("|", "-")}-${s.looks.filter((x) => x.key === f.key).length + 1}` : nextId("l", s.looks);
  const task = createItem(`look-${id}`, { type: "task", title: `Look at: ${f.title}`, scope: f.scope, ownerId: input.ownerId, due: input.due, priority: f.severity === "high" ? "High" : "Normal", department: "Digital", brief: `${f.evidence}. Found in the reports on ${formatDate(act.at.slice(0, 10))}.`, links: [] });
  return { reports: { ...s, looks: [...s.looks, { id, key: f.key, scope: f.scope, title: f.title, evidence: f.evidence, severity: f.severity, ownerId: input.ownerId, due: input.due, taskId: task.id, seen: [], closed: null, ...act }] }, task };
}
const putLook = (s: Reports, x: Look): Reports => ({ ...s, looks: s.looks.map((y) => (y.id === x.id ? x : y)) });
export function markSeen(s: Reports, id: string, act: Act): R {
  const x = s.looks.find((y) => y.id === id);
  if (!x) return "This is no longer here.";
  return x.seen.some((y) => y.by === act.by) ? "You have already seen this." : putLook(s, { ...x, seen: [...x.seen, act] });
}
/** `now` is what the reports find at this moment. Something that is still there cannot be called fixed. */
export function closeLook(s: Reports, id: string, how: "fixed" | "accepted", text: string, now: Found[], act: Act): R {
  const x = s.looks.find((y) => y.id === id);
  if (!x || x.closed) return "This is already closed.";
  if (!text.trim()) return how === "fixed" ? "Write what was done." : "Write why this is acceptable.";
  const still = now.find((f) => f.key === x.key);
  if (how === "fixed" && still) return `It is still there: ${still.evidence}. Accept it with a reason, or fix it first.`;
  return putLook(s, { ...x, closed: { how, text: text.trim(), evidence: still?.evidence ?? x.evidence, ...act } });
}

/* ---------- Saved reports ---------- */

export const TOO_MANY = "The list of records was too long to keep";
/** A report travels as one record. When the lists behind its figures are too long for that, the longest are left out and the report says so. The figures stay. */
function fitting(values: Frozen[]): Frozen[] {
  const size = (x: unknown) => JSON.stringify(x).length, out = [...values];
  while (size(out) > 700_000) {
    const i = out.reduce((best, v, at) => (size(v.records) > size(out[best].records) ? at : best), 0);
    if (!out[i].records.length) break;
    out[i] = { ...out[i], records: [], notes: [...out[i].notes, TOO_MANY] };
  }
  return out;
}

export type ReportInput = Query & { reports: ReportId[]; note: string; replaces: string; planId?: string };
/** Keeps the figures, how each one was worked out, how far every source went and what was open. */
export function makeReport(s: Reports, d: Data, input: ReportInput, may: May, act: Act): R {
  if (!d.today) return "Try again in a moment.";
  if (!input.reports.length) return "Choose at least one part.";
  if (input.from && input.to && input.from > input.to) return "The first day is after the last day.";
  const old = s.reports.find((x) => x.id === input.replaces);
  if (input.replaces && (!old || old.scope !== input.scope)) return "Choose a report of this event.";
  if (old && s.reports.some((x) => x.replaces === old.id)) return `Report ${old.n} was already replaced.`;
  if (old && !input.note.trim()) return "Say what is corrected.";
  const { reports, note, replaces, planId, ...q } = input;
  const values = valuesOf(s, d, q, may, reports).map((v): Frozen => { const m = metric(v.id)!; return { ...v, report: m.report, name: m.name, unit: m.unit, version: m.version, counts: m.counts, per: m.per, leavesOut: m.leavesOut, owner: m.owner }; });
  const used = new Set(values.flatMap((v) => metric(v.id)!.sources));
  const found = findings(d, q.scope, valuesOf(s, d, { ...q, from: null, to: null, channel: "" }, may, reports)).filter((f) => { const [, kind, id] = f.key.split("|"); return kind === "metric" || used.has(id as SourceId); });
  const looks = found.map((f) => { const x = openLook(s, f.key); const ok = accepted(s, f); return { key: f.key, title: f.title, evidence: f.evidence, state: x ? `${personName(x.ownerId)} looks at it, by ${formatDate(x.due)}` : ok ? `Accepted: ${ok.closed!.text}` : "Nobody looks at it yet" }; });
  // What was closed since the last report belongs into the next one.
  const last = s.reports.findLast((x) => x.scope === q.scope);
  const done = s.looks.filter((x) => x.scope === q.scope && x.closed && (!last || x.closed.at > last.at) && !looks.some((y) => y.key === x.key) && (x.key.split("|")[1] === "source" ? used.has(x.key.split("|")[2] as SourceId) : values.some((v) => v.id === x.key.split("|")[2]))).map((x) => ({ key: x.key, title: x.title, evidence: x.evidence, state: `${x.closed!.how === "fixed" ? "Fixed" : "Accepted"}: ${x.closed!.text}` }));
  const report: Report = { ...q, id: nextId("r", s.reports), n: s.reports.filter((x) => x.scope === q.scope).length + 1, reports, cutoff: d.today, sources: [...used].map((id) => sourceState(d, q.scope, id)), values: fitting(values), looks: [...looks, ...done], note: note.trim(), replaces, ...act };
  const plans = s.plans.map((p) => { if (p.id !== planId) return p; let next = p.next; while (next <= d.today) next = addDays(next, p.every); return { ...p, next }; });
  return { ...s, reports: [...s.reports, report], plans };
}
/** Access is checked when the report is opened, not when it was made. */
export const readable = (r: Report, may: May): Frozen[] => r.values.map((v) => { const m = metric(v.id); return m && mayRead(m, r.scope, may) ? v : { ...v, state: "hidden", value: null, records: [], notes: [], goal: null, asOf: "" }; });

export type Change = { id: string; name: string; owner: string; from: string; to: string; lines: string[]; note: string };
/** What is different, as arithmetic. The records show which ones came, went or changed. They do not show why. */
export function changesBetween(before: Frozen[], now: Frozen[]): Change[] {
  return now.flatMap((b) => {
    const a = before.find((x) => x.id === b.id);
    if (!a || a.state === "hidden" || b.state === "hidden" || (a.state === b.state && a.value === b.value && a.version === b.version)) return [];
    const show = (n: number | null) => (n === null ? "not known" : unitText(b.unit === "percent" || b.unit === "times" ? "count" : b.unit, n));
    const lines = [a, b].some((x) => x.notes.includes(TOO_MANY)) ? [] : [
      ...b.records.filter((r) => !a.records.some((x) => x.id === r.id)).map((r) => `New: ${r.label}, ${show(r.value)}`),
      ...a.records.filter((r) => !b.records.some((x) => x.id === r.id)).map((r) => `No longer counted: ${r.label}, ${show(r.value)}`),
      ...b.records.flatMap((r) => { const x = a.records.find((y) => y.id === r.id); return x && x.value !== r.value ? [`Changed: ${r.label}, ${show(x.value)} to ${show(r.value)}`] : []; }),
    ];
    return [{ id: b.id, name: b.name, owner: b.owner, from: valueText(a, a.unit), to: valueText(b, b.unit), lines, note: a.version !== b.version ? "This figure is now worked out differently, so the two cannot be compared." : a.state !== b.state ? "The sources were not the same both times." : "" }];
  });
}
export const reportCsv = (r: Report, values: Frozen[], event: string) => toCsv([
  ["Event", event], ["Report", r.n], ["Made on", r.cutoff], ["Period of sales, ads and scans", `${r.from ?? "start"} to ${r.to ?? r.cutoff}`], ["Channel", r.channel || "All"], ["Currency", "EUR"], [],
  ["Part", "Figure", "Unit", "Value", "State", "Figures up to", "Goal", "Notes", "Counts", "Compared with", "Leaves out", "Definition version"],
  ...values.map((v) => [REPORTS.find((x) => x.id === v.report)!.label, v.name, v.unit, known(v) ? v.value! : "", v.state === "ok" ? "Complete" : v.state === "partial" ? "Incomplete" : valueText(v, v.unit), v.asOf, v.goal?.value ?? "", v.notes.join("; "), v.counts, v.per, v.leavesOut, v.version]),
]);

/* ---------- Regular reports ---------- */

export const EVERY = [{ id: "1", label: "Every day" }, { id: "7", label: "Every week" }, { id: "28", label: "Every four weeks" }];
export function savePlan(s: Reports, input: Omit<Plan, "id" | "next" | "stopped"> & { next: string | null }, today: string): R {
  if (!input.reports.length) return "Choose at least one part.";
  if (!input.next || (today && input.next < today)) return "Choose the first day, from today on.";
  if (!input.ownerId) return "Choose who makes it.";
  if (!input.forIds.length) return "Choose who it is for.";
  return { ...s, plans: [...s.plans, { ...input, next: input.next, id: nextId("p", s.plans), stopped: false }] };
}
export const stopPlan = (s: Reports, id: string): Reports => ({ ...s, plans: s.plans.map((p) => (p.id === id ? { ...p, stopped: true } : p)) });
export const partNames = (ids: ReportId[]) => (ids.length === REPORTS.length ? "All parts" : REPORTS.filter((r) => ids.includes(r.id)).map((r) => r.label).join(", "));
export type ReportStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; href: string };
/** Differences are tasks already, so only the reports themselves wait here. */
export const reportSteps = (s: Reports, today: string): ReportStep[] => s.plans.filter((p) => !p.stopped && today && p.next <= today).map((p) => ({ id: `report ${p.id}`, text: "Make a report", title: partNames(p.reports), scope: p.scope, ownerId: p.ownerId, href: `/reports?view=saved&episode=${p.scope}` }));

/* ---------- Sources ---------- */

export function turnOff(s: Reports, scope: Scope, source: SourceId, reason: string, act: Act): R {
  if (s.off.some((x) => x.scope === scope && x.source === source && !x.back)) return "This is already marked.";
  return reason.trim() ? { ...s, off: [...s.off, { ...tag("o", s.off), scope, source, reason: reason.trim(), by: act.by, at: act.at, back: null }] } : "Say what is wrong.";
}
export const turnOn = (s: Reports, scope: Scope, source: SourceId, act: Act): Reports => ({ ...s, off: s.off.map((x) => (x.scope === scope && x.source === source && !x.back ? { ...x, back: act.at } : x)) });

export const SCAN_COLUMNS = ["scan", "order", "ticket", "person", "time"];
/** A scan that is already here is skipped, and one bad row stops the whole list. */
export function importScans(s: Reports, f: Finance, scope: Scope, text: string, today: string): R {
  const rows = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim());
  const head = splitRow(rows[0] ?? "").map((h) => h.toLowerCase());
  const missing = SCAN_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return `Missing columns: ${missing.join(", ")}.`;
  if (rows.length < 2) return "The list is empty.";
  const orders = new Set(ordersOf(f.sales, scope).map((o) => o.ref));
  const list = [...s.scans];
  for (const [i, row] of rows.slice(1).entries()) {
    const cells = splitRow(row);
    const at = (c: string) => cells[head.indexOf(c)] ?? "";
    const no = (why: string) => `Nothing was added. Row ${i + 2}: ${why}`;
    const x: Scan = { scope, id: at("scan"), order: at("order"), ticket: at("ticket"), person: at("person"), time: at("time").replace(" ", "T") };
    if (!x.id || !x.ticket) return no("the scan and the ticket need a number.");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(x.time) || Number.isNaN(Date.parse(x.time))) return no("write the time as 2027-06-12 21:30.");
    if (today && x.time.slice(0, 10) > today) return no("this day has not come yet.");
    if (!orders.has(x.order)) return no(`order ${x.order || "without a number"} is not in the ticket sales.`);
    const other = list.find((y) => y.scope === scope && y.ticket === x.ticket && y.order !== x.order);
    if (other) return no(`ticket ${x.ticket} belongs to order ${other.order}.`);
    const same = list.find((y) => y.scope === scope && y.id === x.id);
    if (same && JSON.stringify({ ...same, batch: undefined }) !== JSON.stringify(x)) return no(`scan ${x.id} is already here with other details.`);
    if (!same) list.push(x);
  }
  const fresh = list.slice(s.scans.length);
  return list.length === s.scans.length ? "All of these scans are already here. Nothing changed." : { ...s, scans: [...s.scans, ...batched("b", fresh, s.scans)] };
}
