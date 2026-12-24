"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { downloadCsv } from "@/data/csv";
import { afterCount, approveFix, closeMerchandise, compare, countReasons, KINDS, openPoints, placeName, proposeFix, reopenMerchandise, reportCsv, saveCount, startCount, toCount, variantName, type Closing, type Count, type Report } from "@/data/merchandise";
import { changeMerchandise } from "@/data/merchandise-store";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { Amount, MoneyTable } from "../finance/parts";
import { Badge } from "../production/parts";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { MerchPage, useMerchData, type MerchData } from "./parts";

export function CountsScreen() {
  const d = useMerchData();
  const [placeId, setPlaceId] = useState("");
  const [problem, setProblem] = useState("");
  const counts = d.s.counts.filter((c) => c.scope === d.scope).toReversed();
  return (
    <MerchPage d={d} title="Counts & closing" note="Count each stand, explain the differences, then close the episode.">
      {d.canEdit && d.places.length ? (
        <section className="panel" aria-label="Start a count">
          <h2>Count a place</h2>
          <p>The moment you start is frozen. What is sold later is shown apart and does not change the count.</p>
          <form className="entry-row" onSubmit={(e) => { e.preventDefault(); setProblem(changeMerchandise((x, act) => startCount(x, d.scope, placeId, act))); }}>
            <SelectField label="Place" value={placeId} empty="Choose" options={d.places.map((p) => ({ id: p.id, label: p.name }))} onChange={setPlaceId} />
            <button className="button button-small">Start now</button>
          </form>
          <Problem text={problem} />
        </section>
      ) : null}
      {counts.map((c) => (c.lines ? <CountPanel key={c.id} d={d} c={c} /> : <CountForm key={c.id} d={d} c={c} />))}
      {counts.length ? null : <p className="empty">No counts yet.</p>}
      {d.episode ? <ClosingPart key={d.scope} d={d} /> : null}
    </MerchPage>
  );
}

function CountForm({ d, c }: { d: MerchData; c: Count }) {
  const items = toCount(d.s, c);
  const [found, setFound] = useState<Record<string, number | null>>({});
  const [sheet, setSheet] = useState("");
  const [problem, setProblem] = useState("");
  return (
    <section className="panel" aria-label={`Count of ${placeName(d.s, c.placeId)}`}>
      <header><div><h2>{placeName(d.s, c.placeId)}</h2><p>Frozen at <When at={c.at} /> by {personName(c.by)}</p></div><Badge colour="in-progress">Counting</Badge></header>
      {items.length ? (
        <form onSubmit={(e) => { e.preventDefault(); setProblem(changeMerchandise((x) => saveCount(x, c.id, items.map((variantId) => ({ variantId, counted: found[variantId] ?? null })), sheet))); }}>
          <p>Count only goods in good condition. The expected numbers show after you save.</p>
          <div className="record-fields two">{items.map((id) => <NumberField key={id} label={variantName(d.s, id)} min={0} value={found[id] ?? null} disabled={!d.canEdit} onChange={(n) => setFound({ ...found, [id]: n })} />)}<TextField label="Link to the count sheet" placeholder="https://" value={sheet} onChange={setSheet} /></div>
          {d.canEdit ? <p><button className="button button-small button-primary">Save the count</button></p> : null}
          <Problem text={problem} />
        </form>
      ) : <p className="quiet">Nothing was ever recorded at this place.</p>}
    </section>
  );
}

