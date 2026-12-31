"use client";

import { useState } from "react";
import { money as amount, MONEY } from "@/data/artists";
import { after } from "@/data/portal-actions";
import { fixLabel, FIXES, vendorById, vendorView, type Fix, type Purchase, type Purchasing, type QuoteInput } from "@/data/purchases";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { useDesk } from "../portal/desk";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { Changes, dateText, FileLink, Problem } from "./parts";
import { QuoteLines } from "./quotes";

type Seen = ReturnType<typeof vendorView>;

/** Draws only what `vendorView` returns. The external portal must do the same. */
export function SupplierPreview({ s, p, canEdit, money }: { s: Purchasing; p: Purchase; canEdit: boolean; money: boolean }) {
  const [chosen, setChosen] = useState(p.invites[0]?.vendorId ?? "");
  if (!p.invites.length) return <p className="panel">No supplier was asked for this purchase yet.</p>;
  if (!money) return <p className="panel">This view is hidden, because it shows prices and your role cannot see financial details.</p>;
  const name = vendorById(s, chosen).name;
  return (
    <section className="panel outside" aria-label="What they see">
      <p className="quiet">Preview for staff. Anything you answer here is recorded as sent by {name}.</p>
      <div className="view-options"><SelectField label="Supplier" value={chosen} options={p.invites.map((i) => ({ id: i.vendorId, label: vendorById(s, i.vendorId).name }))} onChange={setChosen} /></div>
      <SupplierSide key={chosen} seen={vendorView(s, p, chosen)} purchaseId={p.id} vendorId={chosen} canEdit={canEdit} />
    </section>
  );
}

