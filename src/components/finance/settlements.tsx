"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/data/artists";
import { agreementOf } from "@/data/commercial";
import { approveSettlement, calculate, saveSettlement, settlementMoved, type SaleStream, type Settlement, type SettlementInput } from "@/data/finance";
import { changeFinance } from "@/data/finance-store";
import { entryHref } from "@/data/obligations";
import { CURRENCIES } from "@/data/plan";
import { personName } from "@/data/work";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { PrintButton } from "../print-button";
import { FormModal } from "../settings/form-modal";
import { NumberField, SelectField, TextField } from "../work/fields";
import { FinancePage, LedgerBadge, MoneyTable, useFinanceData, type FinanceData } from "./parts";

const SOURCES: { id: SaleStream; label: string }[] = [{ id: "tickets", label: "Tickets" }, { id: "bar", label: "Bar" }, { id: "merchandise", label: "Merchandise" }];

export function SettlementsScreen() {
  const d = useFinanceData();
  const [editing, setEditing] = useState<{ id: string | null; initial: SettlementInput } | null>(null);
  const list = d.f.settlements.filter((x) => x.scope === d.scope);
  const partners = d.src.cases.filter((c) => c.typeId === "partner" && c.scope === d.scope);
  const withShare = partners.filter((c) => agreementOf(d.src.commercial, c.id)?.versions.at(-1)?.share != null);
  const agreedShare = (caseId: string) => agreementOf(d.src.commercial, caseId)?.versions.at(-1)?.share ?? 0;
  const pick = (caseId: string) => ({ caseId, party: partners.find((c) => c.id === caseId)?.party ?? "", share: agreedShare(caseId) });
  return (
    <FinancePage d={d} title="Partner settlements" note="What a partner earns from real sales, by the percentage in their agreement."
      action={d.canEdit && withShare.length ? <button type="button" className="button button-primary" onClick={() => setEditing({ id: null, initial: { ...pick(withShare[0].id), currency: "EUR", streams: ["tickets"], feesOff: true, deductions: [] } })}>Start a settlement</button> : undefined}>
      {list.length ? list.map((x) => <SettlementPanel key={x.id} d={d} x={x} onEdit={() => setEditing({ id: x.id, initial: { ...x, ...pick(x.caseId) } })} />) : <p className="empty">No settlements yet.{withShare.length ? "" : " A partner needs an agreement with a share of revenue first."}</p>}
      <p className="quiet">The percentage comes from <Link href="/partners">Partners &amp; Local Heroes</Link>.</p>
      {editing ? (
        <FormModal title={editing.id ? `Settlement for ${editing.initial.party}` : "Start a settlement"} initial={editing.initial} onClose={() => setEditing(null)}
          onSave={(r) => changeFinance((s, act) => saveSettlement(s, d.src.commercial, d.scope, editing.id, { caseId: r.caseId, party: r.party, currency: r.currency, share: r.share, streams: r.streams, feesOff: r.feesOff, deductions: r.deductions }, act))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                {editing.id ? null : <SelectField label="Partner" value={r.caseId} options={withShare.map((c) => ({ id: c.id, label: c.party }))} onChange={(id) => set(pick(id))} />}
                <SelectField label="Currency" value={r.currency} options={CURRENCIES.map((c) => ({ id: c, label: c }))} onChange={(currency) => set({ currency })} />
              </div>
              <p>Their share is <b>{r.share}%</b> in the agreement.</p>
              <fieldset className="checks"><legend>Counted from</legend>{SOURCES.map((o) => <label key={o.id} className="check"><input type="checkbox" checked={r.streams.includes(o.id)} onChange={(e) => set({ streams: SOURCES.map((y) => y.id).filter((y) => (y === o.id ? e.target.checked : r.streams.includes(y))) })} /><span>{o.label}</span></label>)}</fieldset>
              <label className="check"><input type="checkbox" checked={r.feesOff} onChange={(e) => set({ feesOff: e.target.checked })} /><span>Take the provider fees off first</span></label>
              <h3>Agreed deductions</h3>
              {r.deductions.map((x, i) => {
                const change = (c: Partial<typeof x>) => set({ deductions: r.deductions.map((y, n) => (n === i ? { ...y, ...c } : y)) });
                return <div key={i} className="entry-row"><TextField label="For what" value={x.label} onChange={(label) => change({ label })} /><NumberField label="Amount" min={0} step="0.01" value={x.amount || null} onChange={(n) => change({ amount: n ?? 0 })} /><button type="button" className="text-button" onClick={() => set({ deductions: r.deductions.filter((_, n) => n !== i) })}>Remove</button></div>;
              })}
              <p><button type="button" className="text-button" onClick={() => set({ deductions: [...r.deductions, { label: "", amount: 0 }] })}>Add a deduction</button></p>
            </>
          )}
        </FormModal>
      ) : null}
    </FinancePage>
  );
}

