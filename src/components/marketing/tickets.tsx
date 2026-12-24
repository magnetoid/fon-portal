"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/data/artists";
import { ordersOf } from "@/data/credit";
import { downloadCsv, toCsv } from "@/data/csv";
import { useFinance } from "@/data/finance-store";
import { importTiers, saveTier, TIER_COLUMNS, tiersOf } from "@/data/marketing";
import { changeMarketing } from "@/data/marketing-store";
import { When } from "../cases/parts";
import { Counts, MoneyTable } from "../finance/parts";
import { dateText } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, TextField } from "../work/fields";
import { MarketingPage, RowsField, useMarketingData } from "./parts";

export function TicketsScreen() {
  const d = useMarketingData("Ticket sales");
  const { sales } = useFinance();
  const [editing, setEditing] = useState<{ id: string; scope: string; name: string; type: string; allocation: number | null; from: string | null; to: string | null } | null>(null);
  const [importing, setImporting] = useState(false);
  const rows = tiersOf(d.s, d.scope);
  const last = d.s.snapshots.findLast((x) => x.scope === d.scope);
  const orders = ordersOf(sales, d.scope);
  const sold = orders.reduce((n, o) => n + o.tickets, 0);
  // The shop counts refunded tickets apart, so what is left has to match the orders.
  const shop = last ? last.counts.reduce((n, c) => n + c.paid, 0) : null;
  const gap = shop === null ? 0 : shop - sold;
  const value = [...new Set(orders.map((o) => o.currency))].map((c) => money(Math.round(orders.filter((o) => o.currency === c).reduce((n, o) => n + o.value * 100, 0)) / 100, c));
  return (
    <MarketingPage d={d} title="Ticket sales" note="What may be sold, what the ticket shop says is sold, and what Finance has. The three are compared, never mixed." action={d.canEdit ? <div className="inline-actions wrap">{rows.length ? <button type="button" className="button button-primary" onClick={() => setImporting(true)}>Add a count from the shop</button> : null}<button type="button" className="button" onClick={() => setEditing({ id: "", scope: d.scope, name: "", type: "", allocation: null, from: null, to: null })}>Add a ticket type</button></div> : undefined}>
      <section className="panel" aria-label="Compare">
        <h2>Shop and Finance</h2>
        <Counts items={[["Paid tickets, ticket shop", shop ?? "No data"], ["Paid tickets, orders in Finance", sold], ...(d.seesMoney ? [["Sales without tax", value.join(", ") || "None"] as [string, string]] : [])]} />
        {shop === null ? <p>No count from the ticket shop yet.</p> : gap ? <p className="returned">The shop has {Math.abs(gap)} {gap > 0 ? "more" : "fewer"} than the orders in <Link href={`/sales?episode=${d.scope}`}>Finance</Link>. Add the newest sales list, or ask the shop.</p> : <p>Both agree.</p>}
        {last ? <p className="quiet">Last good count: {last.source}, <When at={last.at} />. A count that cannot be read never replaces it.</p> : null}
      </section>
      <section className="panel stacked" aria-label="Ticket types">
        <h2>Ticket types</h2>
        {rows.length ? <MoneyTable label="Counts by type" head={["Type", "May be sold", "Paid", "Since the last count", "Free tickets", "Held", "Cancelled", "Refunded", "Left"]}>{rows.map(({ tier: t, count: c, free, change }) => <tr key={t.id}><th scope="row">{d.canEdit ? <button type="button" className="text-button" onClick={() => setEditing(t)}>{t.name}</button> : t.name}<small>{t.type} · {t.from ? dateText(t.from) : "now"} to {t.to ? dateText(t.to) : "the event"}</small></th><td>{t.allocation}</td>{c ? <><td>{c.paid}</td><td>{change === null ? "–" : change > 0 ? `+${change}` : change}</td><td>{c.free}</td><td>{c.held}</td><td>{c.voided}</td><td>{c.refunded}</td><td className={free! < 0 ? "loss" : undefined}>{free! < 0 ? `${-free!} too many` : free}</td></> : <td colSpan={7}><span className="quiet">No data</span></td>}</tr>)}</MoneyTable> : <p className="empty">No ticket types yet.</p>}
      </section>
      {editing ? <FormModal title={editing.id ? `Edit ${editing.name}` : "Add a ticket type"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeMarketing((s) => saveTier(s, r))}>{(r, set) => <div className="record-fields two"><TextField label="Name" value={r.name} onChange={(name) => set({ name })} /><TextField label="Name in the ticket shop" value={r.type} onChange={(type) => set({ type })} /><NumberField label="How many may be sold" min={0} value={r.allocation} onChange={(allocation) => set({ allocation })} /><DateField label="Sale starts" value={r.from} onSave={(from) => set({ from })} /><DateField label="Sale ends" value={r.to} onSave={(to) => set({ to })} /></div>}</FormModal> : null}
      {importing ? <FormModal title="Add a count from the shop" saveLabel="Add" initial={{ source: last?.source ?? "", text: "" }} onClose={() => setImporting(false)} onSave={(r) => changeMarketing((s, act) => importTiers(s, d.scope, r.source, r.text, act))}>{(r, set) => <><p>One row for each ticket type, with everything counted until now. Paid means paid and not refunded. <button type="button" className="text-button" onClick={() => downloadCsv("ticket count example", toCsv([TIER_COLUMNS, ...rows.map(({ tier }) => [tier.type, 0, 0, 0, 0, 0])]))}>Download an example</button></p><TextField label="Ticket shop" value={r.source} onChange={(source) => set({ source })} /><RowsField value={r.text} onChange={(text) => set({ text })} /></>}</FormModal> : null}
    </MarketingPage>
  );
}
