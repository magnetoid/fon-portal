"use client";

import { useState } from "react";
import { money } from "@/data/artists";
import { downloadCsv, toCsv } from "@/data/csv";
import { addPayout, assignBalance, earned, importSales, owedBy, providers, readSales, SALE_COLUMNS, TYPE_COLUMN, watchOf } from "@/data/finance";
import { changeFinance } from "@/data/finance-store";
import { CURRENCIES } from "@/data/plan";
import { personName } from "@/data/work";
import { ownerOr } from "@/data/me";
import { Area } from "../artists/parts";
import { dateText } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { Amount, FinancePage, MoneyTable, useFinanceData } from "./parts";

const SHOWN = 50;
const EXAMPLE = [[...SALE_COLUMNS, TYPE_COLUMN], ["sale", "A-1001", "", "tickets", "2027-03-01", 2, 60, 0, 11.22, 2, "EUR", "EARLY 25 + STD 35"], ["refund", "A-1001-R", "A-1001", "tickets", "2027-03-02", 1, 30, 0, 5.61, 0, "EUR", "STD 30"]];

export function SalesScreen() {
  const d = useFinanceData();
  const [doing, setDoing] = useState("");
  const [asking, setAsking] = useState<{ provider: string; currency: string } | null>(null);
  const close = () => setDoing("");
  const list = providers(d.f, d.scope);
  const sales = d.f.sales.filter((x) => x.scope === d.scope).toReversed();
  const payouts = d.f.payouts.filter((x) => x.scope === d.scope).toReversed();
  return (
    <FinancePage d={d} title="Sales" note="Tickets and bar as each provider reports them, next to what was paid out. Shop sales come from Merchandise."
      action={d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setDoing("sales")}>Add a sales list</button>{list.length ? <button type="button" className="button" onClick={() => setDoing("payout")}>Record a payout</button> : null}</div> : undefined}>
      <section className="panel" aria-label="Providers">
        <h2>By provider</h2>
        <p>A payout is not income. It only closes the money the provider still holds.</p>
        {list.length ? (
          <MoneyTable label="Sales by provider" head={["Provider", "Sold", "Discounts", "Refunds", "Tax", "Fees", "Income without tax", "To be paid out", "Paid out", "Still with them"]}>
            {list.map((p) => <tr key={p.provider + p.currency}><th scope="row">{p.provider}<small>{p.currency}</small></th>{[p.gross, p.discount, p.refunds, p.tax, p.fees, p.earned, p.owed, p.received, p.balance].map((n, i) => <td key={i}><Amount n={n} currency={p.currency} /></td>)}</tr>)}
          </MoneyTable>
        ) : <p className="empty">No sales yet.</p>}
        {list.some((p) => p.balance) ? <><h3>Payouts and sales that do not match</h3><ul className="rows">{list.filter((p) => p.balance).map((p) => {
          const w = watchOf(d.f, d.scope, p);
          return <li key={p.provider + p.currency}><div><b>{p.provider}: {money(Math.abs(p.balance), p.currency)} {p.balance > 0 ? "not paid out yet" : "paid out too much"}</b><small>{w ? `${personName(w.ownerId)} finds out why${w.note ? `: ${w.note}` : ""}` : "Nobody is looking into it"}</small></div>{d.canEdit ? <button type="button" className="button button-small" aria-label={`${w ? "Give to somebody else" : "Give to somebody"}, ${p.provider}`} onClick={() => setAsking(p)}>{w ? "Give to somebody else" : "Give to somebody"}</button> : null}</li>;
        })}</ul></> : null}
      </section>
      <div className="two-columns">
        <section className="panel" aria-label="Payouts">
          <h2>Payouts</h2>
          {payouts.length ? <ul className="rows">{payouts.map((p) => <li key={p.provider + p.ref}><div><b>{p.provider}, {money(p.amount, p.currency)}</b><small>{dateText(p.date)} · Bank reference {p.ref} · {personName(p.by)}</small></div></li>)}</ul> : <p className="quiet">None yet.</p>}
        </section>
        <section className="panel" aria-label="Last sales entries">
          <h2>Sales and refunds</h2>
          {sales.length ? <ul className="rows">{sales.slice(0, SHOWN).map((x) => <li key={x.provider + x.ref}><div><b>{x.kind === "refund" ? `Refund of ${x.of}` : `${x.quantity} × ${x.stream}`}, {money(earned(x), x.currency)} without tax</b><small>{x.provider} {x.ref} · {dateText(x.date)}{x.types ? ` · ${x.types.map((t) => t.type).join(", ")}` : ""} · {money(owedBy(x), x.currency)} to be paid out</small></div></li>)}</ul> : <p className="quiet">None yet.</p>}
          {sales.length > SHOWN ? <p className="quiet">The last {SHOWN} of {sales.length}.</p> : null}
        </section>
      </div>
      {asking ? (
        <FormModal title={`Difference at ${asking.provider}`} initial={{ ownerId: watchOf(d.f, d.scope, asking)?.ownerId ?? ownerOr("finance-lead"), note: "" }} onClose={() => setAsking(null)} onSave={(r) => changeFinance((s, act) => assignBalance(s, d.scope, asking.provider, asking.currency, r.ownerId, r.note, act))}>
          {(r, set) => <><p>It stays on their list until payouts and sales match.</p><SelectField label="Who finds out why" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /><Area label="What is known so far" value={r.note} onChange={(note) => set({ note })} /></>}
        </FormModal>
      ) : null}
      {doing === "sales" ? (
        <FormModal title="Add a sales list" saveLabel="Add" initial={{ provider: "", text: "" }} onClose={close} onSave={(r) => changeFinance((s, act) => importSales(s, d.scope, r.provider, r.text, act))}>
          {(r, set) => {
            const read = r.text.trim() && r.provider.trim() ? readSales(d.f, d.scope, r.provider, r.text) : null;
            return (
              <>
                <p>Paste the rows of a spreadsheet, or choose a CSV file. Gross includes tax. A row that is already here is skipped. The column “types” may stay out. It says which tickets were in an order, for commission by ticket type, and can be added later. <button type="button" className="text-button" onClick={() => downloadCsv("sales list example", toCsv(EXAMPLE))}>Download an example</button></p>
                <TextField label="Provider" list="providers" value={r.provider} onChange={(provider) => set({ provider })} />
                <datalist id="providers">{[...new Set(list.map((p) => p.provider))].map((p) => <option key={p} value={p} />)}</datalist>
                <label className="field stacked"><span>File</span><input type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) set({ text: await file.text() }); }} /></label>
                <Area label="Rows, with the names of the columns first" rows={7} value={r.text} onChange={(text) => set({ text })} />
                {read?.errors.length ? <ul className="warnings" role="status">{read.errors.slice(0, 6).map((x) => <li key={x}>{x}</li>)}{read.errors.length > 6 ? <li>And {read.errors.length - 6} more.</li> : null}</ul> : read ? <p role="status">{read.fresh.length} new, {read.known} already here{read.typed.length ? `, ${read.typed.length} get their ticket types` : ""}.</p> : null}
              </>
            );
          }}
        </FormModal>
      ) : null}
      {doing === "payout" ? (
        <FormModal title="Record a payout" saveLabel="Record" initial={{ provider: list[0].provider, currency: list[0].currency, ref: "", date: d.today || null, amount: null as number | null }} onClose={close} onSave={(r) => changeFinance((s, act) => addPayout(s, d.scope, r, d.today, act))}>
          {(r, set) => (
            <div className="record-fields two">
              <SelectField label="Provider" value={r.provider} options={[...new Set(list.map((p) => p.provider))].map((p) => ({ id: p, label: p }))} onChange={(provider) => set({ provider })} />
              <NumberField label="Amount in the account" min={0} step="0.01" value={r.amount} onChange={(amount) => set({ amount })} />
              <SelectField label="Currency" value={r.currency} options={CURRENCIES.map((c) => ({ id: c, label: c }))} onChange={(currency) => set({ currency })} />
              <DateField label="Day" value={r.date} onSave={(date) => set({ date })} />
              <TextField label="Bank reference" value={r.ref} onChange={(ref) => set({ ref })} />
            </div>
          )}
        </FormModal>
      ) : null}
    </FinancePage>
  );
}