export function SupplierSide({ seen, purchaseId, vendorId, canEdit }: { seen: Seen; purchaseId: string; vendorId: string; canEdit: boolean }) {
  const { send } = useDesk();
  const [problem, setProblem] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [text, setText] = useState("");
  const q = seen.quote;
  const initial: QuoteInput = q
    ? { currency: q.currency, freight: q.freight, taxIncluded: q.taxIncluded, taxRate: q.taxRate, leadDays: q.leadDays, validUntil: q.validUntil, terms: q.terms, note: "", link: "", lines: seen.lines.map((l) => q.lines.find((x) => x.lineId === l.id) ?? { lineId: l.id, quantity: 0, price: 0 }) }
    : { currency: "EUR", freight: 0, taxIncluded: false, taxRate: 0, leadDays: null, validUntil: null, terms: "", note: "", link: "", lines: seen.lines.map((l) => ({ lineId: l.id, quantity: l.quantity, price: 0 })) };
  return (
    <>
      <h2>{seen.title}</h2>
      <p>{seen.code} · Your FoN contact: {seen.buyer}</p>
      <p className="stacked"><b>{seen.outcome}</b></p>
      <fieldset className="plain" disabled={!canEdit}>
        <h3>What FoN needs</h3>
        <dl className="terms">
          {seen.lines.map((l) => <div key={l.id}><dt>{l.item}</dt><dd>{l.quantity} {l.unit}{l.spec ? <small>{l.spec}</small> : null}{l.criteria ? <small>Accepted when: {l.criteria}</small> : null}</dd></div>)}
          <div><dt>Delivery</dt><dd>{seen.site || "Place to confirm"}, {dateText(seen.needBy)}</dd></div>
          <div><dt>Quote due</dt><dd>{dateText(seen.deadline)}</dd></div>
          {seen.link ? <div><dt>File</dt><dd><FileLink link={seen.link} /></dd></div> : null}
        </dl>
        <h3>Your quote</h3>
        {q ? <article className="revision"><p><b>Version {q.n}</b> <When at={q.at} /></p>{q.spec < seen.spec ? <p className="returned">The request changed after this quote. Please send a new version.</p> : null}<Changes title={`Different from version ${q.n - 1}`} list={seen.changed} /><QuoteLines p={seen} q={q} /></article> : <p className="quiet">Nothing sent yet.</p>}
        {seen.wanted ? <p className="returned"><b>FoN asks for a changed quote until {dateText(seen.wanted.until)}:</b> {seen.wanted.text}</p> : null}
        {seen.mayQuote ? <button type="button" className="button button-small button-primary" onClick={() => setQuoting(true)}>{q ? "Send a corrected quote" : "Send a quote"}</button> : null}
        {seen.orders.map((o) => <OrderSide key={`${o.id} ${o.n}`} o={o} vendorId={vendorId} />)}
        <h3>Questions</h3>
        <ul className="comments">{seen.messages.map((m) => <li key={m.id}><b>{m.us ? "You" : "FoN"}</b> <When at={m.at} /><p>{m.text}</p></li>)}</ul>
        <div className="send-form"><textarea rows={2} aria-label="Question to FoN" value={text} onChange={(e) => setText(e.target.value)} /><button type="button" className="button button-small" disabled={!text.trim()} onClick={() => after(send("ask", vendorId, { purchaseId, text }), (no) => { setProblem(no); if (!no) setText(""); })}>Ask FoN</button><Problem text={problem} /></div>
      </fieldset>
      {quoting ? (
        <FormModal title={`Quote for ${seen.title}`} saveLabel={`Send version ${seen.versions + 1}`} initial={initial} onClose={() => setQuoting(false)} onSave={(quote) => send("quote", vendorId, { purchaseId, seen: seen.versions, quote })}>
          {(r, set) => (
            <>
              {r.lines.map((l, i) => <fieldset key={l.lineId} className="cost"><legend>{seen.lines[i].item}, {seen.lines[i].quantity} {seen.lines[i].unit}</legend><div className="entry-row"><NumberField label="You can deliver" min={0} value={l.quantity || null} onChange={(n) => set({ lines: r.lines.with(i, { ...l, quantity: n ?? 0 }) })} /><NumberField label="Price for one" min={0} step="any" value={l.price || null} onChange={(n) => set({ lines: r.lines.with(i, { ...l, price: n ?? 0 }) })} /></div></fieldset>)}
              <div className="record-fields two">
                <SelectField label="Currency" value={r.currency} options={MONEY} onChange={(currency) => set({ currency })} />
                <SelectField label="Freight" value={r.freight === "included" ? "yes" : "no"} options={[{ id: "yes", label: "Included in the prices" }, { id: "no", label: "Separate price" }]} onChange={(x) => set({ freight: x === "yes" ? "included" : 0 })} />
                {r.freight === "included" ? null : <NumberField label="Freight price" min={0} step="any" value={r.freight} onChange={(n) => set({ freight: n ?? 0 })} />}
                <SelectField label="Prices are" value={r.taxIncluded ? "with" : "without"} options={[{ id: "without", label: "Without tax" }, { id: "with", label: "With tax" }]} onChange={(x) => set({ taxIncluded: x === "with" })} />
                <NumberField label="Tax rate, %" min={0} max={100} step="any" value={r.taxRate} onChange={(n) => set({ taxRate: n ?? 0 })} />
                <NumberField label="Days until delivery" min={0} value={r.leadDays} onChange={(leadDays) => set({ leadDays })} />
                <DateField label="Quote valid until" value={r.validUntil} onSave={(validUntil) => set({ validUntil })} />
                <TextField label="Payment terms" value={r.terms} onChange={(terms) => set({ terms })} />
                <FileField label="Link to the signed quote" value={r.link} onChange={(link) => set({ link })} />
              </div>
              <Area label="Substitutions or anything not included" value={r.note} onChange={(note) => set({ note })} />
            </>
          )}
        </FormModal>
      ) : null}
    </>
  );
}

