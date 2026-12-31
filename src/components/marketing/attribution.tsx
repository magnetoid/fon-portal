"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/data/artists";
import { creditTable, credits, MODELS, modelOf, ordersOf } from "@/data/credit";
import { downloadCsv, toCsv } from "@/data/csv";
import { useFinance } from "@/data/finance-store";
import { fixTouch, importTouches, placementOf, setModel, TOUCH_COLUMNS, type ModelId, type Touch } from "@/data/marketing";
import { compareModels } from "@/data/marketing-more";
import { changeMarketing } from "@/data/marketing-store";
import { personName } from "@/data/work";
import { When } from "../cases/parts";
import { Amount, MoneyTable } from "../finance/parts";
import { dateText } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, SelectField, TextField } from "../work/fields";
import { MarketingPage, NoMoney, RowsField, useMarketingData } from "./parts";

export function AttributionScreen() {
  const d = useMarketingData("Attribution");
  const { sales } = useFinance();
  const rule = modelOf(d.s, d.scope);
  const [look, setLook] = useState<ModelId | "">("");
  const [doing, setDoing] = useState("");
  const [fixing, setFixing] = useState<Touch | null>(null);
  const id = look || rule.id;
  const list = credits(d.s, sales, d.scope, { id, days: rule.days });
  const rows = creditTable(list);
  const name = (p: string) => (p ? placementOf(d.s, p)?.title ?? p : "Nobody knows");
  const orders = ordersOf(sales, d.scope);
  const totals = [...new Set(orders.map((o) => o.currency))].map((c) => ({ c, value: Math.round(orders.filter((o) => o.currency === c).reduce((n, o) => n + o.value * 100, 0)) / 100 }));
  const compared = compareModels(d.s, sales, d.scope, rule.days);
  const known = list.filter((c) => c.shares.length).length;
  const versions = d.s.models.filter((m) => m.scope === d.scope);
  const issued = d.s.placements.filter((p) => p.scope === d.scope && p.tags);
  return (
    <MarketingPage d={d} title="Attribution" note="Which posts, ads and links came before a ticket order. It explains sales and never changes them." action={d.canEdit && d.seesMoney ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setDoing("touches")}>Add known steps</button><button type="button" className="button" onClick={() => setDoing("rule")}>Change the rule</button></div> : undefined}>
      {!d.seesMoney ? <NoMoney /> : (
        <>
          <section className="panel" aria-label="Sales by source">
            <header><div><h2>Sales by source</h2><p>{MODELS.find((m) => m.id === id)!.note}. Steps up to {rule.days} days before the order count.</p></div><div className="inline-actions wrap">{MODELS.map((m) => <button key={m.id} type="button" className="toggle" aria-pressed={m.id === id} onClick={() => setLook(m.id)}>{m.label}</button>)}</div></header>
            {rows.length ? <MoneyTable label="Sources" head={["Source", "Orders", "Sales without tax"]}>{rows.map((r) => <tr key={r.placementId + r.currency}><th scope="row">{name(r.placementId)}<small>{r.placementId || "No known step before the order"}</small></th><td>{r.orders}</td><td><Amount n={r.value} currency={r.currency} /></td></tr>)}</MoneyTable> : <p className="empty">No ticket orders yet.</p>}
            <p><b>All ticket sales: {totals.map((t) => money(t.value, t.c)).join(", ") || "none"}</b>, the same as in Finance under every rule. We know a source for {known} of {orders.length} orders. {id !== rule.id ? `Our reports use “${MODELS.find((m) => m.id === rule.id)!.label}”.` : ""}</p>
          </section>
          {compared.rows.length ? (
            <section className="panel stacked" aria-label="The rules side by side">
              <h2>The rules side by side</h2><p>The same orders, shared in three ways. The bigger the difference between the columns, the more the result of a source depends on the rule.</p>
              <MoneyTable label="Rules compared" head={["Source", ...MODELS.map((m) => `${m.label}${m.id === rule.id ? ", in our reports" : ""}`)]}>
                {compared.rows.map((r) => <tr key={r.placementId + r.currency}><th scope="row">{name(r.placementId)}</th>{MODELS.map((m) => <td key={m.id}><Amount n={r.values[m.id]} currency={r.currency} /></td>)}</tr>)}
                {compared.totals.map((t) => <tr key={t.currency}><th scope="row">All ticket sales, {t.currency}</th>{MODELS.map((m) => <td key={m.id}><b><Amount n={t.values[m.id]} currency={t.currency} /></b></td>)}</tr>)}
              </MoneyTable>
            </section>
          ) : null}
          <section className="panel stacked" aria-label="Orders">
            <h2>Orders</h2>
            {list.length ? <ul className="rows">{list.toReversed().map((c) => <li key={c.order.provider + c.order.ref}><div><b>{c.order.ref}, {money(c.order.value, c.order.currency)}</b><small>{c.order.provider} · {dateText(c.order.date)} · {c.order.tickets} tickets{c.order.refunded ? ` · ${money(c.order.refunded, c.order.currency)} refunded` : ""}</small>
              {c.touches.length ? c.touches.map((t) => <small key={t.id}>{dateText(t.at.slice(0, 10))}: {name(t.placementId)}{t.via === "code" ? " (code)" : ""}{c.shares.find((x) => x.placementId === t.placementId) ? "" : " · not counted"} {d.canEdit ? <button type="button" className="text-button" onClick={() => setFixing(t)}>Correct<span className="sr-only"> {name(t.placementId)} of {c.order.ref}</span></button> : null}{t.fixes.map((x) => ` · was ${name(x.from)}: ${x.reason}, ${personName(x.by)}`)}</small>) : <small>No known step</small>}</div></li>)}</ul> : <p className="quiet">Add ticket sales in <Link href="/sales">Finance</Link>.</p>}
          </section>
          {versions.length ? <section className="panel stacked" aria-label="Rules used"><h2>Rules used</h2><ul className="rows">{versions.toReversed().map((m) => <li key={m.n}><div><b>Version {m.n}: {MODELS.find((x) => x.id === m.id)!.label}, {m.days} days</b><small>{personName(m.by)}, <When at={m.at} /></small></div></li>)}</ul></section> : null}
        </>
      )}
      {doing === "rule" ? <FormModal title="Change the rule" initial={{ id: rule.id, days: rule.days as number | null }} onClose={() => setDoing("")} onSave={(r) => { const no = changeMarketing((s, act) => setModel(s, d.scope, r.id, r.days, act)); if (!no) setLook(""); return no; }}>{(r, set) => <><p>The old rule stays in the list, so an earlier report can be made again.</p><div className="record-fields two"><SelectField label="Who gets the credit" value={r.id} options={MODELS} onChange={(v) => set({ id: v as ModelId })} /><NumberField label="Days before the order" min={1} max={90} value={r.days} onChange={(days) => set({ days })} /></div></>}</FormModal> : null}
      {doing === "touches" ? <FormModal title="Add known steps" saveLabel="Add" initial={{ source: "", text: "" }} onClose={() => setDoing("")} onSave={(r) => changeMarketing((s, act) => importTouches(s, d.scope, r.source, r.text, orders.map((o) => o.ref), act))}>{(r, set) => <><p>One row for each step before an order, as the ticket shop reports it. For a link, write the number of the placement. For a code, write the code. <button type="button" className="text-button" onClick={() => downloadCsv("known steps example", toCsv([TOUCH_COLUMNS, ["T-1001", "p2", "2026-12-17", "link"], ["T-1002", "CASA10", "2026-12-19", "code"]]))}>Download an example</button></p><TextField label="Where the list comes from" value={r.source} onChange={(source) => set({ source })} /><RowsField value={r.text} onChange={(text) => set({ text })} /></>}</FormModal> : null}
      {fixing ? <FormModal title={`Correct a step of ${fixing.order}`} initial={{ to: fixing.placementId, reason: "" }} onClose={() => setFixing(null)} onSave={(r) => changeMarketing((s, act) => fixTouch(s, fixing.id, r.to, r.reason, act))}>{(r, set) => <><p>The sale stays the same. Only its source changes, and the old one stays visible.</p><SelectField label="Right source" value={r.to} options={issued.map((p) => ({ id: p.id, label: `${p.title}, ${p.id}` }))} onChange={(to) => set({ to })} /><TextField label="Why" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </MarketingPage>
  );
}
