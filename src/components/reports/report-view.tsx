"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CHANNELS } from "@/data/marketing";
import { metric, REPORTS, type ReportId, type Value } from "@/data/metrics";
import { changesBetween, known, readable, removeTarget, reportHref, setTarget, targetOf, valuesOf, type Frozen } from "@/data/reports";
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
  const backwards = !!from && !!to && from > to;
  const values = useMemo(() => valuesOf(x.s, x.d, { scope: x.scope, from, to, channel }, x.may, [report]), [x.s, x.d, x.scope, x.may, from, to, channel, report]);
  const info = REPORTS.find((r) => r.id === report)!;
  const opened = values.find((v) => v.id === metricId);
  const filtered = !!(from || to || channel);
  // Only the last report over the whole period can be compared with the figures of today.
  const last = x.s.reports.findLast((r) => r.scope === x.scope && r.reports.includes(report) && !r.from && !r.to && !r.channel);
  const before = last && !filtered ? readable(last, x.may) : [];
  return (
    <>
      <div className="view-options">
        <SelectField label="Report" value={report} options={REPORTS} onChange={(id) => router.push(reportHref(x.scope, id as ReportId))} />
        {values.some((v) => metric(v.id)!.period) ? <><DateField label="From" value={from} onSave={setFrom} /><DateField label="To" value={to} onSave={setTo} /></> : null}
        {values.some((v) => metric(v.id)!.channel) ? <SelectField label="Channel" value={channel} empty="All channels" options={CHANNELS.map((c) => ({ id: c, label: c }))} onChange={setChannel} /> : null}
      </div>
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
      </section>
      {opened && opened.state !== "hidden" ? <Detail key={opened.id} x={x} v={opened} before={before.find((b) => b.id === opened.id)} lastN={last?.n ?? 0} onClose={() => router.push(reportHref(x.scope, report))} /> : null}
    </>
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
