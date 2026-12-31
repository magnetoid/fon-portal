"use client";

import Link from "next/link";
import { useState } from "react";
import { MONEY, money as amount } from "@/data/artists";
import { useCases } from "@/data/cases-store";
import { changeProduction } from "@/data/production-store";
import { usePurchasing } from "@/data/purchases-store";
import { chargeOf, emptyDeal, emptyPlot, endDeal, holderOfPlot, holdPlot, quotaUsed, releasePlot, saveDeal, savePlot, signOff, traderGaps, type Plot, type SiteDeal } from "@/data/site";
import { formatDate, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { caseHref, When } from "../cases/parts";
import { supplierHref } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { Badge, ProductionPage, useProductionData } from "./parts";
import { SiteMapPanel } from "./site-map";

const FN = "Vendors & venue";
type Form = { plot: Plot } | { deal: SiteDeal } | { hold: SiteDeal } | { end: SiteDeal } | { sign: SiteDeal };
export const priceText = (d: SiteDeal) => [d.rent ? `${amount(d.rent, d.currency)} rent` : "", d.share ? `${d.minimum ? `the larger of ${amount(d.minimum, d.currency)} and ` : ""}${d.share}% of sales` : d.minimum ? `${amount(d.minimum, d.currency)} minimum` : ""].filter(Boolean).join(", plus ").replace(/^the/, "The") || "No price";

export function VenueScreen() {
  const { roleId } = useWorkspace();
  const d = useProductionData(FN);
  const { s, scope, canEdit, episode } = d;
  const [form, setForm] = useState<Form | null>(null);
  const [problem, setProblem] = useState("");
  const { vendors } = usePurchasing();
  const cases = useCases(roleId).filter((c) => c.typeId === "vendor" && c.scope === scope);
  const nameOf = (id: string) => vendors.find((v) => v.id === id)?.name ?? "Unknown trader";
  const money = d.may(FN, scope, "finance");
  const plots = s.plots.filter((p) => p.scope === scope).toSorted((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
  const deals = s.deals.filter((x) => x.scope === scope);
  const passes = (id?: string) => { const o = s.organisations.find((y) => y.id === id); return o ? <small>{quotaUsed(s, o.id)} of {o.quota} passes approved</small> : null; };
  const days = (h: NonNullable<SiteDeal["hold"]>) => `${formatDate(h.from)} to ${formatDate(h.to)}`;
  return (
    <ProductionPage title={FN} note="Who trades on the site, where, and for how much." needs={FN} action={canEdit && money && scope ? <button type="button" className="button button-primary" onClick={() => setForm({ deal: emptyDeal(scope, "") })}>Add a trader</button> : undefined}>
      {d.picker ? <div className="view-options">{d.picker}</div> : null}
      <div className="setup">
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <section className="panel" aria-label="Venue">
          <h2>Venue</h2>
          <dl className="summary stacked"><div><dt>Place</dt><dd>{[episode?.venue, episode?.city].filter(Boolean).join(", ") || "Not set"}</dd></div><div><dt>Contact</dt><dd>{episode?.venueContact || "Not set"}</dd></div><div><dt>Handover</dt><dd>{episode?.handover || "Not set"}</dd></div></dl>
          <p className="quiet">These come from Setup. Permits and certificates are in <Link href="/readiness">Readiness</Link>. A held plot is not a permission to open.</p>
        </section>
        <section className="panel" aria-label="Plots">
          <header><div><h2>Plots</h2><p>Every place on the site where somebody can trade.</p></div>{canEdit ? <button type="button" className="button button-small" onClick={() => setForm({ plot: emptyPlot(scope) })}>Add a plot</button> : null}</header>
          {plots.length ? <div className="tiles">{plots.map((p) => { const by = holderOfPlot(s, p.id); return (
            <div key={p.id} className="tile plot"><div><b>{p.label}</b><small>{[p.location, p.size, p.needs].filter(Boolean).join(" · ")}</small>{by.map((x) => <small key={x.id}><b>{nameOf(x.vendorId)}</b>, {days(x.hold!)}</small>)}{canEdit ? <button type="button" className="text-button" aria-label={`Edit plot ${p.label}`} onClick={() => setForm({ plot: p })}>Edit</button> : null}</div><Badge colour={by.length ? "done" : ""}>{by.length ? "Held" : "Free"}</Badge></div>
          ); })}</div> : <p className="empty">No plots yet.</p>}
        </section>
        <SiteMapPanel d={d} traderOf={nameOf} />
        <section className="panel" aria-label="Traders">
          <header><div><h2>Traders</h2><p>A plot can be held after the terms are agreed.</p></div></header>
          {deals.length ? (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Agreements">
              <table className="work-table entry">
                <thead><tr>{["Trader", "Plot", "Before they open", ...(money ? ["Terms", "Sales", "To charge"] : []), ""].map((t, i) => <th key={i} scope="col">{t}</th>)}</tr></thead>
                <tbody>{deals.map((x) => { const charge = chargeOf(x); return (
                  <tr key={x.id}>
                    <th scope="row">{d.may("Purchases", scope, "read") ? <Link href={supplierHref(x.vendorId)}>{nameOf(x.vendorId)}</Link> : nameOf(x.vendorId)}<small>{x.sells}</small>{x.contact ? <small>On site: {x.contact}{x.phone ? `, ${x.phone}` : ""}</small> : null}</th>
                    <td>{x.hold ? <>{plots.find((p) => p.id === x.hold!.plotId)?.label}<small>{days(x.hold)}</small></> : "None"}</td>
                    <td>{x.ended ? "–" : x.signed ? <><Badge colour="done">Signed off</Badge><small>{personName(x.signed.by)}, <When at={x.signed.at} />{x.signed.note ? `: ${x.signed.note}` : ""}</small></> : traderGaps(s, x).length ? <small>Not yet: {traderGaps(s, x).join(", ")}</small> : <Badge colour="review">Ready to sign off</Badge>}{passes(x.organisationId)}</td>
                    {money ? <><td>{priceText(x)}<small>{x.agreed ? "Agreed" : "Not agreed yet"}{x.basis ? ` · ${x.basis}` : ""}</small></td><td>{x.sales === null ? "Not known" : amount(x.sales, x.currency)}{x.expenses ? <small>{amount(x.expenses, x.currency)} expenses, not taken off</small> : null}</td><td>{x.ended ? "–" : charge === null ? "After the sales" : <b>{amount(charge, x.currency)}</b>}</td></> : null}
                    <td>{x.ended ? <><Badge>Ended</Badge><small>{x.ended}</small></> : canEdit ? <div className="row-actions">{money ? <button type="button" className="text-button" onClick={() => setForm({ deal: x })}>Edit</button> : null}{canEdit && !x.signed && !traderGaps(s, x).length ? <button type="button" className="text-button" aria-label={`Sign off ${nameOf(x.vendorId)}`} onClick={() => setForm({ sign: x })}>Sign off</button> : null}{x.agreed ? <button type="button" className="text-button" onClick={() => setForm({ hold: x })}>{x.hold ? "Move" : "Hold a plot"}</button> : null}{x.hold ? <button type="button" className="text-button" onClick={() => setProblem(changeProduction((p) => releasePlot(p, x.id)))}>Free the plot</button> : null}<button type="button" className="text-button" onClick={() => setForm({ end: x })}>End</button></div> : null}</td>
                  </tr>
                ); })}</tbody>
              </table>
            </div>
          ) : <p className="empty">No traders yet.</p>}
          {money ? <p className="quiet">Nothing is charged from here. Finance reads these amounts.</p> : null}
        </section>
        {cases.length ? <section className="panel" aria-label="Vendor cases"><h2>Vendor cases</h2><p>Documents and signatures of vendors in this episode.</p><ul className="rows">{cases.map((c) => <li key={c.id}><div><Link href={caseHref(c.id)}><b>{c.party}</b></Link><small>{c.code}</small></div></li>)}</ul></section> : null}
      </div>
      {!form ? null : "plot" in form ? (
        <FormModal title={form.plot.id ? `Edit plot ${form.plot.label}` : "Add a plot"} initial={form.plot} onClose={() => setForm(null)} onSave={(r) => changeProduction((x) => savePlot(x, r))}>
          {(r, set) => <div className="record-fields two"><TextField label="Name on the map" value={r.label} onChange={(label) => set({ label })} /><TextField label="Where it is" value={r.location} onChange={(location) => set({ location })} /><TextField label="Size" value={r.size} onChange={(size) => set({ size })} /><TextField label="Power, water and access" value={r.needs} onChange={(needs) => set({ needs })} /></div>}
        </FormModal>
      ) : "deal" in form ? (
        <FormModal title={form.deal.id ? `Edit ${nameOf(form.deal.vendorId)}` : "Add a trader"} initial={form.deal} onClose={() => setForm(null)} onSave={(r) => changeProduction((x) => saveDeal(x, r))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <SelectField label="Trader" value={r.vendorId} empty="Choose a supplier" options={vendors.map((v) => ({ id: v.id, label: v.name }))} onChange={(vendorId) => set({ vendorId })} />
                <TextField label="What they sell" value={r.sells} onChange={(sells) => set({ sells })} />
                <TextField label="Contact on the site" value={r.contact ?? ""} onChange={(contact) => set({ contact })} />
                <TextField label="Phone on the day" type="tel" value={r.phone ?? ""} onChange={(phone) => set({ phone })} />
                <SelectField label="Passes" value={r.organisationId ?? ""} empty="No organisation yet" options={s.organisations.filter((o) => o.scope === scope).map((o) => ({ id: o.id, label: o.name }))} onChange={(organisationId) => set({ organisationId })} />
                <SelectField label="Currency" value={r.currency} options={MONEY} onChange={(currency) => set({ currency })} />
                <NumberField label="Rent" min={0} step="any" value={r.rent || null} onChange={(n) => set({ rent: n ?? 0 })} />
                <NumberField label="Share of sales, %" min={0} max={100} step="any" value={r.share || null} onChange={(n) => set({ share: n ?? 0 })} />
                <NumberField label="At least, instead of the share" min={0} step="any" value={r.minimum || null} onChange={(n) => set({ minimum: n ?? 0 })} />
              </div>
              <Area label="How sales are counted, or why there is no price" value={r.basis} onChange={(basis) => set({ basis })} />
              <label className="check stacked"><input type="checkbox" checked={r.agreed} onChange={(e) => set({ agreed: e.target.checked })} /> Both sides agreed these terms</label>
              {r.agreed ? <div className="record-fields two stacked"><NumberField label="Sales after the event" min={0} step="any" value={r.sales} onChange={(sales) => set({ sales })} /><NumberField label="Their expenses, for information" min={0} step="any" value={r.expenses || null} onChange={(n) => set({ expenses: n ?? 0 })} /></div> : null}
              <p className="quiet stacked">Changed terms have to be agreed again. A new company is added under <Link href="/suppliers">Suppliers</Link>.</p>
            </>
          )}
        </FormModal>
      ) : "sign" in form ? (
        <FormModal title={`Sign off ${nameOf(form.sign.vendorId)}`} saveLabel="Sign off" initial={{ note: "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x, act) => signOff(x, form.sign.id, r.note, act))}>
          {(r, set) => <><p>You looked at the stand, and it may open. Other terms or another plot need a new sign-off.</p><Area label="Note" value={r.note} onChange={(note) => set({ note })} /></>}
        </FormModal>
      ) : "hold" in form ? (
        <FormModal title={`Plot for ${nameOf(form.hold.vendorId)}`} saveLabel="Hold" initial={form.hold.hold ?? { plotId: plots[0]?.id ?? "", from: episode?.date ?? "", to: episode?.date ?? "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x) => holdPlot(x, form.hold.id, r, nameOf))}>
          {(r, set) => <div className="record-fields"><SelectField label="Plot" value={r.plotId} empty="Choose a plot" options={plots.map((p) => ({ id: p.id, label: `${p.label}, ${p.location}` }))} onChange={(plotId) => set({ plotId })} /><DateField label="First day, with the build" value={r.from || null} onSave={(from) => set({ from: from ?? "" })} /><DateField label="Last day, with the load-out" value={r.to || null} onSave={(to) => set({ to: to ?? "" })} /></div>}
        </FormModal>
      ) : (
        <FormModal title={`End the agreement with ${nameOf(form.end.vendorId)}`} saveLabel="End" initial={{ reason: "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x) => endDeal(x, form.end.id, r.reason))}>
          {(r, set) => <><p>The plot becomes free. The record stays.</p><Area label="Why it ends" value={r.reason} onChange={(reason) => set({ reason })} /></>}
        </FormModal>
      )}
    </ProductionPage>
  );
}
