"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { downloadCsv } from "@/data/csv";
import { closeEpisode, openPoints, reopenEpisode, reportChanges, reportCsv, type Closing } from "@/data/finance";
import { changeFinance } from "@/data/finance-store";
import { personName } from "@/data/work";
import { ownerOr } from "@/data/me";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { dateText, Problem } from "../purchases/parts";
import { PrintButton } from "../print-button";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { FinancePage, GroupsTable, ReportView, useFinanceData, type FinanceData } from "./parts";

export function ClosingScreen() {
  const d = useFinanceData();
  return <FinancePage d={d} title="Closing" note="Settle what is open, then freeze the figures. A closed report never changes.">{d.episode ? <Content key={d.scope} d={d} /> : null}</FinancePage>;
}

function Content({ d }: { d: FinanceData }) {
  const { f, src, scope, today, episode } = d;
  const [answers, setAnswers] = useState<Record<string, { reason: string; ownerId: string }>>({});
  const [problem, setProblem] = useState("");
  const [reopening, setReopening] = useState(false);
  const open = useMemo(() => openPoints(f, src, scope, today), [f, src, scope, today]);
  const reports = f.closings.filter((c) => c.scope === scope);
  const answer = (key: string) => answers[key] ?? { reason: "", ownerId: ownerOr("finance-lead") };
  const set = (key: string, change: Partial<{ reason: string; ownerId: string }>) => setAnswers({ ...answers, [key]: { ...answer(key), ...change } });
  const early = !!(episode!.date && today && episode!.date > today);
  const log = f.log.filter((x) => x.scope === scope).toReversed();
  return (
    <>
      {d.closed ? null : (
        <section className="panel" aria-label="Open points">
          <h2>Open points</h2>
          <p>{early ? `The event is on ${dateText(episode!.date)}. You can close it afterwards.` : `${episode!.date ? "" : "The event has no date in Setup. Close it only if it is really over. "}Settle each one, or accept it with a reason and a person who follows it up.`}</p>
          {open.length ? (
            <ul className="rows open-points">{open.map((p) => (
              <li key={p.key}>
                <div><Link href={p.href}><b>{p.text}</b></Link></div>
                {d.canApprove && !early ? <div className="entry-row" role="group" aria-label={p.text}><TextField label="Why it may stay open" value={answer(p.key).reason} onChange={(reason) => set(p.key, { reason })} /><SelectField label="Who follows it up" value={answer(p.key).ownerId} options={OPTIONS.people} onChange={(ownerId) => set(p.key, { ownerId })} /></div> : null}
              </li>
            ))}</ul>
          ) : <p className="empty">Nothing is open.</p>}
          {d.canApprove && !early ? <p><button type="button" className="button button-primary" onClick={() => setProblem(changeFinance((s, act) => closeEpisode(s, src, scope, open.map((p) => ({ key: p.key, text: p.text, ...answer(p.key) })), today, act)))}>Close {episode!.name}</button></p> : null}
          <Problem text={problem} />
        </section>
      )}
      {reports.toReversed().map((c) => <ReportPanel key={c.n} c={c} before={reports.find((x) => x.n === c.n - 1)} name={episode!.name} onReopen={d.closed && d.mayApprove && c === reports.at(-1) ? () => setReopening(true) : undefined} />)}
      <section className="panel" aria-label="Changes">
        <h2>What changed in finance</h2>
        {log.length ? <ul className="rows">{log.slice(0, 40).map((x, i) => <li key={i}><div><b>{x.text}</b><small>{personName(x.by)}, <When at={x.at} /></small></div></li>)}</ul> : <p className="empty">Nothing yet.</p>}
      </section>
      {reopening ? <FormModal title={`Reopen ${episode!.name}`} saveLabel="Reopen" initial={{ reason: "" }} onClose={() => setReopening(false)} onSave={(r) => changeFinance((s, act) => reopenEpisode(s, scope, r.reason, act))}>{(r, change) => <><p>The closed report stays as it is. Closing again makes a new one.</p><Area label="Why" value={r.reason} onChange={(reason) => change({ reason })} /></>}</FormModal> : null}
    </>
  );
}

function ReportPanel({ c, before, name, onReopen }: { c: Closing; before?: Closing; name: string; onReopen?: () => void }) {
  const changes = before ? reportChanges(before.report, c.report) : [];
  return (
    <section className="panel" aria-label={`Report ${c.n}`}>
      <header><div><h2>Report {c.n}</h2><p>Figures up to {dateText(c.cutoff)}. Closed by {personName(c.by)}, <When at={c.at} />.</p></div><span className={`badge badge-${c.reopened ? "" : "done"}`}>{c.reopened ? "Replaced or reopened" : "Closed"}</span></header>
      {c.reopened ? <p className="returned">Reopened by {personName(c.reopened.by)}: {c.reopened.reason}</p> : null}
      {before ? <><h3>Different from report {before.n}</h3>{changes.length ? <ul className="plain-list">{changes.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="quiet">No totals changed.</p>}</> : null}
      {c.exceptions.length ? <><h3>Accepted open points</h3><ul className="rows">{c.exceptions.map((x) => <li key={x.key}><div><b>{x.text}</b><small>{x.reason} · {personName(x.ownerId)}</small></div></li>)}</ul></> : null}
      <details className="finance-more"><summary>Figures</summary><ReportView r={c.report} /><h3>In the original currencies</h3><GroupsTable r={c.report} /></details>
      <div className="inline-actions wrap"><button type="button" className="text-button" onClick={() => downloadCsv(`${name} report ${c.n}`, reportCsv(c.report))}>Download as a spreadsheet (CSV)</button><PrintButton about={`${name}, report ${c.n}`} />{onReopen ? <button type="button" className="text-button" onClick={onReopen}>Reopen</button> : null}</div>
    </section>
  );
}