function SettlementPanel({ d, x, onEdit }: { d: FinanceData; x: Settlement; onEdit: () => void }) {
  const [problem, setProblem] = useState("");
  const now = calculate(d.f, x);
  const moved = settlementMoved(d.f, d.src.commercial, x);
  const last = x.versions.at(-1);
  const o = d.list.find((y) => y.key === `settlement:${x.id}`);
  const text = (n: number) => money(n, x.currency);
  const rows: [string, number][] = [["Sales without tax, after refunds", now.revenue], ...(x.feesOff ? [["Provider fees", -now.fees] as [string, number]] : []), ...x.deductions.map((y): [string, number] => [y.label, -y.amount]), ["Counted for the share", now.base]];
  return (
    <section className="panel setup" aria-label={x.party}>
      <header><div><h2>{x.party}</h2><p>{SOURCES.filter((y) => x.streams.includes(y.id)).map((y) => y.label).join(", ")} · agreement version {x.agreementN}</p></div>{o ? <LedgerBadge o={o} /> : <span className="badge badge-review">Not approved</span>}</header>
      <MoneyTable label={`Calculation for ${x.party}`} head={["From", "Amount"]}>
        {rows.map(([label, n], i) => <tr key={i}><th scope="row">{label}</th><td>{text(n)}</td></tr>)}
        <tr><th scope="row">{x.share}% share now</th><td><b>{text(now.due)}</b></td></tr>
      </MoneyTable>
      {moved ? <p className="returned">{moved}</p> : null}
      {o && o.open < 0 ? <p className="returned">{text(-o.open)} was paid too much and has to come back, or be taken off the next payment.</p> : null}
      <div className="inline-actions wrap">
        {d.canApprove && (!last || moved) ? <button type="button" className="button button-small button-primary" onClick={() => setProblem(changeFinance((s, act) => approveSettlement(s, d.src.commercial, x.id, now.due, act)))}>Approve {text(now.due)}</button> : null}
        {d.canEdit ? <button type="button" className="text-button" onClick={onEdit}>Edit</button> : null}
        {o ? <Link href={entryHref(d.scope, o.key)}>Payments</Link> : null}
        <PrintButton about={`${d.episode!.name}, settlement`} />
      </div>
      <Problem text={problem} />
      {x.versions.length ? <><h3>Approved</h3><ul className="rows">{x.versions.toReversed().map((v) => { const before = x.versions.find((y) => y.n === v.n - 1); const step = before ? Math.round((v.due - before.due) * 100) / 100 : 0; return <li key={v.n}><div><b>Version {v.n}: {text(v.due)}</b><small>{v.share}% of {text(v.base)}, {v.sales} sales entries · {personName(v.by)}, <When at={v.at} />{step ? ` · changed by ${step > 0 ? "+" : ""}${text(step)}` : ""}</small></div></li>; })}</ul></> : null}
    </section>
  );
}
