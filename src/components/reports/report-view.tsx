"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CHANNELS } from "@/data/marketing";
import { metric, refreshText, REPORTS, type ReportId, type Value } from "@/data/metrics";
import { changesBetween, gapText, known, periodBefore, readable, removeTarget, reportHref, setTarget, targetOf, valuesOf, type Frozen } from "@/data/reports";
import { changeReports } from "@/data/reports-store";
import { personName } from "@/data/work";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { GoalCell, Records, sourceNames, StateBadge, upTo, ValueCell } from "./parts";
import type { Screen } from "./reports";

export function ReportView({ x, report, metricId }: { x: Screen; report: ReportId; metricId: string }) {
  const router = useRouter();
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [channel, setChannel] = useState("");
  const [comparing, setComparing] = useState(false);
  const [from2, setFrom2] = useState<string | null>(null);
  const [to2, setTo2] = useState<string | null>(null);
  const backwards = !!from && !!to && from > to;
  const values = useMemo(() => valuesOf(x.s, x.d, { scope: x.scope, from, to, channel }, x.may, [report]), [x.s, x.d, x.scope, x.may, from, to, channel, report]);
  const others = useMemo(() => (comparing && (from2 || to2) ? valuesOf(x.s, x.d, { scope: x.scope, from: from2, to: to2, channel }, x.may, [report]) : []), [comparing, x.s, x.d, x.scope, x.may, from2, to2, channel, report]);
  const info = REPORTS.find((r) => r.id === report)!;
  const opened = values.find((v) => v.id === metricId);
  const filtered = !!(from || to || channel);
  // Only the last report over the whole period can be compared with the figures of today.
  const last = x.s.reports.findLast((r) => r.scope === x.scope && r.reports.includes(report) && !r.from && !r.to && !r.channel);
  const before = last && !filtered ? readable(last, x.may) : [];
  const dated = values.some((v) => metric(v.id)!.period);
  function compare() {
    if (!comparing && from && to && !backwards) { const p = periodBefore(from, to); setFrom2(p.from); setTo2(p.to); }
    setComparing(!comparing);
  }
  return (
    <>
      <div className="view-options">
        <SelectField label="Report" value={report} options={REPORTS} onChange={(id) => router.push(reportHref(x.scope, id as ReportId))} />
        {dated ? <><DateField label="From" value={from} onSave={setFrom} /><DateField label="To" value={to} onSave={setTo} /></> : null}
        {values.some((v) => metric(v.id)!.channel) ? <SelectField label="Channel" value={channel} empty="All channels" options={CHANNELS.map((c) => ({ id: c, label: c }))} onChange={setChannel} /> : null}
        {dated ? <button type="button" className="button" aria-pressed={comparing} onClick={compare}>Compare periods</button> : null}
      </div>
      {dated && comparing ? (
        <div className="view-options" role="group" aria-label="Second period"><DateField label="Compare from" value={from2} onSave={setFrom2} /><DateField label="Compare to" value={to2} onSave={setTo2} /></div>
      ) : null}
      {dated && comparing ? <Comparison label={info.label} first={{ from, to, values }} second={{ from: from2, to: to2, values: others }} /> :
      <section className="panel" aria-label={info.label}>
        <h2>{info.label}</h2>
        <p>{info.what}.{filtered ? " Goals and the last report cover the whole event, so they are not shown for a part of it." : ""}</p>
        {backwards ? <p role="alert" className="field-error">The first day is after the last day.</p> : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label={`Figures, ${info.label}`}>
            <table className="work-table entry figures">
              <thead><tr><th scope="col">Figure</th><th scope="col">Value</th><th scope="col">Goal</th><th scope="col">{last && !filtered ? `Report ${last.n}, ${upTo(last.cutoff)}` : "Last report"}</th><th scope="col">Figures up to</th><th scope="col">State</th></tr></thead>
              <tbody>{values.map((v) => {
                const m = metric(v.id)!;
                const old = before.find((b) => b.id === v.id);
                const whole = filtered && !((m.period && (from || to)) || (m.channel && channel));
                return (
                  <tr key={v.id}>
                    <th scope="row">{v.state === "hidden" ? m.name : <button type="button" className="text-button" onClick={() => router.push(reportHref(x.scope, report, v.id))}>{m.name}</button>}<small>{m.question}</small></th>
                    <td><ValueCell v={v} unit={m.unit} />{whole ? <small>Whole event, now</small> : null}</td>
                    <td><GoalCell v={v} unit={m.unit} /></td>
                    <td>{old ? <ValueCell v={old} unit={old.unit} /> : <span className="quiet">–</span>}</td>
                    <td>{upTo(v.asOf)}</td>
                    <td><StateBadge v={v} />{v.notes.map((n) => <small key={n}>{n}</small>)}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </section>}
      {opened && opened.state !== "hidden" ? <Detail key={opened.id} x={x} v={opened} before={before.find((b) => b.id === opened.id)} lastN={last?.n ?? 0} onClose={() => router.push(reportHref(x.scope, report))} /> : null}
    </>
  );
}

type Period = { from: string | null; to: string | null; values: Value[] };
const periodText = (p: Period) => (p.from && p.to ? `${upTo(p.from)} to ${upTo(p.to)}` : p.from ? `From ${upTo(p.from)}` : p.to ? `Up to ${upTo(p.to)}` : "Whole event");
/** Two periods of the same event. Figures that only exist for the whole event are named, not repeated in both columns. */
function Comparison({ label, first, second }: { label: string; first: Period; second: Period }) {
  const wrong = [first, second].some((p) => p.from && p.to && p.from > p.to);
  const rows = first.values.filter((v) => metric(v.id)!.period);
  const whole = first.values.filter((v) => !metric(v.id)!.period).map((v) => metric(v.id)!.name);
  return (
    <section className="panel" aria-label={`${label}, two periods`}>
      <h2>{label}, two periods</h2>
      {wrong ? <p role="alert" className="field-error">The first day is after the last day.</p> : !second.from && !second.to ? <p className="empty">Choose the days of the second period.</p> : (
        <>
          <p>The difference is the first period minus the second. It shows what changed, not why.</p>
          <div className="table-scroll" tabIndex={0} role="region" aria-label={`Two periods, ${label}`}>
            <table className="work-table entry figures">
              <thead><tr><th scope="col">Figure</th><th scope="col">{periodText(first)}</th><th scope="col">{periodText(second)}</th><th scope="col">Difference</th></tr></thead>
              <tbody>{rows.map((a) => {
                const m = metric(a.id)!, b = second.values.find((v) => v.id === a.id)!;
                const cell = (v: Value) => <td><ValueCell v={v} unit={m.unit} />{v.state === "partial" ? <small>Incomplete</small> : null}</td>;
                return <tr key={a.id}><th scope="row">{m.name}<small>{m.question}</small></th>{cell(a)}{cell(b)}<td>{gapText(a, b, m.unit) ?? <span className="quiet">–</span>}</td></tr>;
              })}</tbody>
            </table>
          </div>
          {whole.length ? <p className="quiet">Only for the whole event, so not compared: {whole.join(", ")}.</p> : null}
        </>
      )}
    </section>
  );
}

function Detail({ x, v, before, lastN, onClose }: { x: Screen; v: Value; before?: Frozen; lastN: number; onClose: () => void }) {
  const [setting, setSetting] = useState(false);
  const m = metric(v.id)!;
  const own = targetOf(x.s, x.scope, v.id);
  const change = before ? changesBetween([before], [{ ...before, ...v, version: m.version, unit: m.unit, name: m.name, owner: m.owner }])[0] : undefined;
  if (setting) return (
    <FormModal title={`Goal: ${m.name}`} saveLabel="Save goal" initial={{ value: own?.value ?? null as number | null, due: own?.due ?? null, note: own?.note ?? "" }} onClose={() => setSetting(false)} onSave={(r) => changeReports((s, act) => setTarget(s, { metricId: v.id, scope: x.scope, ...r }, act))}>
      {(r, set) => <>
        <p>It takes the place of a goal from the plan. {m.better === "less" ? "The figure should stay at or below it." : "The figure should reach it."}</p>
        <div className="record-fields two"><NumberField label={m.unit === "eur" ? "Goal, EUR" : m.unit === "percent" ? "Goal, percent" : "Goal"} value={r.value} onChange={(value) => set({ value })} /><DateField label="By, empty means always" value={r.due} onSave={(due) => set({ due })} /></div>
        <div className="stacked"><TextField label="Where it comes from" value={r.note} onChange={(note) => set({ note })} /></div>
      </>}
    </FormModal>
  );
  return (
    <Modal label={m.name} onClose={onClose}>
      <div className="record figure-detail">
        <h1 className="form-title">{m.name}</h1>
        <p>{m.question}</p>
        <p className="figure-value"><ValueCell v={v} unit={m.unit} /> <StateBadge v={v} /></p>
        {v.notes.length ? <ul className="warnings">{v.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
        <dl className="summary">
          <div><dt>Counts</dt><dd>{m.counts}</dd></div>
          {m.per ? <div><dt>Out of</dt><dd>{m.per}</dd></div> : null}
          {m.leavesOut ? <div><dt>Leaves out</dt><dd>{m.leavesOut}</dd></div> : null}
          <div><dt>Comes from</dt><dd>{sourceNames(m.sources)}<small>Up to {upTo(v.asOf)}</small></dd></div>
          <div><dt>New data</dt><dd>{refreshText(m)}</dd></div>
          <div><dt>Time zone</dt><dd>{x.episode?.timeZone}</dd></div>
          <div><dt>Ask</dt><dd>{personName(m.owner)}</dd></div>
          <div><dt>Goal</dt><dd><GoalCell v={v} unit={m.unit} /></dd></div>
          <div><dt>Way of counting</dt><dd>Version {m.version}</dd></div>
        </dl>
        {x.canEdit && m.better ? <p className="inline-actions wrap"><button type="button" className="text-button" onClick={() => setSetting(true)}>{own ? "Change the goal" : "Set a goal"}</button>{own ? <button type="button" className="text-button" onClick={() => changeReports((s, act) => removeTarget(s, x.scope, v.id, act))}>Remove your goal</button> : null}</p> : null}
        {before ? <><h2>Since report {lastN}</h2>{change ? <ChangeText c={change} /> : <p className="quiet">Nothing changed.</p>}</> : null}
        <h2>Records</h2>
        {known(v) && m.unit === "percent" ? <p className="quiet">1 counts fully, 0 does not count yet.</p> : null}
        <Records list={v.records} unit={m.unit} />
        {x.may(m.fn, x.scope, "read") ? <p><Link href={m.href}>Open the module</Link></p> : null}
      </div>
    </Modal>
  );
}
/** Says what changed in the sum. It never claims to know the reason. */
export function ChangeText({ c }: { c: ReturnType<typeof changesBetween>[number] }) {
  return (
    <>
      <p><b>{c.from} to {c.to}</b></p>
      {c.note ? <p className="returned">{c.note}</p> : null}
      {c.lines.length ? <ul className="plain-list">{c.lines.slice(0, 8).map((l) => <li key={l}>{l}</li>)}{c.lines.length > 8 ? <li>And {c.lines.length - 8} more</li> : null}</ul> : null}
      <p className="quiet">The records show what changed, not why. Ask: {personName(c.owner)}.</p>
    </>
  );
}