function CountPanel({ d, c }: { d: MerchData; c: Count }) {
  const { s } = d;
  const [explaining, setExplaining] = useState("");
  const [problem, setProblem] = useState("");
  const rows = compare(s, c);
  const open = rows.filter((x) => x.difference);
  const later = afterCount(s, c);
  const name = placeName(s, c.placeId);
  return (
    <section className="panel" aria-label={`Count of ${name}`}>
      <header><div><h2>{name}</h2><p>Counted by {personName(c.by)}, <When at={c.at} /> <FileLink link={c.sheet}>Open the count sheet</FileLink></p></div><Badge colour={open.length ? "blocked" : "done"}>{open.length ? `${open.length} ${open.length === 1 ? "difference" : "differences"}` : "All explained"}</Badge></header>
      <MoneyTable label={`Comparison for ${name}`} head={["Item", "Came in", "Sent on", "Sold", "Returned", "Other", "Expected", "Counted", "Difference"]}>
        {rows.map((x) => <tr key={x.variantId}><th scope="row">{variantName(s, x.variantId)}</th>{[x.arrived, x.sent, x.sold, x.back, x.other, x.expected].map((n, i) => <td key={i}>{n}</td>)}<td>{x.counted ?? "Not counted"}</td><td><b className={x.difference ? "loss" : undefined}>{x.difference > 0 ? `+${x.difference}` : x.difference}</b></td></tr>)}
      </MoneyTable>
      {rows.some((x) => x.difference || x.fix) ? (
        <ul className="rows">{rows.filter((x) => x.difference || x.fix).map((x) => {
          const waits = x.fix && !x.fix.approved;
          return (
            <li key={x.variantId}>
              <div><b>{variantName(s, x.variantId)}: {x.fix ? x.fix.reason : "not explained yet"}</b><small>{x.fix ? `${x.fix.quantity > 0 ? "+" : ""}${x.fix.quantity} · ${personName(x.fix.ownerId)} follows it up${x.fix.approved ? ` · approved by ${personName(x.fix.approved.by)}` : ""}` : `${Math.abs(x.difference)} ${x.difference < 0 ? "missing" : "too many"}`}{waits && x.fix!.quantity !== x.difference ? ". The difference changed, so explain it again" : ""}</small></div>
              <span className="inline-actions">
                {waits && d.canApprove && x.fix!.quantity === x.difference ? <button type="button" className="button button-small" onClick={() => setProblem(changeMerchandise((y, act) => approveFix(y, c.id, x.variantId, act)))}>Approve the correction</button> : null}
                {x.difference && d.canEdit ? <button type="button" className="text-button" onClick={() => setExplaining(x.variantId)}>Explain</button> : null}
              </span>
            </li>
          );
        })}</ul>
      ) : null}
      <Problem text={problem} />
      {later.length ? <details className="finance-more"><summary>{later.length} {later.length === 1 ? "movement" : "movements"} after the count</summary><ul className="rows">{later.map((m) => <li key={m.id}><div><b>{KINDS[m.kind]}: {m.quantity} × {variantName(s, m.variantId)}</b><small>{m.ref} · <When at={m.when} /></small></div></li>)}</ul></details> : null}
      {explaining ? (
        <FormModal title={`Difference in ${variantName(s, explaining)}`} saveLabel="Propose" initial={{ reason: "", ownerId: "commercial-lead" }} onClose={() => setExplaining("")} onSave={(r) => changeMerchandise((y, act) => proposeFix(y, c.id, explaining, r.reason, r.ownerId, act))}>
          {(r, set) => <><p>Stock changes only after somebody approves it. If you counted wrong, start a new count instead.</p><div className="record-fields two"><SelectField label="Reason" value={r.reason} empty="Choose" options={countReasons} onChange={(reason) => set({ reason })} /><SelectField label="Who follows it up" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></div></>}
        </FormModal>
      ) : null}
    </section>
  );
}

