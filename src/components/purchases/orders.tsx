"use client";

import Link from "next/link";
import { useState } from "react";
import { money as amount } from "@/data/artists";
import { addCredit, addInvoice, amendOrder, amounts, cancelInvoice, cancelOrder, changesIn, commitment, correctInvoice, current, liveInvoices, fixLabel, FIXES, lineState, matchOf, ordersOf, orderStatus, receive, reportMissing, resolveProblem, vendorById, type Fix, type Order, type Purchase, type Purchasing, type Receipt, type ReceiptLine } from "@/data/purchases";
import { changePurchasing } from "@/data/purchases-store";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { useToday } from "@/data/work-store";
import { Area } from "../artists/parts";
import { DueText, When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { dateText, FileLink, OrderBadge, purchaseHref } from "./parts";

export function OrdersPanel({ s, p, canEdit, money }: { s: Purchasing; p: Purchase; canEdit: boolean; money: boolean }) {
  const orders = ordersOf(s, p.id);
  if (!orders.length) return <section className="panel"><h2>Orders</h2><p>No order yet. <Link href={purchaseHref(p.id, "quotes")}>Choose a quote</Link> to place one.</p></section>;
  return <>{orders.map((o) => <OrderView key={o.id} s={s} o={o} service={p.kind === "service"} canEdit={canEdit && !o.cancelled} money={money} />)}</>;
}

type Form = "receive" | "missing" | "amend" | "invoice" | "cancel" | { fix: string } | { credit: string } | { correct: string } | { stop: string };

function OrderView({ s, o, service, canEdit, money }: { s: Purchasing; o: Order; service: boolean; canEdit: boolean; money: boolean }) {
  const [form, setForm] = useState<Form | null>(null);
  const v = current(o);
  const status = orderStatus(o);
  const total = commitment(o);
  const lines = v.lines.map((l) => ({ l, st: lineState(o, l.lineId) }));
  const open = lines.some((x) => x.st.open > 0);
  const cash = (n: number) => amount(n, o.currency);
  const itemOf = (id: string) => v.lines.find((l) => l.lineId === id)!.item;
  return (
    <section className="panel" aria-label={`Order ${o.code}`}>
      <header><div><h2>{o.code} · {vendorById(s, o.vendorId).name}</h2><p>Version {v.n}, from quote version {o.quoteN}. {v.answer ? (v.answer.kind === "accepted" ? "The supplier confirmed it." : `The supplier disagrees: ${v.answer.note}`) : o.cancelled ? "" : "The supplier has not confirmed it."}</p></div><OrderBadge status={status} /></header>
      {o.cancelled ? <p className="returned"><b>Cancelled:</b> {o.cancelled}</p> : null}
      {canEdit ? (
        <div className="inline-actions wrap">
          {open ? <button type="button" className="button button-small button-primary" onClick={() => setForm("receive")}>{service ? "Record finished work" : "Record a delivery"}</button> : null}
          {open ? <button type="button" className="button button-small" onClick={() => setForm("missing")}>Report missing items</button> : null}
          {money ? <><button type="button" className="button button-small" onClick={() => setForm("invoice")}>Record an invoice</button><button type="button" className="button button-small" onClick={() => setForm("amend")}>Change the order</button></> : null}
          {!o.receipts.length && !liveInvoices(o).length ? <button type="button" className="text-button" onClick={() => setForm("cancel")}>Cancel order</button> : null}
        </div>
      ) : null}
      <dl className="summary stacked">
        <div><dt>Delivery</dt><dd>{dateText(v.delivery)}, {v.site || "place to confirm"}</dd></div>
        {money ? <><div><dt>Ordered with tax</dt><dd>{cash(total.ordered)}</dd></div><div><dt>May be paid</dt><dd>{cash(total.payable)}</dd></div><div><dt>Held</dt><dd className={total.held ? "loss" : undefined}>{cash(total.held)}</dd></div></> : null}
      </dl>
      <div className="table-scroll" tabIndex={0} role="region" aria-label={`Lines of ${o.code}`}>
        <table className="work-table entry">
          <thead><tr>{["Item", "Ordered", "Accepted", "Damaged", "Rejected", "Credited", "Still expected", ...(money ? ["Price"] : [])].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>{lines.map(({ l, st }) => <tr key={l.lineId}><th scope="row">{l.item}</th><td>{st.ordered} {l.unit}</td><td>{st.accepted}</td><td>{st.damaged}</td><td>{st.rejected}</td><td>{st.credited}</td><td><b>{Math.max(0, st.open)}</b></td>{money ? <td>{cash(l.price)}</td> : null}</tr>)}</tbody>
        </table>
      </div>
      {o.problems.length ? (
        <section className="record-section" aria-label="Delivery problems">
          <h2>Delivery problems</h2>
          <ul className="rows">{o.problems.map((x) => (
            <li key={x.id}>
              <div><b>{x.quantity} × {itemOf(x.lineId)}, {x.kind}</b><small>{x.text}</small>{x.proposal && !x.resolution ? <small>The supplier proposes: {fixLabel(x.proposal.kind).toLowerCase()}. {x.proposal.note}</small> : null}<small>{personName(x.ownerId)}{x.resolution ? null : <> <DueText due={x.due} /></>}</small></div>
              {x.resolution ? <span className="badge badge-done">Agreed: {fixLabel(x.resolution.kind).toLowerCase()}</span> : canEdit ? <button type="button" className="button button-small" onClick={() => setForm({ fix: x.id })}>Solve</button> : <span className="badge badge-blocked">Open</span>}
            </li>
          ))}</ul>
        </section>
      ) : null}
      {o.receipts.length ? (
        <section className="record-section" aria-label="Deliveries">
          <h2>{service ? "Finished work" : "Deliveries"}</h2>
          <ul className="rows">{o.receipts.map((r) => <li key={r.id}><div><b>{r.note}</b><small>{r.lines.map((l) => [l.accepted ? `${l.accepted} accepted` : "", l.damaged ? `${l.damaged} damaged` : "", l.rejected ? `${l.rejected} rejected` : ""].filter(Boolean).join(", ").concat(` · ${itemOf(l.lineId)}`)).join("; ")}</small><small>{personName(r.by)} <When at={r.at} />{r.carrier ? ` · ${r.carrier}` : ""}</small>{r.day ? <small>Finished on {dateText(r.day)}, checked by {personName(r.checkedBy ?? r.by)}</small> : null}</div><FileLink link={r.link}>Evidence</FileLink></li>)}</ul>
        </section>
      ) : null}
      {money && o.invoices.length ? (
        <section className="record-section" aria-label="Invoices">
          <h2>Invoices</h2>
          <ul className="rows">{o.invoices.map((i) => {
            const m = matchOf(o, i);
            const next = o.invoices.find((x) => x.replaces === i.id);
            if (i.cancelled) return <li key={i.id}><div><b>{i.number}, {cash(amounts({ ...v, lines: i.lines, freight: i.freight }).total)} with tax</b><small>{next ? `Replaced by the corrected entry${next.number === i.number ? "" : ` ${next.number}`}` : "Entered by mistake"}: {i.cancelled.reason}</small><small>{personName(i.cancelled.by)} <When at={i.cancelled.at} /></small><FileLink link={i.link} /></div><span className="badge">{next ? "Corrected" : "Cancelled"}</span></li>;
            return (
              <li key={i.id}>
                <div><b>{i.number}, {cash(m.total)} with tax</b><small>May be paid: {cash(m.payable)}{m.credited ? ` · Credited: ${cash(m.credited)}` : ""}{m.held ? ` · Held: ${cash(m.held)}` : ""}</small>{m.why.map((w) => <small key={w} className="loss">{w}</small>)}<FileLink link={i.link} /></div>
                {canEdit && !i.credits.length ? <><button type="button" className="text-button" onClick={() => setForm({ correct: i.id })}>Correct</button><button type="button" className="text-button" onClick={() => setForm({ stop: i.id })}>Cancel invoice</button></> : null}
                {canEdit && m.credited < m.total ? <button type="button" className="button button-small" onClick={() => setForm({ credit: i.id })}>Record a credit note</button> : null}
                <span className={`badge badge-${m.held ? "blocked" : "done"}`}>{m.held ? "Partly held" : "Matched"}</span>
              </li>
            );
          })}</ul>
          <p className="quiet">Nothing is paid from here. Finance reads these amounts.</p>
        </section>
      ) : null}
      {o.versions.length > 1 ? (
        <section className="record-section" aria-label="Order versions">
          <h2>Order versions</h2>
          <ul className="rows">{o.versions.toReversed().map((x) => <li key={x.n}><div><b>Version {x.n}{x.reason ? `: ${x.reason}` : ""}</b>{changesIn(o, x.n).filter((t) => money || !/price|^Freight/.test(t)).map((t) => <small key={t}>{t}</small>)}<small>{personName(x.by)} <When at={x.at} /></small></div>{money ? <b>{cash(amounts(x).total)}</b> : null}</li>)}</ul>
        </section>
      ) : null}
      {form ? <OrderForm o={o} form={form} service={service} onClose={() => setForm(null)} /> : null}
    </section>
  );
}

function OrderForm({ o, form, service, onClose }: { o: Order; form: Form; service: boolean; onClose: () => void }) {
  const today = useToday();
  const v = current(o);
  const open = v.lines.map((l) => ({ ...l, open: lineState(o, l.lineId).open })).filter((l) => l.open > 0);
  const tax = v.taxIncluded ? "with tax" : "without tax";
  if (form === "receive") return (
    <FormModal title={service ? "Finished work" : "Delivery"} saveLabel="Record" initial={{ note: "", carrier: "", link: "", remark: "", lines: open.map((l): ReceiptLine => ({ lineId: l.lineId, accepted: 0, damaged: 0, rejected: 0 })), ...(service ? { day: today, checkedBy: CURRENT_PERSON_ID } : {}) } as Omit<Receipt, "id" | "by" | "at">} onClose={onClose} onSave={(r) => (r.day && today && r.day > today ? "Pick a day that has come." : changePurchasing((s, act) => receive(s, o.id, r, act)))}>
      {(r, set) => (
        <>
          <div className="record-fields two"><TextField label={service ? "Number of the work report" : "Number of the delivery note"} value={r.note} onChange={(note) => set({ note })} /><TextField label={service ? "Done by" : "Carrier"} value={r.carrier} onChange={(carrier) => set({ carrier })} />{service ? <><DateField label="Finished on" value={r.day || null} onSave={(day) => set({ day: day ?? "" })} /><SelectField label="Who checked the work" value={r.checkedBy ?? ""} options={OPTIONS.people} onChange={(checkedBy) => set({ checkedBy })} /></> : null}</div>
          {r.lines.map((l, i) => {
            const put = (change: Partial<ReceiptLine>) => set({ lines: r.lines.with(i, { ...l, ...change }) });
            return (
              <fieldset key={l.lineId} className="cost stacked"><legend>{open[i].item}, {open[i].open} {open[i].unit} expected</legend>
                <div className="entry-row">
                  <NumberField label="Accepted" min={0} value={l.accepted || null} onChange={(n) => put({ accepted: n ?? 0 })} />
                  <NumberField label="Damaged" min={0} value={l.damaged || null} onChange={(n) => put({ damaged: n ?? 0 })} />
                  <NumberField label="Rejected" min={0} value={l.rejected || null} onChange={(n) => put({ rejected: n ?? 0 })} />
                </div>
              </fieldset>
            );
          })}
          <Area label="What is wrong with damaged or rejected items. The supplier reads this" value={r.remark} onChange={(remark) => set({ remark })} />
          <div className="stacked"><FileField label="Link to photos or a signed note" value={r.link} onChange={(link) => set({ link })} /></div>
        </>
      )}
    </FormModal>
  );
  if (form === "missing") return (
    <FormModal title="Missing items" saveLabel="Report" initial={{ lineId: open[0].lineId, quantity: 1 as number | null, text: "", due: null as string | null }} onClose={onClose} onSave={(r) => changePurchasing((s, act) => reportMissing(s, o.id, { ...r, quantity: r.quantity ?? 0 }, act))}>
      {(r, set) => <><div className="record-fields"><SelectField label="Item" value={r.lineId} options={open.map((l) => ({ id: l.lineId, label: l.item }))} onChange={(lineId) => set({ lineId })} /><NumberField label="How many" min={0} value={r.quantity} onChange={(quantity) => set({ quantity })} /><DateField label="Solve by" value={r.due} onSave={(due) => set({ due })} /></div><Area label="What happened. The supplier reads this" value={r.text} onChange={(text) => set({ text })} /></>}
    </FormModal>
  );
  if (form === "amend") return (
    <FormModal title={`Change ${o.code}`} saveLabel={`Save version ${v.n + 1}`} initial={{ lines: v.lines.map(({ lineId, quantity, price }) => ({ lineId, quantity, price })), freight: v.freight, delivery: v.delivery, site: v.site, reason: "" }} onClose={onClose} onSave={(r) => changePurchasing((s, act) => amendOrder(s, o.id, v.n, r, act))}>
      {(r, set) => (
        <>
          <p className="quiet">The earlier version stays readable, and the supplier has to confirm the new one.</p>
          {r.lines.map((l, i) => <fieldset key={l.lineId} className="cost stacked"><legend>{v.lines[i].item}</legend><div className="entry-row"><NumberField label="Quantity" min={0} value={l.quantity} onChange={(n) => set({ lines: r.lines.with(i, { ...l, quantity: n ?? 0 }) })} /><NumberField label={`Price ${tax}, ${o.currency}`} min={0} step="any" value={l.price} onChange={(n) => set({ lines: r.lines.with(i, { ...l, price: n ?? 0 }) })} /></div></fieldset>)}
          <div className="record-fields"><NumberField label={`Freight, ${o.currency}`} min={0} step="any" value={r.freight} onChange={(n) => set({ freight: n ?? 0 })} /><DateField label="Delivery" value={r.delivery} onSave={(delivery) => set({ delivery })} /><TextField label="Delivery place" value={r.site} onChange={(site) => set({ site })} /></div>
          <Area label="Why it changes" value={r.reason} onChange={(reason) => set({ reason })} />
        </>
      )}
    </FormModal>
  );
  if (typeof form === "object" && "stop" in form) return (
    <FormModal title={`Cancel invoice ${o.invoices.find((x) => x.id === form.stop)!.number}`} saveLabel="Cancel the invoice" initial={{ reason: "" }} onClose={onClose} onSave={(r) => changePurchasing((s, act) => cancelInvoice(s, o.id, form.stop, r.reason, act))}>
      {(r, set) => <><p>For an invoice that was entered by mistake or belongs to another order. The entry stays in the list and nothing is paid for it.</p><Area label="What was wrong" value={r.reason} onChange={(reason) => set({ reason })} /></>}
    </FormModal>
  );
  const wrong = typeof form === "object" && "correct" in form ? o.invoices.find((x) => x.id === form.correct)! : null;
  if (form === "invoice" || wrong) return (
    <FormModal title={wrong ? `Correct invoice ${wrong.number}` : "Invoice"} saveLabel={wrong ? "Save the correction" : "Record invoice"} initial={{ number: wrong?.number ?? "", link: wrong?.link ?? "", freight: wrong?.freight ?? 0, lines: v.lines.map(({ lineId, price }) => wrong?.lines.find((l) => l.lineId === lineId) ?? { lineId, quantity: 0, price }), reason: "" }} onClose={onClose}
      onSave={({ reason, ...r }) => changePurchasing((s, act) => (wrong ? correctInvoice(s, o.id, wrong.id, r, reason, act) : addInvoice(s, o.id, r, act)))}>
      {(r, set) => (
        <>
          <p className="quiet">Copy what the invoice says, also when it is wrong. Prices are in {o.currency}, {tax}, as in the order.</p>
          <div className="record-fields two stacked"><TextField label="Invoice number" value={r.number} onChange={(number) => set({ number })} /><FileField label="Link to the invoice" value={r.link} onChange={(link) => set({ link })} /></div>
          {r.lines.map((l, i) => <fieldset key={l.lineId} className="cost stacked"><legend>{v.lines[i].item}, {lineState(o, l.lineId).accepted} accepted</legend><div className="entry-row"><NumberField label="Invoiced" min={0} value={l.quantity || null} onChange={(n) => set({ lines: r.lines.with(i, { ...l, quantity: n ?? 0 }) })} /><NumberField label="Price" min={0} step="any" value={l.price} onChange={(n) => set({ lines: r.lines.with(i, { ...l, price: n ?? 0 }) })} /></div></fieldset>)}
          <NumberField label="Invoiced freight" min={0} step="any" value={r.freight || null} onChange={(n) => set({ freight: n ?? 0 })} />
          <p className="stacked">Total with tax: <b>{amount(amounts({ ...v, lines: r.lines, freight: r.freight }).total, o.currency)}</b></p>
          {wrong ? <Area label="What was wrong. The earlier entry stays in the list" value={r.reason} onChange={(reason) => set({ reason })} /> : null}
        </>
      )}
    </FormModal>
  );
  if (form === "cancel") return (
    <FormModal title={`Cancel ${o.code}`} saveLabel="Cancel order" initial={{ reason: "" }} onClose={onClose} onSave={(r) => changePurchasing((s, act) => cancelOrder(s, o.id, r.reason, act))}>
      {(r, set) => <><p>The quantity can be ordered again from another quote. The record stays.</p><Area label="Why it is cancelled" value={r.reason} onChange={(reason) => set({ reason })} /></>}
    </FormModal>
  );
  if (typeof form === "object" && "credit" in form) {
    const i = o.invoices.find((x) => x.id === form.credit)!;
    return (
      <FormModal title={`Credit note for ${i.number}`} saveLabel="Record credit note" initial={{ number: "", amount: (matchOf(o, i).held || null) as number | null }} onClose={onClose} onSave={(r) => changePurchasing((s, act) => addCredit(s, o.id, i.id, r.number, r.amount ?? 0, act))}>
        {(r, set) => <div className="record-fields two"><TextField label="Credit note number" value={r.number} onChange={(number) => set({ number })} /><NumberField label={`Amount with tax, ${o.currency}`} min={0} step="any" value={r.amount} onChange={(n) => set({ amount: n })} /></div>}
      </FormModal>
    );
  }
  const x = o.problems.find((y) => y.id === (form as { fix: string }).fix)!;
  return (
    <FormModal title="Solve the problem" saveLabel="Agree" initial={{ kind: x.proposal?.kind ?? ("replacement" as Fix), note: "" }} onClose={onClose} onSave={(r) => changePurchasing((s, act) => resolveProblem(s, o.id, x.id, r.kind, r.note, act))}>
      {(r, set) => <><SelectField label="What was agreed" value={r.kind} options={FIXES} onChange={(kind) => set({ kind: kind as Fix })} /><p className="quiet stacked">{r.kind === "credit" ? "These items are no longer expected. Money that was already invoiced stays held until the credit note is recorded." : "These items stay expected until they are delivered and accepted."}</p><Area label="Note. The supplier reads this" value={r.note} onChange={(note) => set({ note })} /></>}
    </FormModal>
  );
}
