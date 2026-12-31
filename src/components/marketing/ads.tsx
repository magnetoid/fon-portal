"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { money } from "@/data/artists";
import { creditTable, credits, modelOf } from "@/data/credit";
import { downloadCsv, toCsv } from "@/data/csv";
import { useFinance } from "@/data/finance-store";
import { AD_COLUMNS, campaignOf, CHOICES, decide, emptyPlacement, figuresOf, importAds, lastImport, placementOf, type Placement } from "@/data/marketing";
import { byChannel, creditsDuring, during } from "@/data/marketing-more";
import { changeMarketing } from "@/data/marketing-store";
import { addDays, CURRENT_PERSON_ID, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { DueText, When } from "../cases/parts";
import { MoneyTable } from "../finance/parts";
import { dateText } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";
import { Accounts } from "./accounts";
import { Figure, MarketingPage, NoMoney, RowsField, useMarketingData } from "./parts";
import { PlacementBadge, PlacementForm, PlacementRecord, PlacementThumb } from "./placement";

export function AdsScreen() {
  const d = useMarketingData("Ads & decisions");
  const { sales } = useFinance();
  const [open, setOpen] = useState(useSearchParams().get("ad") ?? "");
  const [adding, setAdding] = useState<Placement | null>(null);
  const [importing, setImporting] = useState(false);
  const [deciding, setDeciding] = useState("");
  const [period, setPeriod] = useState({ from: null as string | null, to: null as string | null });
  const [channel, setChannel] = useState("");
  const [grouped, setGrouped] = useState(false);
  const all = d.s.placements.filter((p) => p.scope === d.scope && (p.kind === "ad" || (p.kind === "post" && p.tags)));
  const list = all.filter((p) => !channel || p.channel === channel);
  const part = during(d.s, period);
  const days = (n: number) => setPeriod({ from: addDays(d.today, 1 - n), to: d.today });
  const model = modelOf(d.s, d.scope);
  const credit = creditTable(creditsDuring(credits(d.s, sales, d.scope, model), period));
  const last = lastImport(d.s, d.scope, "ads");
  const decisions = d.s.decisions.filter((x) => x.scope === d.scope).toReversed();
  const chosen = placementOf(d.s, open);
  const target = placementOf(d.s, deciding);
  return (
    <MarketingPage d={d} title="Ads & decisions" note="The same picture in several places, side by side. Then what we do about it." action={d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setAdding(emptyPlacement(d.scope, d.episode!.timeZone, "ad", d.s.campaigns.find((c) => c.scope === d.scope)?.id))}>New ad</button><button type="button" className="button" onClick={() => setImporting(true)}>Add a report</button></div> : undefined}>
      {!d.seesMoney ? <NoMoney /> : (
        <section className="panel" aria-label="Results">
          <h2>Results</h2>
          <p>{last ? <>Last report: {last.source}, up to {dateText(last.lastDay)}, added <When at={last.at} />.</> : "No report yet."} What an ad account counts as a result is its own claim. Sales come from the ticket orders in Finance.</p>
          <div className="view-options">
            <DateField label="From" value={period.from} onSave={(from) => setPeriod({ ...period, from })} />
            <DateField label="To" value={period.to} onSave={(to) => setPeriod({ ...period, to })} />
            <SelectField label="Channel" value={channel} empty="All" options={[...new Set(all.map((p) => p.channel))].sort().map((c) => ({ id: c, label: c }))} onChange={setChannel} />
            <button type="button" className="toggle" onClick={() => days(7)}>Last 7 days</button><button type="button" className="toggle" onClick={() => days(30)}>Last 30 days</button>
            {period.from || period.to ? <button type="button" className="text-button" onClick={() => setPeriod({ from: null, to: null })}>All days</button> : null}
            <div className="view-tabs push" role="group" aria-label="Compare"><button type="button" aria-pressed={!grouped} onClick={() => setGrouped(false)}>Each ad</button><button type="button" aria-pressed={grouped} onClick={() => setGrouped(true)}>By channel</button></div>
          </div>
          {period.from && period.to && period.to < period.from ? <p role="alert" className="field-error">The last day is before the first day.</p> : null}
          {list.length && grouped ? (
            <MoneyTable label="Results by channel" head={["Channel", "Spent", "Seen", "Clicks", "Results they claim", "Sales we can trace"]}>
              {byChannel(part, list, credit).map((r) => <tr key={r.channel + r.currency}><th scope="row">{r.channel}<small>{r.places} {r.places === 1 ? "place" : "places"}{r.silent ? ` · ${r.silent} without a report` : ""}</small></th><td><Figure n={r.spend}>{money(r.spend ?? 0, r.currency || "EUR")}</Figure></td><td><Figure n={r.seen} /></td><td><Figure n={r.clicks} /></td><td><Figure n={r.results} /></td><td>{r.sales.length ? r.sales.map((x) => money(x.value, x.currency)).join(", ") : "None traced"}</td></tr>)}
            </MoneyTable>
          ) : list.length ? (
            <MoneyTable label="Results of ads and posts" head={["Where", "Spent", "Seen", "Clicks", "Results they claim", "Sales we can trace", ""]}>
              {list.map((p) => {
                const f = figuresOf(part, [p.id]);
                const got = credit.filter((c) => c.placementId === p.id);
                return <tr key={p.id}><th scope="row"><span className="idea small"><PlacementThumb d={d} p={p} /><span><button type="button" className="text-button" onClick={() => setOpen(p.id)}>{p.title}</button><small>{p.channel} · {p.kind === "post" ? "not paid" : p.account} · {campaignOf(d.s, p.campaignId)?.name} · {p.id}{f.lastDay ? ` · report up to ${dateText(f.lastDay)}` : p.kind === "ad" ? " · no report" : ""}</small><PlacementBadge p={p} /></span></span></th><td>{p.kind === "post" && f.spend === null ? "–" : <Figure n={f.spend}>{money(f.spend ?? 0, f.currency)}</Figure>}</td><td><Figure n={f.seen} /></td><td><Figure n={f.clicks} /></td><td><Figure n={f.results} /></td><td>{got.length ? got.map((g) => money(g.value, g.currency)).join(", ") : "None traced"}</td><td>{d.canEdit && p.tags ? <button type="button" className="button button-small" onClick={() => setDeciding(p.id)}>Decide<span className="sr-only"> about {p.title}</span></button> : null}</td></tr>;
              })}
            </MoneyTable>
          ) : <p className="empty">No ads or posts with a link yet.</p>}
          <p className="quiet">“No data” means that the report did not say. It is not a zero.</p>
        </section>
      )}
      <section className="panel stacked" aria-label="Decisions">
        <h2>Decisions</h2>
        {decisions.length ? <ul className="rows">{decisions.map((x) => <li key={x.id}><div><b>{CHOICES.find((c) => c.id === x.choice)?.label}: {placementOf(d.s, x.placementId)?.title}</b><small>{x.reason}</small>{x.next ? <small>Next: {x.next}</small> : null}{d.seesMoney ? <small>Known then: {x.figures}</small> : null}<small>{personName(x.by)}, <When at={x.at} /> · {personName(x.ownerId)} does it</small></div><DueText due={x.due} /></li>)}</ul> : <p className="quiet">None yet.</p>}
      </section>
      <Accounts d={d} />
      {chosen ? <PlacementRecord d={d} p={chosen} onClose={() => setOpen("")} /> : null}
      {adding ? <PlacementForm d={d} initial={adding} onClose={() => setAdding(null)} /> : null}
      {importing ? (
        <FormModal title="Add a report" saveLabel="Add" initial={{ source: "", text: "" }} onClose={() => setImporting(false)} onSave={(r) => changeMarketing((s, act) => importAds(s, d.scope, r.source, r.text, d.today, act))}>
          {(r, set) => <><p>One row for each ad and day. Leave a figure empty when the report does not have it. A newer figure replaces the older one for the same day. <button type="button" className="text-button" onClick={() => downloadCsv("ad report example", toCsv([AD_COLUMNS, ["p2", d.today, 40, 5200, 88, 3, "EUR"]]))}>Download an example</button></p><TextField label="Where the report comes from" value={r.source} onChange={(source) => set({ source })} /><RowsField value={r.text} onChange={(text) => set({ text })} /></>}
        </FormModal>
      ) : null}
      {target ? (
        <FormModal title={`Decide about ${target.title}`} initial={{ choice: "keep", reason: "", next: "", ownerId: CURRENT_PERSON_ID, due: null as string | null }} onClose={() => setDeciding("")} onSave={(r) => (r.choice === "more" && !d.canApprove ? "Only somebody who may approve can raise the spending." : changeMarketing((s, act) => decide(s, { ...r, placementId: target.id }, act)))}>
          {(r, set) => <><p>The portal changes nothing in the ad account. This keeps what we decided and what we knew.</p><SelectField label="What happens" value={r.choice} options={CHOICES} onChange={(choice) => set({ choice })} /><Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} /><Area label="What we try next" value={r.next} onChange={(next) => set({ next })} /><div className="record-fields two"><SelectField label="Who does it" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /><DateField label="Until" value={r.due} onSave={(due) => set({ due })} /></div></>}
        </FormModal>
      ) : null}
    </MarketingPage>
  );
}
