"use client";

import { useState } from "react";
import { downloadCsv } from "@/data/csv";
import { REPORTS, SOURCES, type ReportId } from "@/data/metrics";
import { changesBetween, EVERY, makeReport, mayLook, partNames, readable, reportCsv, savePlan, stopPlan, type Plan, type Report } from "@/data/reports";
import { changeReports } from "@/data/reports-store";
import { personName } from "@/data/work";
import { When } from "../cases/parts";
import { PrintButton } from "../print-button";
import { Badge } from "../production/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";
import { StateBadge, upTo, ValueCell } from "./parts";
import { ChangeText } from "./report-view";
import type { Screen } from "./reports";

const ALL = REPORTS.map((r) => r.id) as ReportId[];
type Start = { reports: ReportId[]; replaces: string; planId: string };

export function Saved({ x }: { x: Screen }) {
  const [making, setMaking] = useState<Start | null>(null);
  const [planning, setPlanning] = useState(false);
  const mine = x.s.reports.filter((r) => r.scope === x.scope);
  const plans = x.s.plans.filter((p) => p.scope === x.scope && !p.stopped);
  return (
    <>
      <section className="panel" aria-label="Make a report">
        <header><div><h2>Saved reports</h2><p>A saved report keeps its figures, how they were counted and how far each source went. It never changes.</p></div>{x.canEdit ? <button type="button" className="button button-primary" onClick={() => setMaking({ reports: ALL, replaces: "", planId: "" })}>Make a report</button> : null}</header>
        {mine.length ? null : <p className="empty">No report is saved for this event yet.</p>}
      </section>
      {mine.toReversed().map((r, i) => <Saving key={r.id} x={x} r={r} all={mine} open={!i} onReplace={x.canEdit && !mine.some((y) => y.replaces === r.id) ? () => setMaking({ reports: r.reports, replaces: r.id, planId: "" }) : undefined} />)}
      <section className="panel" aria-label="Regular reports">
        <header><div><h2>Regular reports</h2><p>The person who makes it gets a reminder in My Work. Nothing is sent, because no mail is connected.</p></div>{x.canEdit ? <button type="button" className="button" onClick={() => setPlanning(true)}>Plan a report</button> : null}</header>
        {plans.length ? <ul className="rows">{plans.map((p) => <PlanRow key={p.id} p={p} x={x} onMake={() => setMaking({ reports: p.reports, replaces: "", planId: p.id })} />)}</ul> : <p className="empty">Nothing is planned.</p>}
      </section>
      {making ? (
        <FormModal title={making.replaces ? `Correct report ${mine.find((r) => r.id === making.replaces)!.n}` : "Make a report"} saveLabel="Save report" initial={{ reports: making.reports, from: mine.find((r) => r.id === making.replaces)?.from ?? null, to: mine.find((r) => r.id === making.replaces)?.to ?? null, channel: mine.find((r) => r.id === making.replaces)?.channel ?? "", note: "" }} onClose={() => setMaking(null)}
          onSave={(r) => changeReports((s, act) => makeReport(s, x.d, { ...r, scope: x.scope, replaces: making.replaces, planId: making.planId }, x.may, act))}>
          {(r, set) => <>
            <Parts value={r.reports} onChange={(reports) => set({ reports })} />
            <div className="record-fields two stacked"><DateField label="Sales, ads and scans from" value={r.from} onSave={(from) => set({ from })} /><DateField label="To" value={r.to} onSave={(to) => set({ to })} /></div>
            <div className="stacked"><TextField label={making.replaces ? "What is corrected" : "Note"} value={r.note} onChange={(note) => set({ note })} /></div>
          </>}
        </FormModal>
      ) : null}
      {planning ? (
        <FormModal title="Plan a report" saveLabel="Save plan" initial={{ reports: ALL, every: "7", next: null as string | null, ownerId: "finance-lead", forIds: [] as string[] }} onClose={() => setPlanning(false)} onSave={(r) => changeReports((s) => savePlan(s, { ...r, every: Number(r.every), scope: x.scope }, x.d.today))}>
          {(r, set) => <>
            <Parts value={r.reports} onChange={(reports) => set({ reports })} />
            <div className="record-fields two stacked"><SelectField label="How often" value={r.every} options={EVERY} onChange={(every) => set({ every })} /><DateField label="First day" value={r.next} onSave={(next) => set({ next })} /><SelectField label="Who makes it" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></div>
            <fieldset className="choices"><legend>For</legend>{OPTIONS.people.map((p) => <label key={p.id} className="check"><input type="checkbox" checked={r.forIds.includes(p.id)} onChange={(e) => set({ forIds: e.target.checked ? [...r.forIds, p.id] : r.forIds.filter((y) => y !== p.id) })} /> {p.label}</label>)}</fieldset>
          </>}
        </FormModal>
      ) : null}
    </>
  );
}
const Parts = ({ value, onChange }: { value: ReportId[]; onChange: (v: ReportId[]) => void }) => (
  <fieldset className="choices"><legend>Parts</legend>{REPORTS.map((r) => <label key={r.id} className="check"><input type="checkbox" checked={value.includes(r.id)} onChange={(e) => onChange(ALL.filter((id) => (id === r.id ? e.target.checked : value.includes(id))))} /> {r.label}</label>)}</fieldset>
);
function PlanRow({ p, x, onMake }: { p: Plan; x: Screen; onMake: () => void }) {
  const due = !!x.d.today && p.next <= x.d.today;
  return (
    <li><div><b>{partNames(p.reports)}</b><small>{EVERY.find((e) => e.id === String(p.every))?.label}, next on {upTo(p.next)} · {personName(p.ownerId)} makes it for {p.forIds.map(personName).join(", ")}</small></div>
      {due ? <Badge colour="review">Due</Badge> : null}
      {x.canEdit ? <><button type="button" className="button button-small" onClick={onMake}>Make it now</button><button type="button" className="text-button" onClick={() => changeReports((s) => stopPlan(s, p.id))}>Stop</button></> : null}
    </li>
  );
}

