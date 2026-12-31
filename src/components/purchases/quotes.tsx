"use client";

import Link from "next/link";
import { useState } from "react";
import { money as amount } from "@/data/artists";
import { PARTY } from "@/data/cases";
import { amounts, ask, askChange, award, cheapest, compare, invite, leftToOrder, papersOf, quoteChanges, rateOf, setRate, standingOf, vendorById, wantedOf, type Compared, type Invite, type Purchase, type Purchasing, type Quote } from "@/data/purchases";
import { changePurchasing } from "@/data/purchases-store";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField } from "../work/fields";
import { Changes, dateText, FileLink, PapersBadge, Problem, StandingBadge, supplierHref } from "./parts";

export function QuotesPanel({ s, p, today, canEdit, money }: { s: Purchasing; p: Purchase; today: string; canEdit: boolean; money: boolean }) {
  const [inviting, setInviting] = useState(false);
  const [choosing, setChoosing] = useState<Compared | null>(null);
  const rows = compare(s, p, today);
  const best = cheapest(rows, p);
  const left = leftToOrder(s, p);
  const more = left.some((x) => x.left > 0);
  const others = s.vendors.filter((v) => !p.invites.some((i) => i.vendorId === v.id));
  const currencies = [...new Set(rows.map((r) => r.quote.currency))].filter((c) => c !== "EUR");
  const mayAward = canEdit && money && more && p.state === "approved";
  return (
    <>
      <section className="panel" aria-label="Comparison">
        <header>
          <div><h2>Quotes</h2><p>{p.invites.length ? "Amounts are before tax, with freight apart. The lowest full quote for the current lines is first." : "No supplier was asked yet."}</p></div>
          {canEdit && others.length ? <button type="button" className="button button-small" onClick={() => setInviting(true)}>Ask for quotes</button> : null}
        </header>
        {!money ? <p className="quiet">Prices are hidden, because your role cannot see financial details.</p> : rows.length ? (
          <>
            {canEdit ? currencies.map((c) => <RateForm key={c} p={p} currency={c} />) : null}
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Quotes side by side">
              <table className="work-table entry">
                <thead><tr>{["Supplier", "Goods", "Freight", "Total", "In EUR", "Delivery", "Payment terms", ""].map((t) => <th key={t} scope="col">{t || <span className="quiet">Choice</span>}</th>)}</tr></thead>
                <tbody>{rows.map((r) => {
                  const ordered = s.orders.some((o) => o.purchaseId === p.id && o.vendorId === r.vendorId && !o.cancelled);
                  return (
                    <tr key={r.vendorId}>
                      <th scope="row">{vendorById(s, r.vendorId).name}<small>Version {r.quote.n}, valid until {dateText(r.quote.validUntil)}</small>{r.warnings.map((w) => <small key={w} className="field-error">{w}</small>)}</th>
                      <td>{amount(r.goods, r.quote.currency)}</td>
                      <td>{r.quote.freight === "included" ? "Included" : amount(r.freight, r.quote.currency)}</td>
                      <td>{amount(r.net, r.quote.currency)}<small>{r.quote.taxIncluded ? "Quoted with" : "Quoted without"} {r.quote.taxRate}% tax</small></td>
                      <td><b>{r.eur === null ? "–" : amount(r.eur, "EUR")}</b>{r.vendorId === best && rows.length > 1 ? <small>Lowest full quote</small> : null}</td>
                      <td>{r.quote.leadDays === null ? "Not stated" : `${r.quote.leadDays} days`}</td>
                      <td>{r.quote.terms || "–"}</td>
                      <td>{ordered ? <span className="badge badge-done">Ordered</span> : mayAward ? <button type="button" className="button button-small" aria-label={`Choose ${vendorById(s, r.vendorId).name}`} onClick={() => setChoosing(r)}>Choose</button> : null}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
            {canEdit && more && p.state !== "approved" ? <p className="quiet stacked">The request has to be approved before you can choose.</p> : null}
          </>
        ) : p.invites.length ? <p className="empty">No quote has arrived yet.</p> : null}
      </section>
      {p.invites.length ? <section className="panel case-items" aria-label="Suppliers asked"><h2>Suppliers asked</h2>{p.invites.map((i) => <InviteRow key={i.vendorId} s={s} p={p} i={i} today={today} canEdit={canEdit} money={money} />)}</section> : null}
      {inviting ? (
        <FormModal title="Ask for quotes" saveLabel="Ask for quotes" initial={{ chosen: [] as string[], deadline: "" }} onClose={() => setInviting(false)} onSave={(r) => changePurchasing((x, act) => invite(x, p.id, r.chosen, r.deadline, today, act))}>
          {(r, set) => (
            <>
              <fieldset className="checks"><legend>Suppliers. They do not see each other.</legend>{others.map((v) => <label key={v.id} className="check"><input type="checkbox" checked={r.chosen.includes(v.id)} onChange={(e) => set({ chosen: e.target.checked ? [...r.chosen, v.id] : r.chosen.filter((x) => x !== v.id) })} />{v.name} <span className="quiet">{v.category}, {v.city || "no city"}</span></label>)}</fieldset>
              <div className="record-fields two stacked"><DateField label="Quotes until" value={r.deadline || null} onSave={(d) => set({ deadline: d ?? "" })} /></div>
              <p className="quiet stacked">No message is sent yet. The request appears under “What they see”.</p>
            </>
          )}
        </FormModal>
      ) : null}
      {choosing ? <AwardForm s={s} p={p} row={choosing} today={today} lowest={best === choosing.vendorId} onClose={() => setChoosing(null)} /> : null}
    </>
  );
}

function RateForm({ p, currency }: { p: Purchase; currency: string }) {
  const [rate, setValue] = useState(rateOf(p, currency));
  const [problem, setProblem] = useState("");
  return (
    <form className="stacked" onSubmit={(e) => { e.preventDefault(); setProblem(changePurchasing((s) => setRate(s, p.id, currency, rate))); }}>
      <div className="entry-row"><NumberField label={`1 ${currency} in EUR`} min={0} step="any" value={rate} onChange={setValue} /><button className="button button-small" disabled={rate === rateOf(p, currency)}>Use this rate</button></div>
      <Problem text={problem} />
    </form>
  );
}

export function QuoteLines({ p, q }: { p: Pick<Purchase, "lines">; q: Quote }) {
  const a = amounts(q);
  return (
    <>
      <dl className="terms">
        {q.lines.map((l) => { const line = p.lines.find((x) => x.id === l.lineId); return <div key={l.lineId}><dt>{line?.item ?? "Removed line"}</dt><dd>{l.quantity} × {amount(l.price, q.currency)}</dd></div>; })}
        <div><dt>Freight</dt><dd>{q.freight === "included" ? "Included in the prices" : amount(q.freight, q.currency)}</dd></div>
        <div><dt>Tax</dt><dd>{q.taxRate}%, {q.taxIncluded ? "included in the prices" : "added to the prices"}</dd></div>
        <div><dt>Total with tax</dt><dd>{amount(a.total, q.currency)}</dd></div>
        <div><dt>Delivery</dt><dd>{q.leadDays === null ? "Not stated" : `${q.leadDays} days after the order`}</dd></div>
        <div><dt>Valid until</dt><dd>{dateText(q.validUntil)}</dd></div>
        {q.terms ? <div><dt>Payment terms</dt><dd>{q.terms}</dd></div> : null}
      </dl>
      {q.note ? <p>“{q.note}”</p> : null}
      <FileLink link={q.link} />
    </>
  );
}

function InviteRow({ s, p, i, today, canEdit, money }: { s: Purchasing; p: Purchase; i: Invite; today: string; canEdit: boolean; money: boolean }) {
  const [text, setText] = useState("");
  const [asking, setAsking] = useState(false);
  const v = vendorById(s, i.vendorId);
  const wanted = wantedOf(i);
  const last = i.quotes.length;
  const mayAsk = canEdit && money && last > 0 && !wanted && !i.withdrawn && !s.orders.some((o) => o.purchaseId === p.id && o.vendorId === v.id && !o.cancelled);
  const late = !i.quotes.length && !!today && i.deadline < today;
  return (
    <details className="case-item">
      <summary><b>{v.name}</b><PapersBadge papers={papersOf(v, today)} />{standingOf(v) === "refused" ? <StandingBadge v={v} /> : null}{wanted ? <span className="chip">Changed quote asked for</span> : null}<span className={late ? "due due-late" : "quiet"}>{i.quotes.length ? `${i.quotes.length} ${i.quotes.length === 1 ? "version" : "versions"}` : `Quote due ${dateText(i.deadline)}${late ? " · overdue" : ""}`}</span></summary>
      <div>
        <p><Link href={supplierHref(v.id)}>Supplier record</Link></p>
        {money ? i.quotes.toReversed().map((q) => <article key={q.n} className="revision"><p><b>Version {q.n}</b> <When at={q.at} />{q.spec < p.spec ? <span className="chip">For specification {q.spec}</span> : null}</p><Changes title={`Different from version ${q.n - 1}`} list={quoteChanges(p, i.quotes, q.n)} /><QuoteLines p={p} q={q} /></article>) : null}
        {i.requests?.length ? <><h3>Changes asked for</h3><ul className="rows">{i.requests.toReversed().map((r) => <li key={r.n}><div><b>{r.text}</b><small>For version {r.n}, until {dateText(r.until)} · {personName(r.by)} <When at={r.at} /></small></div><span className="quiet">{r === wanted ? (today && r.until < today ? "Overdue" : "Waiting") : `Answered with version ${r.n + 1}`}</span></li>)}</ul></> : null}
        {mayAsk ? <button type="button" className="button button-small" onClick={() => setAsking(true)}>Ask for a changed quote</button> : null}
        <ul className="comments">{i.messages.map((m) => <li key={m.id}><b>{m.by === PARTY ? v.name : personName(m.by)}</b> <When at={m.at} /><p>{m.text}</p></li>)}</ul>
        {canEdit ? (
          <form className="send-form" onSubmit={(e) => { e.preventDefault(); if (!changePurchasing((x, act) => ask(x, p.id, v.id, text, act))) setText(""); }}>
            <textarea rows={2} aria-label={`Message to ${v.name}`} placeholder={`Ask ${v.name} something. Other suppliers do not see it.`} value={text} onChange={(e) => setText(e.target.value)} /><button className="button button-small" disabled={!text.trim()}>Save message</button>
          </form>
        ) : null}
      </div>
      {asking ? (
        <FormModal title={`Ask ${v.name} for a changed quote`} saveLabel="Ask" initial={{ text: "", until: null as string | null }} onClose={() => setAsking(false)} onSave={(r) => changePurchasing((x, act) => askChange(x, p.id, v.id, last, r.text, r.until, today, act))}>
          {(r, set) => <><p>Version {last} stays readable. Other suppliers do not see this.</p><Area label="What should change. The supplier reads this" value={r.text} onChange={(t) => set({ text: t })} /><DateField label="New quote until" value={r.until} onSave={(until) => set({ until })} /></>}
        </FormModal>
      ) : null}
    </details>
  );
}

function AwardForm({ s, p, row, today, lowest, onClose }: { s: Purchasing; p: Purchase; row: Compared; today: string; lowest: boolean; onClose: () => void }) {
  const q = row.quote;
  const left = leftToOrder(s, p);
  const offered = q.lines.flatMap((l) => { const x = left.find((y) => y.line.id === l.lineId); return x ? [{ ...l, line: x.line, max: Math.min(l.quantity, x.left) }] : []; });
  const included = q.freight === "included";
  return (
    <FormModal title={`Order from ${vendorById(s, row.vendorId).name}`} saveLabel="Place the order" initial={{ quantities: Object.fromEntries(offered.map((l) => [l.lineId, l.max])) as Record<string, number>, freight: included ? 0 : (q.freight as number), reason: "" }} onClose={onClose}
      onSave={(r) => changePurchasing((x, act) => award(x, p.id, { ...r, vendorId: row.vendorId, quoteN: q.n }, today, act))}>
      {(r, set) => (
        <>
          {lowest ? null : <p className="warnings">This is not the lowest full quote. Say below why you choose it.</p>}
          <div className="record-fields two stacked">
            {offered.map((l) => <NumberField key={l.lineId} label={`${l.line.item}, up to ${l.max}`} min={0} max={l.max} value={r.quantities[l.lineId]} onChange={(n) => set({ quantities: { ...r.quantities, [l.lineId]: n ?? 0 } })} />)}
            {included ? null : <NumberField label={`Freight, ${q.currency}`} min={0} step="any" value={r.freight} onChange={(freight) => set({ freight: freight ?? 0 })} />}
          </div>
          <p className="stacked">Total with tax: <b>{amount(amounts({ ...q, freight: r.freight, lines: offered.map((l) => ({ price: l.price, quantity: r.quantities[l.lineId] })) }).total, q.currency)}</b></p>
          <Area label="Why this quote" value={r.reason} onChange={(reason) => set({ reason })} />
          <p className="quiet stacked">You can order a part here and the rest from another supplier. No order is sent yet.</p>
        </>
      )}
    </FormModal>
  );
}
