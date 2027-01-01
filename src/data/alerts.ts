/**
 * Work that is late, blocked or forgotten, and who has to know. Worked out from the work itself, so an alert ends when its cause ends.
 * The owner knows first. When nothing changes, it goes to the person above in the chart of the event or the company.
 */
import { nextSteps, type Case } from "./cases";
import { placeIn, type People } from "./people";
import type { Defaults } from "./settings";
import { addDays, dueLabel, isOverdue, type Scope, type WorkItem } from "./work";

/** Days without a change before a started task counts as stuck, and days of waiting before the person above sees something. */
export type AlertRules = { quiet: number; above: number };
export const ALERT_RULES: AlertRules = { quiet: 7, above: 2 };
export const alertRules = (d: Pick<Defaults, "quiet" | "above">): AlertRules => ({ quiet: d.quiet ?? ALERT_RULES.quiet, above: d.above ?? ALERT_RULES.above });
/** Work without an owner is only a problem shortly before its date. */
const SOON = 3;

export type Alert = { why: "late" | "blocked" | "quiet" | "free"; text: string; days: number; /** The person above has to know too. */ above: boolean };
const daysFrom = (day: string, today: string) => Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
const count = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** The last change or comment. Empty on samples that nobody touched. */
const lastMove = (i: WorkItem) => [i.movedAt ?? "", ...i.comments.map((c) => c.at)].map((at) => at.slice(0, 10)).toSorted().at(-1)!;

/** One alert for each item, the worst one. `today` is empty until the page runs in a browser. */
export function alertOf(i: WorkItem, today: string, rules: AlertRules): Alert | null {
  if (!today || i.status === "done") return null;
  if (isOverdue(i, today)) { const days = daysFrom(i.due!, today); return { why: "late", text: `${count(days)} late`, days, above: days >= rules.above }; }
  // Whoever says “blocked” cannot solve it alone.
  if (i.status === "blocked") return { why: "blocked", text: "Blocked", days: 0, above: true };
  if (!i.ownerId) return i.due && i.due <= addDays(today, SOON) ? { why: "free", text: `Nobody has taken it, due ${dueLabel(i.due, today)}`, days: 0, above: true } : null;
  // A project moves with its tasks, and work that has not started is not stuck.
  const moved = i.type === "task" && (i.status === "in-progress" || i.status === "review") ? lastMove(i) : "";
  const days = moved ? daysFrom(moved, today) : 0;
  return moved && days >= rules.quiet ? { why: "quiet", text: `Nothing has happened for ${count(days)}`, days, above: days >= rules.quiet + rules.above } : null;
}

/** Who leads somebody, in the event first and then in the company. Open positions are passed over. */
export function leadOf(people: People, id: string, scope: Scope): string | null {
  for (const chart of new Set([scope, "company"])) {
    const seen = new Set([id]);
    let above = people.find((p) => p.id === id);
    while (above) {
      const next = placeIn(above, chart)?.managerId;
      if (!next || seen.has(next)) break;
      seen.add(next);
      above = people.find((p) => p.id === next);
      if (above && !above.vacant) return above.id;
    }
  }
  return null;
}
/** Nobody means: whoever runs the event. */
export function goesTo(i: Pick<WorkItem, "ownerId" | "scope" | "projectId">, people: People, all: WorkItem[]): string | null {
  const lead = all.find((p) => p.id === i.projectId)?.ownerId ?? null;
  return (i.ownerId && leadOf(people, i.ownerId, i.scope)) || (lead !== i.ownerId ? lead : null);
}

export type TeamAlert = { id: string; kind: "work" | "case"; title: string; text: string; scope: Scope; ownerId: string | null; days: number };
type From = { work: WorkItem[]; cases: Case[]; people: People; today: string; rules: AlertRules };
/** What one person has to know about the work of others. `runs` says whether they run an event. */
export function teamAlerts({ work, cases, people, today, rules }: From, me: string, runs: (scope: Scope) => boolean): TeamAlert[] {
  const forMe = (i: Pick<WorkItem, "ownerId" | "scope" | "projectId">) => { const to = goesTo(i, people, work); return i.ownerId !== me && (to ? to === me : runs(i.scope)); };
  const tasks = work.flatMap((i): TeamAlert[] => {
    const a = alertOf(i, today, rules);
    return a?.above && forMe(i) ? [{ id: i.id, kind: "work", title: i.title, text: a.text, scope: i.scope, ownerId: i.ownerId, days: a.days }] : [];
  });
  const steps = !today ? [] : cases.flatMap((c) => nextSteps(c).filter((s) => s.side === "fon" && s.due && daysFrom(s.due, today) >= rules.above && forMe({ ownerId: s.personId, scope: c.scope, projectId: null })).map((s): TeamAlert => {
    const days = daysFrom(s.due!, today);
    return { id: c.id, kind: "case", title: `${s.text}, ${c.party}`, text: `${count(days)} late`, scope: c.scope, ownerId: s.personId, days };
  }));
  return [...tasks, ...steps].toSorted((a, b) => b.days - a.days || a.title.localeCompare(b.title));
}
