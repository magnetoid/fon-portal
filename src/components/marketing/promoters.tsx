"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/data/artists";
import { approveCommission, bySource, CLAIM_DAYS, commissions } from "@/data/credit";
import { downloadCsv, toCsv } from "@/data/csv";
import { useFinance } from "@/data/finance-store";
import { addDeal, dealOn, emptyPlacement, PROMOTER_KINDS, rule, savePromoter, type Placement, type PromoDeal, type Promoter, type RuleInput } from "@/data/marketing";
import { changeMarketing } from "@/data/marketing-store";

import { entryHref, paidOn } from "@/data/obligations";
import { MoneyTable } from "../finance/parts";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { MarketingPage, NoMoney, useMarketingData } from "./parts";
import { PlacementBadge, PlacementForm, PlacementRecord } from "./placement";

export function PromotersScreen() {
  const d = useMarketingData("Promoter & creator links");
  const f = useFinance();
  const [editing, setEditing] = useState<Pick<Promoter, "id" | "scope" | "name" | "kind" | "email"> | null>(null);
  const [dealing, setDealing] = useState<Promoter | null>(null);
  const [adding, setAdding] = useState<Placement | null>(null);
  const [open, setOpen] = useState("");
  const [ruling, setRuling] = useState("");
  const [problem, setProblem] = useState("");
  const list = d.s.promoters.filter((p) => p.scope === d.scope);
  const { list: due, disputed } = commissions(d.s, f.sales, d.scope);
  const chosen = d.s.placements.find((p) => p.id === open);
  const link = (kind: "partner" | "print", promoterId = "") => setAdding({ ...emptyPlacement(d.scope, d.episode!.timeZone, kind, d.s.campaigns.find((c) => c.scope === d.scope)?.id), promoterId });
  const prints = d.s.placements.filter((p) => p.scope === d.scope && p.kind === "print");
  const tierName = (id: string) => d.s.tiers.find((t) => t.id === id)?.name ?? "Unknown type";
  const claim = disputed.find((c) => c.order.ref === ruling);
  return (
    <MarketingPage d={d} title="Promoter & creator links" note={`One order pays one promoter: a valid code first, then the last promoter link within ${CLAIM_DAYS} days. Nobody is paid from here.`} action={d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setEditing({ id: "", scope: d.scope, name: "", kind: PROMOTER_KINDS[0], email: "" })}>Add a promoter</button><button type="button" className="button" onClick={() => link("print")}>New poster or QR link</button></div> : undefined}>
      <Problem text={problem} />
      {disputed.length && d.seesMoney ? <section className="panel" aria-label="To decide"><h2>To decide</h2><ul className="rows">{disputed.map((c) => <li key={c.order.ref}><div><b>Order {c.order.ref}</b><small>{c.promoterIds.map((id) => list.find((p) => p.id === id)?.name).join(" and ")} have an equal claim</small></div>{d.canApprove ? <button type="button" className="button button-small" onClick={() => setRuling(c.order.ref)}>Decide<span className="sr-only"> order {c.order.ref}</span></button> : null}</li>)}</ul></section> : null}
      {list.length ? null : <p className="empty">No promoters for this event yet.</p>}
      {list.map((p) => {
        const now = dealOn(p, d.today);
        const links = d.s.placements.filter((x) => x.promoterId === p.id);
        return (
          <section key={p.id} className="panel stacked" aria-label={p.name}>
            <header><div><h2>{p.name}</h2><p>{p.kind}{p.email ? ` · ${p.email}` : ""}</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setEditing(p)}>Edit<span className="sr-only"> {p.name}</span></button> : null}</header>
            {p.deals.length ? <ul className="rows">{p.deals.toReversed().map((x) => <li key={x.n}><div><b>{d.seesMoney ? `${x.rate}%${x.rules?.length ? " of all other" : " of"} ticket sales without tax` : "Commission agreement"}, terms {x.n}</b><small>{dateText(x.from)} to {x.to ? dateText(x.to) : "no end"} · <FileLink link={x.agreement}>Agreement, version {x.revision}</FileLink></small>{d.seesMoney ? <OtherRates deal={x} tierName={tierName} /> : null}</div>{x === now ? <span className="badge badge-done">Valid now</span> : null}</li>)}</ul> : <p className="returned">No agreement yet, so no link can be issued.</p>}
            <h3>Links</h3>
            {links.length ? <ul className="rows">{links.map((x) => <li key={x.id}><div><button type="button" className="text-button" onClick={() => setOpen(x.id)}><b>{x.title}</b></button><small>{x.channel}{x.code ? ` · code ${x.code}` : ""} · {x.id}</small></div><PlacementBadge p={x} /></li>)}</ul> : <p className="quiet">None yet.</p>}
            {d.seesMoney ? due.filter((c) => c.promoterId === p.id).map((c) => { const key = `commission:${p.id}:${c.currency}`; const paid = paidOn(f, key); return (
              <div key={c.currency}>
                <h3>Commission in {c.currency}</h3>
                <MoneyTable label={`Commission of ${p.name}`} head={["Order", "Because of", "Sales without tax", "Rate", "Commission", "Taken back"]}>{c.lines.map((l) => <tr key={l.order.ref + l.type}><th scope="row">{l.order.ref}<small>{l.type ? `${l.type} · ` : ""}{dateText(l.order.date)}</small></th><td>{l.why}</td><td>{money(l.sold, c.currency)}</td><td>{l.rate}%</td><td>{money(l.earned, c.currency)}</td><td>{l.back ? money(-l.back, c.currency) : "–"}</td></tr>)}</MoneyTable>
                {bySource(c.lines).length > 1 ? <ul className="rows" aria-label={`${p.name} by code`}>{bySource(c.lines).map((x) => <li key={x.code}><div><b>{x.code ? `Code ${x.code}` : "Links"}</b><small>{x.orders} {x.orders === 1 ? "order" : "orders"}, {money(x.sold, c.currency)} without tax</small></div><b>{money(x.due, c.currency)}</b></li>)}</ul> : null}
                {c.waiting.length ? <div className="returned stacked"><b>Not counted yet, because the rate depends on the ticket type</b><ul>{c.waiting.map((w) => <li key={w.order.ref + w.why}>Order {w.order.ref}: {w.why}.</li>)}</ul><p>Add the <Link href={`/sales?episode=${d.scope}`}>sales list</Link> again with the column “types”, or the missing type in <Link href={`/tickets?episode=${d.scope}`}>Ticket sales</Link>.</p></div> : null}
                <p><b>Total {money(c.due, c.currency)}</b> · approved {money(c.approved, c.currency)} · paid {money(paid, c.currency)}{paid > c.due ? <span className="loss"> · {money(paid - c.due, c.currency)} to recover</span> : null} · <Link href={entryHref(d.scope, key)}>In Finance</Link></p>
                <div className="inline-actions wrap">{d.canApprove && c.approved !== c.due ? <button type="button" className="button button-small" onClick={() => setProblem(changeMarketing((s, act) => approveCommission(s, f.sales, p, c.currency, c.due, act)))}>Approve {money(c.due, c.currency)}</button> : null}{d.can("share") ? <button type="button" className="text-button" onClick={() => downloadCsv(`${p.name} statement`, toCsv([["Order date", "Because of", "Ticket type", "Sales without tax", "Rate", "Commission", "Taken back", "Currency"], ...c.lines.map((l) => [l.order.date, l.code ? `Code ${l.code}` : "Link", l.type, l.sold, `${l.rate}%`, l.earned, l.back, c.currency])]))}>Download their statement</button> : null}</div>
              </div>
            ); }) : <NoMoney />}
            {d.canEdit ? <div className="inline-actions wrap stacked"><button type="button" className="button button-small" onClick={() => link("partner", p.id)}>New link<span className="sr-only"> for {p.name}</span></button><button type="button" className="button button-small" onClick={() => setDealing(p)}>{p.deals.length ? "New terms" : "Add the agreement"}<span className="sr-only"> for {p.name}</span></button></div> : null}
          </section>
        );
      })}
      {prints.length ? <section className="panel stacked" aria-label="Posters and QR codes"><h2>Posters and QR codes</h2><ul className="rows">{prints.map((x) => <li key={x.id}><div><button type="button" className="text-button" onClick={() => setOpen(x.id)}><b>{x.title}</b></button><small>{x.id}</small></div><PlacementBadge p={x} /></li>)}</ul></section> : null}
      {chosen ? <PlacementRecord d={d} p={chosen} onClose={() => setOpen("")} /> : null}
      {adding ? <PlacementForm d={d} initial={adding} onClose={() => setAdding(null)} /> : null}
      {editing ? <FormModal title={editing.id ? `Edit ${editing.name}` : "Add a promoter"} initial={{ id: editing.id, scope: editing.scope, name: editing.name, kind: editing.kind, email: editing.email }} onClose={() => setEditing(null)} onSave={(r) => changeMarketing((s) => savePromoter(s, r))}>{(r, set) => <div className="record-fields two"><TextField label="Name" value={r.name} onChange={(name) => set({ name })} /><SelectField label="Kind" value={r.kind} options={PROMOTER_KINDS.map((k) => ({ id: k, label: k }))} onChange={(kind) => set({ kind })} /><TextField label="Email" type="email" value={r.email} onChange={(email) => set({ email })} /></div>}</FormModal> : null}
      {dealing ? <FormModal title={`Terms for ${dealing.name}`} initial={{ agreement: "", revision: "", rate: dealing.deals.at(-1)?.rate ?? null, from: null as string | null, to: null as string | null, rules: (dealing.deals.at(-1)?.rules ?? []) as RuleInput[] }} onClose={() => setDealing(null)} onSave={(r) => changeMarketing((s, act) => addDeal(s, dealing.id, r, act))}>{(r, set) => <><p>Copy the terms from the signed agreement. Orders before the first day keep the earlier terms.</p><FileField label="Link to the signed agreement" value={r.agreement} onChange={(agreement) => set({ agreement })} /><div className="record-fields two"><TextField label="Version of the agreement" value={r.revision} onChange={(revision) => set({ revision })} /><NumberField label="Commission, %" min={0} max={50} step="0.1" value={r.rate} onChange={(rate) => set({ rate })} /><DateField label="First day" value={r.from} onSave={(from) => set({ from })} /><DateField label="Last day" value={r.to} onSave={(to) => set({ to })} /></div><RuleFields rules={r.rules} codes={d.s.placements.filter((x) => x.promoterId === dealing.id && x.code).map((x) => x.code)} tiers={d.s.tiers.filter((t) => t.scope === d.scope).map((t) => ({ id: t.id, label: t.name }))} onChange={(rules) => set({ rules })} /></>}</FormModal> : null}
      {claim ? <FormModal title={`Who gets the commission for ${claim.order.ref}?`} initial={{ id: "", reason: "" }} onClose={() => setRuling("")} onSave={(r) => changeMarketing((s, act) => rule(s, d.scope, claim.order.ref, r.id, r.reason, act))}>{(r, set) => <><SelectField label="Promoter" value={r.id} empty="Choose" options={claim.promoterIds.map((id) => ({ id, label: list.find((p) => p.id === id)!.name }))} onChange={(id) => set({ id })} /><TextField label="Why" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </MarketingPage>
  );
}

