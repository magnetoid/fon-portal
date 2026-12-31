"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/data/artists";
import { addPaymentLink, approveExpense, cancelExpense, CATEGORIES, correctPayment, linkTo, recordPayment } from "@/data/finance";
import { changeFinance } from "@/data/finance-store";
import { cents, mayMove, openParts, sum, type Obligation } from "@/data/obligations";
import { planOf } from "@/data/setup";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { ExpenseForm } from "./expense-form";
import { Counts, LedgerBadge, type FinanceData } from "./parts";

type Doing = "" | "pay" | "place" | "edit" | "cancel" | { back: string; amount: number } | { proof: string };

/** One thing to pay or to receive, with its payments and its place in the budget. */
export function EntryView({ d, o }: { d: FinanceData; o: Obligation }) {
  const [doing, setDoing] = useState<Doing>("");
  const [problem, setProblem] = useState("");
  const close = () => setDoing("");
  const e = d.f.expenses.find((x) => `expense:${x.id}` === o.key);
  const link = d.f.links.find((l) => l.key === o.key);
  const paid = d.f.payments.filter((p) => p.key === o.key);
  const plan = planOf(d.episode!);
  const text = (n: number) => money(n, o.currency);
  const now = mayMove(o);
  const out = o.dir === "out";
  const loose = cents(o.amount - sum(o.lines.map((l) => l.amount)));
  const live = d.canEdit && !e?.cancelled;
  return (
    <section className="panel setup" aria-label={o.party}>
      <header><div><h2>{o.party}</h2><p>{o.title} · {o.category} · Owner: {personName(o.ownerId)}{o.href ? <> · <Link href={o.href}>Open the record</Link></> : null}</p></div><LedgerBadge o={o} /></header>
      <Counts items={[["Agreed", text(o.amount)], [out ? "Paid" : "Received", text(o.paid)], [o.open < 0 ? "To recover" : "Still open", text(Math.abs(o.open))], [out ? "May be paid now" : "May be received now", text(now)]]} />
      {o.note ? <p className="returned">{o.note}{o.held ? `: ${text(o.held)}` : ""}</p> : null}
      {e ? <p className="quiet">Added by {personName(e.by)}, <When at={e.at} />{e.approved ? <>. Approved by {personName(e.approved.by)}, <When at={e.approved.at} /></> : null}{e.ref ? `. Invoice ${e.ref}` : ""}{e.terms ? `. Terms: ${e.terms}` : ""} <FileLink link={e.link} /></p> : null}
      <div className="inline-actions wrap">
        {live && now ? <button type="button" className="button button-small button-primary" onClick={() => setDoing("pay")}>{out ? "Record a payment" : "Record money received"}</button> : null}
        {e && !e.approved && !e.cancelled && d.canApprove ? <button type="button" className="button button-small" onClick={() => setProblem(changeFinance((s, act) => approveExpense(s, e.id, e.amount, act)))}>Approve {text(e.amount)}</button> : null}
        {e && live ? <><button type="button" className="text-button" onClick={() => setDoing("edit")}>Edit</button><button type="button" className="text-button" onClick={() => setDoing("cancel")}>Cancel this entry</button></> : null}
      </div>
      <Problem text={problem} />

      <h3>Still to {out ? "pay" : "receive"}</h3>
      {o.open > 0 ? <ul className="rows">{openParts(o).map((p, i) => <li key={i}><div><b>{p.label}, {text(p.amount)}</b><small>{p.due ? dateText(p.due) : "No day yet"}</small></div></li>)}</ul> : <p className="quiet">{o.open < 0 ? `${text(-o.open)} more was ${out ? "paid" : "received"} than is agreed. Take it back under Payments.` : "Nothing."}</p>}

      <h3>Payments</h3>
      {paid.length ? (
        <ul className="rows">{paid.map((p) => {
          const left = cents(p.amount + sum(paid.filter((x) => x.corrects === p.id).map((x) => x.amount)));
          return (
            <li key={p.id}>
              <div><b>{text(p.amount)}</b><small>{dateText(p.date)} · {p.corrects ? `Taken back: ${p.ref}` : `Bank reference ${p.ref}`} · {personName(p.by)}</small>{p.failed ? <small className="field-error">Failed: {p.failed}. It still has to be {out ? "paid" : "received"}.</small> : null}{p.link ? <FileLink link={p.link}>Open the confirmation</FileLink> : null}</div>
              {d.canEdit && !p.link && !p.failed && !p.corrects ? <button type="button" className="text-button" onClick={() => setDoing({ proof: p.id })}>Add the confirmation</button> : null}
              {d.canEdit && !p.failed && !p.corrects && left > 0 ? <button type="button" className="text-button" onClick={() => setDoing({ back: p.id, amount: o.open < 0 ? Math.min(-o.open, left) : left })}>Take back</button> : null}
            </li>
          );
        })}</ul>
      ) : <p className="quiet">None yet.</p>}

      {out ? (
        <>
          <h3>In the budget</h3>
          {o.lines.length ? <ul className="rows">{o.lines.map((l) => <li key={l.lineId}><div><b>{plan.costs.find((c) => c.id === l.lineId)?.name ?? "A line that is gone from the plan"}</b></div>{text(l.amount)}</li>)}</ul> : null}
          {!link && o.lines.length ? <p className="quiet">Chosen by the buyer in the purchase.</p> : null}
          {loose ? <p className="quiet">{text(loose)} has no budget line.</p> : null}
        </>
      ) : null}
      {d.canEdit && o.amount ? <p><button type="button" className="text-button" onClick={() => setDoing("place")}>{out ? "Choose budget lines or a day" : "Choose a day"}</button></p> : null}

      {doing === "pay" ? (
        <FormModal title={out ? `Payment to ${o.party}` : `Money from ${o.party}`} saveLabel="Record" initial={{ amount: (now || null) as number | null, date: d.today || null, ref: "", link: "", failed: "", bad: false }} onClose={close}
          onSave={({ bad, ...r }) => (bad && !r.failed.trim() ? "Say why the transfer failed." : changeFinance((s, act) => recordPayment(s, o, { ...r, failed: bad ? r.failed : "" }, d.today, act)))}>
          {(r, set) => (
            <>
              <p>{out ? "Pay at the bank first. This only records it." : "Record what is already in the account."}</p>
              <div className="record-fields two">
                <NumberField label={`Amount in ${o.currency}`} min={0} step="0.01" value={r.amount} onChange={(amount) => set({ amount })} />
                <DateField label="Day" value={r.date} onSave={(date) => set({ date })} />
                <TextField label="Bank reference" value={r.ref} onChange={(ref) => set({ ref })} />
                <FileField label="Link to the bank's confirmation" value={r.link} onChange={(link) => set({ link })} />
              </div>
              <label className="check"><input type="checkbox" checked={r.bad} onChange={(x) => set({ bad: x.target.checked })} /><span>The transfer failed</span></label>
              {r.bad ? <Area label="Why it failed" value={r.failed} onChange={(failed) => set({ failed })} /> : null}
            </>
          )}
        </FormModal>
      ) : null}
      {typeof doing === "object" && "proof" in doing ? <FormModal title="Add the confirmation" initial={{ link: "" }} onClose={close} onSave={(r) => changeFinance((s, act) => addPaymentLink(s, doing.proof, r.link, act))}>{(r, set) => <><p>It cannot be changed later.</p><FileField label="Link to the bank's confirmation" value={r.link} onChange={(link) => set({ link })} /></>}</FormModal> : null}
      {typeof doing === "object" && "back" in doing ? (
        <FormModal title="Take money back" saveLabel="Record" initial={{ amount: doing.amount as number | null, date: d.today || null, reason: "" }} onClose={close} onSave={(r) => changeFinance((s, act) => correctPayment(s, doing.back, r.amount, r.date, r.reason, d.today, act))}>
          {(r, set) => (
            <>
              <p>For money that came back, or a payment entered by mistake. The first entry stays in the list.</p>
              <div className="record-fields two"><NumberField label={`Amount in ${o.currency}`} min={0} step="0.01" value={r.amount} onChange={(amount) => set({ amount })} /><DateField label="Day" value={r.date} onSave={(date) => set({ date })} /></div>
              <Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} />
            </>
          )}
        </FormModal>
      ) : null}
      {doing === "place" ? (
        <FormModal title={out ? "Budget lines and day" : "Expected day"} initial={{ amounts: Object.fromEntries((link?.lines ?? o.lines).map((l) => [l.lineId, l.amount])) as Record<string, number | null>, due: link?.due ?? null }} onClose={close}
          onSave={(r) => changeFinance((s, act) => linkTo(s, o, { lines: plan.costs.flatMap((c) => (r.amounts[c.id] ? [{ lineId: c.id, amount: r.amounts[c.id]! }] : [])), due: r.due }, plan, act))}>
          {(r, set) => (
            <>
              {!out ? null : plan.costs.length ? (
                <><p>Divide {text(o.amount)} over the lines of the plan. What you leave out stays without a line.</p><div className="record-fields two">{plan.costs.map((c) => <NumberField key={c.id} label={c.name || "Unnamed cost"} min={0} step="0.01" value={r.amounts[c.id] ?? null} onChange={(n) => set({ amounts: { ...r.amounts, [c.id]: n } })} />)}</div></>
              ) : <p>The plan of this episode has no costs yet. Add them in <Link href="/setup?view=budget">Setup</Link>.</p>}
              {link?.due || o.parts.some((p) => !p.due) ? <DateField label="Day for payments that have none" value={r.due} onSave={(due) => set({ due })} /> : null}
            </>
          )}
        </FormModal>
      ) : null}
      {doing === "edit" && e ? <ExpenseForm title={`Edit ${e.party}`} id={e.id} initial={{ ...e, ownerId: o.ownerId }} categories={CATEGORIES} onClose={close} /> : null}
      {doing === "cancel" && e ? <FormModal title={`Cancel ${e.party}`} saveLabel="Cancel the entry" initial={{ reason: "" }} onClose={close} onSave={(r) => changeFinance((s, act) => cancelExpense(s, e.id, r.reason, act))}>{(r, set) => <><p>The entry stays in the list with your reason. Money already paid shows as money to recover.</p><Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </section>
  );
}