function Saving({ x, r, all, open, onReplace }: { x: Screen; r: Report; all: Report[]; open: boolean; onReplace?: () => void }) {
  const values = readable(r, x.may);
  // Reports over different periods answer different questions, so they are not compared.
  const before = all.findLast((y) => y.n < r.n && y.from === r.from && y.to === r.to && y.channel === r.channel);
  const changes = before ? changesBetween(readable(before, x.may), values) : [];
  const replaced = all.find((y) => y.replaces === r.id);
  const old = all.find((y) => y.id === r.replaces);
  const looks = r.looks.filter((l) => mayLook(l.key, x.may));
  const gaps = r.sources.filter((s) => s.state !== "fresh");
  return (
    <section className="panel" aria-label={`Report ${r.n}`}>
      <header><div><h2>Report {r.n}</h2><p>{partNames(r.reports)}. Figures up to {upTo(r.cutoff)}{r.from || r.to ? `, sales, ads and scans from ${upTo(r.from ?? "")} to ${upTo(r.to ?? r.cutoff)}` : ""}. Made by {personName(r.by)}, <When at={r.at} />.</p></div>{replaced ? <Badge>Replaced by report {replaced.n}</Badge> : null}</header>
      {old ? <p className="returned">Corrects report {old.n}: {r.note}</p> : r.note ? <p>{r.note}</p> : null}
      {gaps.length ? <ul className="warnings">{gaps.map((s) => <li key={s.id}>{SOURCES.find((y) => y.id === s.id)!.label}: {s.state === "off" ? `did not work, ${s.reason}` : s.state === "old" ? `nothing new since ${upTo(s.lastDay)}` : "nothing had arrived"}</li>)}</ul> : null}
      <details className="finance-more" open={open || undefined}><summary>Figures</summary>
        <div className="table-scroll" tabIndex={0} role="region" aria-label={`Figures of report ${r.n}`}>
          <table className="work-table entry figures"><thead><tr><th scope="col">Figure</th><th scope="col">Value</th><th scope="col">Figures up to</th><th scope="col">State</th></tr></thead>
            <tbody>{values.map((v) => <tr key={v.id}><th scope="row">{v.name}<small>{v.counts}. Version {v.version}</small></th><td><ValueCell v={v} unit={v.unit} /></td><td>{upTo(v.asOf)}</td><td><StateBadge v={v} />{v.notes.map((n) => <small key={n}>{n}</small>)}</td></tr>)}</tbody></table>
        </div>
      </details>
      {before ? <details className="finance-more"><summary>Different from report {before.n} ({changes.length})</summary>{changes.length ? changes.map((c) => <div key={c.id}><h3>{c.name}</h3><ChangeText c={c} /></div>) : <p className="quiet">No figures changed.</p>}</details> : null}
      {looks.length ? <details className="finance-more"><summary>Differences on that day ({looks.length})</summary><ul className="rows">{looks.map((l) => <li key={l.key}><div><b>{l.title}</b><small>{l.evidence}</small><small>{l.state}</small></div></li>)}</ul></details> : null}
      <div className="inline-actions wrap"><button type="button" className="text-button" onClick={() => downloadCsv(`${x.episode!.name} figures ${r.n}`, reportCsv(r, values, x.episode!.name))}>Download as a spreadsheet (CSV)</button><PrintButton about={`${x.episode!.name}, report ${r.n}`} />{onReplace ? <button type="button" className="text-button" onClick={onReplace}>Correct it with a new report</button> : null}</div>
    </section>
  );
}