const OtherRates = ({ deal, tierName }: { deal: PromoDeal; tierName: (id: string) => string }) => (deal.rules?.length ? <small>{deal.rules.map((r) => `${r.rate}% ${[r.code ? `with code ${r.code}` : "", r.tierId ? `for ${tierName(r.tierId)}` : ""].filter(Boolean).join(" ")}`).join(" · ")}</small> : null);

/** Rates that differ from the usual one. A code can be typed before its link exists, because the agreement comes first. */
function RuleFields({ rules, codes, tiers, onChange }: { rules: RuleInput[]; codes: string[]; tiers: { id: string; label: string }[]; onChange: (rules: RuleInput[]) => void }) {
  return (
    <>
      <h3>Other rates</h3>
      <p className="quiet">For a code, a ticket type, or both. A code comes before a ticket type, and both together come first. 0% means no commission.</p>
      {rules.map((r, i) => {
        const change = (c: Partial<RuleInput>) => onChange(rules.map((x, n) => (n === i ? { ...x, ...c } : x)));
        return <div key={i} className="entry-row" role="group" aria-label={`Other rate ${i + 1}`}><TextField label="Code" list="own-codes" placeholder="Any" value={r.code} onChange={(code) => change({ code: code.toUpperCase() })} /><SelectField label="Ticket type" value={r.tierId} empty="Any" options={tiers} onChange={(tierId) => change({ tierId })} /><NumberField label="Rate, %" min={0} max={50} step="0.1" value={r.rate} onChange={(rate) => change({ rate })} /><button type="button" className="text-button" onClick={() => onChange(rules.filter((_, n) => n !== i))}>Remove<span className="sr-only"> other rate {i + 1}</span></button></div>;
      })}
      <p><button type="button" className="text-button" onClick={() => onChange([...rules, { code: "", tierId: "", rate: null }])}>Add another rate</button></p>
      <datalist id="own-codes">{codes.map((c) => <option key={c} value={c} />)}</datalist>
    </>
  );
}
