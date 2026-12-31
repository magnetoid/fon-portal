"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { downloadCsv } from "@/data/csv";
import { afterCount, approveFix, closeMerchandise, closeShift, compare, countReasons, explainShift, KINDS, openPoints, placeName, proposeFix, reopenMerchandise, reportCsv, reviewShift, saveCount, shiftReasons, shiftResult, startCount, toCount, uncounted, variantName, waiting, type Closing, type Count, type Report } from "@/data/merchandise";
import { changeMerchandise } from "@/data/merchandise-store";
import { CURRENCIES } from "@/data/plan";
import { personName } from "@/data/work";
import { ownerOr } from "@/data/me";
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
      {d.episode ? <ShiftsPart key={`cash ${d.scope}`} d={d} /> : null}
      {d.episode ? <ClosingPart key={d.scope} d={d} /> : null}
    </MerchPage>
  );
}

const SHIFT = { matches: ["Matches", "done"], reviewed: ["Difference accepted", "done"], review: ["Waits for review", "in-progress"], explain: ["Difference", "blocked"] } as const;
/** Everybody may count. What the till expects, and the difference, is for people who may see money. */
function ShiftsPart({ d }: { d: MerchData }) {
  const { s, scope } = d;
  const [doing, setDoing] = useState<"count" | { explain: string } | null>(null);
  const [problem, setProblem] = useState("");
  const stands = d.places.filter((p) => p.kind === "stand").map((p) => ({ id: p.id, label: p.name }));
  const list = (s.shifts ?? []).filter((x) => x.scope === scope).toReversed();
  const left = uncounted(s, scope);
  const lost = waiting(s, scope).filter((x) => !x.placeId).length;
  const close = () => setDoing(null);
  return (
    <section className="panel" aria-label="Cash and card">
      <header><div><h2>Cash and card</h2><p>Count the money when a shift ends. It is compared with the sales at that stand since the count before.</p></div>{d.canEdit && stands.length ? <button type="button" className="button button-small" onClick={() => setDoing("count")}>Count the money</button> : null}</header>
      {left.length ? <p className="quiet">Not counted yet: {left.map((x) => `${placeName(s, x.placeId)}, ${x.lines} till ${x.lines === 1 ? "line" : "lines"} in ${x.currency}`).join("; ")}.</p> : null}
      {lost ? <p className="returned">{lost} till {lost === 1 ? "line has" : "lines have"} no known place and {lost === 1 ? "is" : "are"} missing here. <Link href={`/stand-sales?episode=${scope}`}>Match them</Link></p> : null}
      {list.length ? <ul className="rows">{list.map((x) => {
        const r = shiftResult(s, x), [text, colour] = SHIFT[r.state], name = placeName(s, x.placeId);
        const part = (label: string, counted: number, expected: number, difference: number) => <small>{label}: {d.money ? <><Amount n={counted} currency={x.currency} /> counted, <Amount n={expected} currency={x.currency} /> expected{difference ? <b className="loss">, <Amount n={Math.abs(difference)} currency={x.currency} /> {difference < 0 ? "missing" : "too much"}</b> : null}</> : "counted"}</small>;
        return (
          <li key={x.id}>
            <div><b>{name}, <When at={x.at} /></b><small>Counted by {personName(x.by)}{x.note ? ` · ${x.note}` : ""}</small>{part("Cash with the float", x.cash, r.expected.cash, r.cash)}{part("Card", x.card, r.expected.card, r.card)}
              {x.answer ? <small>{x.answer.reason} · {personName(x.answer.ownerId)} follows it up</small> : null}
              {x.review ? <small>{r.state === "reviewed" ? "Accepted" : "Accepted before a later till line changed it"} by {personName(x.review.by)}, <When at={x.review.at} /></small> : null}</div>
            <span className="inline-actions"><Badge colour={colour}>{text}</Badge>
              {r.state === "review" && d.canApprove && d.money ? <button type="button" className="button button-small" aria-label={`Accept the difference at ${name}`} onClick={() => setProblem(changeMerchandise((y, act) => reviewShift(y, x.id, r, act)))}>Accept</button> : null}
              {d.canEdit && (r.state === "explain" || r.state === "review") ? <button type="button" className="text-button" aria-label={`Explain the money at ${name}`} onClick={() => setDoing({ explain: x.id })}>Explain</button> : null}</span>
          </li>
        );
      })}</ul> : <p className="empty">No money was counted yet.</p>}
      <Problem text={problem} />
      {doing === "count" ? (
        <FormModal title="Count the money" saveLabel="Save the count" initial={{ placeId: "", currency: left[0]?.currency ?? "EUR", float: null as number | null, cash: null as number | null, card: null as number | null, note: "" }} onClose={close} onSave={(r) => changeMerchandise((y, act) => closeShift(y, scope, r, act))}>
          {(r, set) => <><p>The moment you save ends the shift. What the till expects shows afterwards, and the count cannot be changed.</p><div className="record-fields two">
            <SelectField label="Stand" value={r.placeId} empty="Choose" options={stands} onChange={(placeId) => set({ placeId })} />
            <SelectField label="Currency" value={r.currency} options={CURRENCIES.map((c) => ({ id: c, label: c }))} onChange={(currency) => set({ currency })} />
            <NumberField label="Cash in the drawer at the start" min={0} step="0.01" value={r.float} onChange={(float) => set({ float })} />
            <NumberField label="Cash in the drawer now" min={0} step="0.01" value={r.cash} onChange={(cash) => set({ cash })} />
            <NumberField label="Total of the card slips" min={0} step="0.01" value={r.card} onChange={(card) => set({ card })} />
            <TextField label="Note" value={r.note} onChange={(note) => set({ note })} />
          </div></>}
        </FormModal>
      ) : doing ? (
        <FormModal title="Explain the difference" initial={{ reason: "", ownerId: ownerOr("commercial-lead") }} onClose={close} onSave={(r) => changeMerchandise((y, act) => explainShift(y, doing.explain, r.reason, r.ownerId, act))}>
          {(r, set) => <><p>Somebody who may approve then accepts the difference. The figures stay as they are.</p><div className="record-fields two"><SelectField label="Reason" value={r.reason} empty="Choose" options={shiftReasons} onChange={(reason) => set({ reason })} /><SelectField label="Who follows it up" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></div></>}
        </FormModal>
      ) : null}
    </section>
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
        <FormModal title={`Difference in ${variantName(s, explaining)}`} saveLabel="Propose" initial={{ reason: "", ownerId: ownerOr("commercial-lead") }} onClose={() => setExplaining("")} onSave={(r) => changeMerchandise((y, act) => proposeFix(y, c.id, explaining, r.reason, r.ownerId, act))}>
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