function ClosingPart({ d }: { d: MerchData }) {
  const { s, f, scope, today, episode } = d;
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState("");
  const [reopening, setReopening] = useState(false);
  // An amount in an open point is a financial detail.
  const open = useMemo(() => openPoints(s, f, scope, today), [s, f, scope, today]);
  const early = !!(episode!.date && today && episode!.date > today);
  const reports = s.closings.filter((c) => c.scope === scope).toReversed();
  return (
    <>
      {d.closed ? null : (
        <section className="panel" aria-label="Close merchandise">
          <h2>Close {episode!.name}</h2>
          <p>{early ? `The event is on ${dateText(episode!.date)}. You can close it afterwards.` : "Settle each point, or say why it may stay open. The report then keeps its figures."}</p>
          {open.length ? <ul className="rows open-points">{open.map((p) => <li key={p.key}><div><Link href={p.href}><b>{!d.money && p.key.startsWith("money") ? "Payouts and sales differ" : p.text}</b></Link></div>{d.canApprove && !early ? <div className="entry-row"><TextField label="Why it may stay open" value={reasons[p.key] ?? ""} onChange={(v) => setReasons({ ...reasons, [p.key]: v })} /></div> : null}</li>)}</ul> : <p className="empty">Nothing is open.</p>}
          {d.canApprove && !early ? <p><button type="button" className="button button-primary" onClick={() => setProblem(changeMerchandise((x, act) => closeMerchandise(x, f, scope, reasons, episode!.date, today, act)))}>Close merchandise</button></p> : null}
          <Problem text={d.money ? problem : problem && "Settle every point, or say why it may stay open."} />
        </section>
      )}
      {reports.map((c, i) => <ReportPanel key={c.n} c={c} name={episode!.name} money={d.money} onReopen={i === 0 && d.closed && d.mayApprove ? () => setReopening(true) : undefined} />)}
      {reopening ? <FormModal title="Reopen merchandise" saveLabel="Reopen" initial={{ reason: "" }} onClose={() => setReopening(false)} onSave={(r) => changeMerchandise((x, act) => reopenMerchandise(x, scope, r.reason, act))}>{(r, set) => <><p>The closed report stays as it is. Closing again makes a new one.</p><Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </>
  );
}

function ReportPanel({ c, name, money, onReopen }: { c: Closing; name: string; money: boolean; onReopen?: () => void }) {
  const r: Report = money ? c.report : { ...c.report, money: [] };
  return (
    <section className="panel" aria-label={`Merchandise report ${c.n}`}>
      <header><div><h2>Report {c.n}</h2><p>Closed by {personName(c.by)}, <When at={c.at} /></p></div><Badge colour={c.reopened ? "" : "done"}>{c.reopened ? "Reopened" : "Closed"}</Badge></header>
      {c.reopened ? <p className="returned">{personName(c.reopened.by)}: {c.reopened.reason}</p> : null}
      <MoneyTable label={`Items in report ${c.n}`} head={["Item", "Arrived", "Sold", "Returned", "Returned damaged", "Written off", "Corrected", "Left", "Damaged"]}>{r.items.map((i) => <tr key={i.variantId}><th scope="row">{i.name}<small>{i.sku}</small></th>{[i.arrived, i.sold, i.returned, i.returnedDamaged, i.writtenOff, i.corrected, i.left, i.damaged].map((n, k) => <td key={k}>{n}</td>)}</tr>)}</MoneyTable>
      {r.money.length ? <><h3>Money</h3><MoneyTable label={`Money in report ${c.n}`} head={["Till", "Sold", "Refunds", "Net sales", "Paid out", "Open"]}>{r.money.map((m) => <tr key={m.provider + m.currency}><th scope="row">{m.provider}</th>{[m.gross, m.refunds, m.net, m.payout, m.open].map((n, k) => <td key={k}><Amount n={n} currency={m.currency} /></td>)}</tr>)}</MoneyTable></> : null}
      {c.accepted.length ? <><h3>Left open</h3><ul className="rows">{c.accepted.filter((x) => money || !/[€£$]|payouts/.test(x.text)).map((x) => <li key={x.text}><div><b>{x.text}</b><small>{x.reason}</small></div></li>)}</ul></> : null}
      <div className="inline-actions wrap"><button type="button" className="text-button" onClick={() => downloadCsv(`${name} merchandise report ${c.n}`, reportCsv(r))}>Download as a spreadsheet (CSV)</button>{onReopen ? <button type="button" className="text-button" onClick={onReopen}>Reopen</button> : null}</div>
    </section>
  );
}
