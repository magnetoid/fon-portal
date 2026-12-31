"use client";

import { useState } from "react";
import { partsFromTerms, saveExpense, type ExpenseInput, type ExpensePart } from "@/data/finance";
import { changeFinance } from "@/data/finance-store";
import { CURRENCIES, STREAMS, type StreamId } from "@/data/plan";
import { ownerOr } from "@/data/me";
import { Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";

/** Days are kept with a sign. The form shows a number and "before" or "after", which is easier to type. */
type Row = { label: string; amount: number | null; when: "date" | "before" | "after"; days: number | null; date: string | null };
const toRow = (p: ExpensePart): Row => ({ label: p.label, amount: p.amount || null, when: p.day === null ? "date" : p.day > 0 ? "after" : "before", days: p.day === null ? null : Math.abs(p.day), date: p.date });
const fromRow = (r: Row): ExpensePart => ({ label: r.label.trim() || "Payment", amount: r.amount ?? 0, day: r.when === "date" ? null : (r.when === "before" ? -1 : 1) * (r.days ?? 0) || 0, date: r.when === "date" ? r.date : null });
const WHEN = [{ id: "date", label: "On a day" }, { id: "before", label: "Days before the event" }, { id: "after", label: "Days after the event" }];

export function ExpenseForm({ title, id = null, initial, categories, onClose }: { title: string; id?: string | null; initial: ExpenseInput; categories: string[]; onClose: () => void }) {
  const [note, setNote] = useState("");
  return (
    <FormModal title={title} initial={{ ...initial, amount: (initial.amount || null) as number | null, rows: initial.parts.map(toRow) }} onClose={onClose}
      onSave={({ rows, ...r }) => changeFinance((s, act) => saveExpense(s, id, { ...r, amount: r.amount ?? 0, parts: rows.map((x) => fromRow(rows.length === 1 ? { ...x, amount: r.amount } : x)) }, act))}>
      {(r, set) => {
        const row = (i: number, change: Partial<Row>) => set({ rows: r.rows.map((x, n) => (n === i ? { ...x, ...change } : x)) });
        return (
          <>
            <p>Add only what has no order, booking or contract in the portal. Those are already here.</p>
            <div className="record-fields two">
              {id ? null : <SelectField label="Direction" value={r.dir} options={[{ id: "out", label: "We pay" }, { id: "in", label: "We receive" }]} onChange={(dir) => set({ dir: dir as "out" | "in" })} />}
              <TextField label={r.dir === "out" ? "Supplier" : "Who pays"} value={r.party} onChange={(party) => set({ party })} />
              <TextField label="What it is for" value={r.title} onChange={(t) => set({ title: t })} />
              <SelectField label="Category" value={r.category} options={categories.map((c) => ({ id: c, label: c }))} onChange={(category) => set({ category })} />
              {r.dir === "in" ? <SelectField label="Income of the plan" empty="None of these" value={r.stream ?? ""} options={STREAMS} onChange={(s) => set({ stream: (s || null) as StreamId | null })} /> : null}
              <NumberField label="Amount" min={0} step="0.01" value={r.amount} onChange={(amount) => set({ amount })} />
              <SelectField label="Currency" value={r.currency} options={CURRENCIES.map((c) => ({ id: c, label: c }))} onChange={(currency) => set({ currency })} />
              <SelectField label="Owner" value={r.ownerId ?? ownerOr("finance-lead")} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
            </div>
            <div className="entry-row">
              <TextField label="Payment terms in the words of the contract" placeholder="50% now, 50% 7 days after" value={r.terms} onChange={(terms) => set({ terms })} />
              <button type="button" className="button button-small" onClick={() => { const parts = r.amount ? partsFromTerms(r.terms, r.amount) : null; setNote(!r.amount ? "Enter the amount first." : parts ? "" : "The portal could not read these terms. Enter the payments yourself."); if (parts) set({ rows: parts.map(toRow) }); }}>Split into payments</button>
            </div>
            <Problem text={note} />
            {r.rows.map((x, i) => (
              <div key={i} className="entry-row" role="group" aria-label={`Payment ${i + 1}`}>
                {r.rows.length > 1 ? <><TextField label="Payment" value={x.label} onChange={(label) => row(i, { label })} /><NumberField label="Amount of this payment" min={0} step="0.01" value={x.amount} onChange={(amount) => row(i, { amount })} /></> : null}
                <SelectField label="Due" value={x.when} options={WHEN} onChange={(when) => row(i, { when: when as Row["when"] })} />
                {x.when === "date" ? <DateField label="Day" value={x.date} onSave={(date) => row(i, { date })} /> : <NumberField label="Days" min={0} value={x.days} onChange={(days) => row(i, { days })} />}
                {r.rows.length > 1 ? <button type="button" className="text-button" onClick={() => set({ rows: r.rows.filter((_, n) => n !== i) })}>Remove</button> : null}
              </div>
            ))}
            <p><button type="button" className="text-button" onClick={() => set({ rows: [...r.rows, { label: `Payment ${r.rows.length + 1}`, amount: null, when: "date", days: null, date: null }] })}>Add another payment</button></p>
            <label className="check"><input type="checkbox" checked={r.invoiced} onChange={(e) => set({ invoiced: e.target.checked })} /><span>The invoice is here</span></label>
            <div className="record-fields two">
              <TextField label="Invoice number" value={r.ref} onChange={(ref) => set({ ref })} />
              <FileField label="Link to the invoice or receipt" value={r.link} onChange={(link) => set({ link })} />
            </div>
          </>
        );
      }}
    </FormModal>
  );
}