function OrderSide({ o, vendorId }: { o: Seen["orders"][number]; vendorId: string }) {
  const { send } = useDesk();
  const [form, setForm] = useState<"exception" | { fix: string } | null>(null);
  const [problem, setProblem] = useState("");
  const cash = (n: number) => amount(n, o.currency);
  return (
    <article className="revision">
      <p><b>Order {o.code}, version {o.n}</b> <span className="badge">{o.cancelled ? "Cancelled" : o.answer ? (o.answer.kind === "accepted" ? "You confirmed" : "You asked for a change") : "Waiting for you"}</span></p>
      {o.changes.length ? <ul className="warnings">{o.changes.map((c) => <li key={c}>{c}</li>)}</ul> : null}
      <dl className="terms">{o.lines.map((l) => <div key={l.lineId}><dt>{l.item}</dt><dd>{l.quantity} × {cash(l.price)}</dd></div>)}<div><dt>Freight</dt><dd>{cash(o.freight)}</dd></div><div><dt>Total with tax</dt><dd>{cash(o.total)}</dd></div><div><dt>Delivery</dt><dd>{o.site || "Place to confirm"}, {dateText(o.delivery)}</dd></div></dl>
      {!o.answer && !o.cancelled ? <div className="inline-actions wrap"><button type="button" className="button button-small button-primary" onClick={() => after(send("order", vendorId, { orderId: o.id, n: o.n, kind: "accepted", note: "" }), setProblem)}>Confirm the order</button><button type="button" className="button button-small" onClick={() => setForm("exception")}>Something is wrong</button></div> : null}
      <Problem text={problem} />
      {o.problems.length ? <ul className="rows">{o.problems.map((x) => <li key={x.id}><div><b>{x.quantity} × {x.item}, {x.kind}</b><small>{x.text}</small>{x.resolution ? <small>Agreed: {fixLabel(x.resolution.kind).toLowerCase()}. {x.resolution.note}</small> : x.proposal ? <small>You proposed: {fixLabel(x.proposal.kind).toLowerCase()}. {x.proposal.note}</small> : null}</div>{x.resolution ? null : <button type="button" className="button button-small" onClick={() => setForm({ fix: x.id })}>{x.proposal ? "Change the proposal" : "Propose a solution"}</button>}</li>)}</ul> : null}
      {o.receipts.length ? <><h4>What FoN received</h4><ul className="rows">{o.receipts.map((r) => <li key={r.id}><div><b>{r.note}, {dateText(r.day)}</b>{r.lines.map((l) => <small key={l.lineId}>{l.item}: {[l.accepted ? `${l.accepted} accepted` : "", l.damaged ? `${l.damaged} damaged` : "", l.rejected ? `${l.rejected} rejected` : ""].filter(Boolean).join(", ")}</small>)}{r.remark ? <small>{r.remark}</small> : null}</div></li>)}</ul></> : null}
      {o.invoices.length ? <ul className="rows">{o.invoices.map((i) => <li key={i.id}><div><b>Invoice {i.number}, {cash(i.total)}</b><small>Accepted for payment: {cash(i.payable)}{i.credited ? ` · Credited: ${cash(i.credited)}` : ""}{i.held ? ` · In question: ${cash(i.held)}` : ""}</small>{i.why.map((w) => <small key={w}>{w}</small>)}</div></li>)}</ul> : null}
      {form === "exception" ? (
        <FormModal title="What is wrong with the order" saveLabel="Send" initial={{ note: "" }} onClose={() => setForm(null)} onSave={(r) => send("order", vendorId, { orderId: o.id, n: o.n, kind: "exception", note: r.note })}>{(r, set) => <Area label="Describe it" value={r.note} onChange={(note) => set({ note })} />}</FormModal>
      ) : form ? (
        <FormModal title="Propose a solution" saveLabel="Send" initial={{ kind: "replacement" as Fix, note: "" }} onClose={() => setForm(null)} onSave={(r) => send("fix", vendorId, { orderId: o.id, problemId: form.fix, kind: r.kind, note: r.note })}>{(r, set) => <><SelectField label="Solution" value={r.kind} options={FIXES} onChange={(kind) => set({ kind: kind as Fix })} /><Area label="Details, for example the new day" value={r.note} onChange={(note) => set({ note })} /></>}</FormModal>
      ) : null}
    </article>
  );
}
