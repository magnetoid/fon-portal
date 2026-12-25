"use client";

import Link from "next/link";
import { hasDay, metric, SOURCES, valueText, type Goal, type Rec, type Unit, type Value } from "@/data/metrics";
import { behind, goalText, type Severity } from "@/data/reports";
import { useReportData } from "@/data/reports-store";
import { useAccess } from "@/data/settings-store";
import { formatDate } from "@/data/work";
import { usePeople } from "../marketing/parts";
import { Badge } from "../production/parts";

export const REPORTING = "Dashboards & reporting";
/** The figures of all modules, and what this role may see of them. */
export function useFigures(roleId: string) {
  return { d: useReportData(usePeople().people), may: useAccess(roleId) };
}

export const ValueCell = ({ v, unit }: { v: Pick<Value, "state" | "value">; unit: Unit }) => (v.state === "ok" || v.state === "partial" ? <b className={(v.value ?? 0) < 0 ? "loss" : undefined}>{valueText(v, unit)}</b> : <span className="quiet">{valueText(v, unit)}</span>);
/** Says how good the figure is, so a gap in the sources never looks like a result. */
export function StateBadge({ v }: { v: Pick<Value, "state"> }) {
  return v.state === "ok" ? <Badge colour="done">Complete</Badge> : v.state === "partial" ? <Badge colour="review">Incomplete</Badge> : v.state === "none" ? <Badge colour="blocked">No data</Badge> : <Badge>{v.state === "empty" ? "Nothing to measure" : "Hidden"}</Badge>;
}
export function GoalCell({ v, unit }: { v: Value; unit: Unit }) {
  if (!v.goal) return <span className="quiet">–</span>;
  const gap = behind(v, metric(v.id)!.better);
  return <>{goalText(v.goal, unit)}<small>{goalNote(v.goal)}{gap === null ? "" : ` · ${valueText({ state: "ok", value: gap }, unit === "percent" ? "count" : unit)} ${metric(v.id)!.better === "more" ? "to go" : "over"}`}</small></>;
}
const goalNote = (g: Goal) => (g.due && !hasDay(g) ? `${g.label}, no event date yet` : g.label);
export const SeverityBadge = ({ s }: { s: Severity }) => <Badge colour={s === "high" ? "blocked" : "review"}>{s === "high" ? "Important" : "Look at it"}</Badge>;

const SHOWN = 60;
/** The records behind a figure. They add up to it, or explain it. */
export function Records({ list, unit }: { list: Rec[]; unit: Unit }) {
  if (!list.length) return <p className="empty">No records.</p>;
  const show = (r: Rec) => (r.value === null ? "no rate" : unit === "percent" || unit === "times" ? r.value.toLocaleString("en-GB", { maximumFractionDigits: 2 }) : valueText({ state: "ok", value: r.value }, unit));
  return (
    <>
      <ul className="rows figure-records">{list.slice(0, SHOWN).map((r) => <li key={r.id}><div>{r.href ? <Link href={r.href}>{r.label}</Link> : r.label}</div><span>{show(r)}</span></li>)}</ul>
      {list.length > SHOWN ? <p className="quiet">And {list.length - SHOWN} more in the module itself.</p> : null}
    </>
  );
}
export const upTo = (day: string) => (day ? `${formatDate(day)} ${day.slice(0, 4)}` : "–");
export const sourceNames = (ids: readonly string[]) => (ids.length ? SOURCES.filter((s) => ids.includes(s.id)).map((s) => s.label).join(", ") : "Records in the portal");
/** Without the date of today nobody can say what is late or old, so no figure is shown yet. */
export const Waiting = () => <p className="empty" role="status">Working out the figures…</p>;
