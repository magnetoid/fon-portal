"use client";

import { useState } from "react";
import { membersOf } from "@/data/audience";
import { emptyCampaign, kindLabel, removePage, saveCampaign, savePage, spentOn, type Campaign } from "@/data/marketing";
import { changeMarketing } from "@/data/marketing-store";
import { money } from "@/data/artists";
import { CURRENCIES } from "@/data/plan";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { dateText, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { Messages } from "./messages";
import { Figure, MarketingPage, useMarketingData, usePeople } from "./parts";
import { PlacementBadge, PlacementRecord } from "./placement";

export function CampaignsScreen() {
  const d = useMarketingData("Campaign drafts");
  const a = usePeople();
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [page, setPage] = useState(false);
  const [open, setOpen] = useState("");
  const [problem, setProblem] = useState("");
  const list = d.s.campaigns.filter((c) => c.scope === d.scope);
  const chosen = d.s.placements.find((p) => p.id === open);
  const pages = d.s.pages.filter((p) => p.scope === d.scope);
  return (
    <MarketingPage d={d} title="Campaign drafts" note="What each campaign should achieve, for whom, and how much it may cost. Then the messages that belong to it." action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setEditing(emptyCampaign(d.scope, CURRENT_PERSON_ID))}>New campaign</button> : undefined}>
      {list.length ? null : <p className="empty">No campaigns for this event yet.</p>}
      {list.map((c) => {
        const spent = spentOn(d.s, c);
        const places = d.s.placements.filter((p) => p.campaignId === c.id);
        return (
          <section key={c.id} className="panel stacked" aria-label={c.name}>
            <header><div><h2>{c.name}</h2><p>{c.from ? dateText(c.from) : "No start"} to {c.to ? dateText(c.to) : "no end"} · {c.market || "No market"} · {personName(c.ownerId)}</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setEditing(c)}>Edit<span className="sr-only"> {c.name}</span></button> : null}</header>
            <p><b>Goal:</b> {c.objective}</p>
            {c.hypothesis ? <p><b>We expect:</b> {c.hypothesis}</p> : null}
            {c.audience ? <p><b>For:</b> {c.audience}</p> : null}
            {d.seesMoney ? <dl className="counts"><div><dt>Limit for ads</dt><dd>{c.ceiling === null ? "Not set" : money(c.ceiling, c.currency)}</dd></div><div><dt>Spent by the reports</dt><dd className={spent.over ? "loss" : undefined}><Figure n={spent.spend}>{money(spent.spend ?? 0, c.currency)}</Figure></dd></div><div><dt>Agency or management fee</dt><dd>{c.fee === null ? "None" : money(c.fee, c.currency)}</dd></div></dl> : null}
            {spent.over ? <p className="returned">Spending is over the limit.</p> : null}
            {spent.other.length ? <p className="returned">Some reports are in {spent.other.join(", ")} and are not counted here.</p> : null}
            <h3>Where it appears</h3>
            {places.length ? <ul className="rows">{places.map((p) => <li key={p.id}><div><button type="button" className="text-button" onClick={() => setOpen(p.id)}><b>{p.title}</b></button><small>{kindLabel(p.kind)} · {p.channel} {p.account} · {p.id}</small></div><PlacementBadge p={p} /></li>)}</ul> : <p className="quiet">Nowhere yet. Add a post, an ad or a promoter link.</p>}
          </section>
        );
      })}
      <Messages d={d} a={a} count={(id) => membersOf(a.s, a.people, id, d.today).length} />
      <section className="panel stacked" aria-label="Event pages">
        <header><div><h2>Event pages</h2><p>Links of this event may lead only to these addresses and what is under them.</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setPage(true)}>Add an address</button> : null}</header>
        {pages.length ? <ul className="rows">{pages.map((p) => <li key={p.id}><div>{p.url}</div>{d.canEdit ? <button type="button" className="text-button" onClick={() => setProblem(changeMarketing((s) => removePage(s, p.id)))}>Remove<span className="sr-only"> {p.url}</span></button> : null}</li>)}</ul> : <p className="quiet">No address yet, so no link can be issued.</p>}
        <Problem text={problem} />
      </section>
      {chosen ? <PlacementRecord d={d} p={chosen} onClose={() => setOpen("")} /> : null}
      {page ? <FormModal title="Add an address" initial={{ url: "" }} onClose={() => setPage(false)} onSave={(r) => changeMarketing((s) => savePage(s, d.scope, r.url))}>{(r, set) => <TextField label="Address of the event page" type="url" value={r.url} onChange={(url) => set({ url })} />}</FormModal> : null}
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.name}` : "New campaign"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeMarketing((s) => saveCampaign(s, r))}>
          {(r, set) => (
            <>
              <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
              <Area label="What it should achieve" value={r.objective} onChange={(objective) => set({ objective })} />
              <Area label="What we expect and why" value={r.hypothesis} onChange={(hypothesis) => set({ hypothesis })} />
              <Area label="Who it is for" value={r.audience} onChange={(audience) => set({ audience })} />
              <div className="record-fields">
                <TextField label="Market" value={r.market} onChange={(market) => set({ market })} />
                <SelectField label="Responsible" value={r.ownerId} empty="Choose" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
                <SelectField label="Currency" value={r.currency} options={CURRENCIES.map((c) => ({ id: c, label: c }))} onChange={(currency) => set({ currency })} />
                <DateField label="First day" value={r.from} onSave={(from) => set({ from })} />
                <DateField label="Last day" value={r.to} onSave={(to) => set({ to })} />
                {d.seesMoney ? <><NumberField label="Limit for ads" min={0} step="0.01" value={r.ceiling} onChange={(ceiling) => set({ ceiling })} /><NumberField label="Agency or management fee" min={0} step="0.01" value={r.fee} onChange={(fee) => set({ fee })} /></> : null}
              </div>
            </>
          )}
        </FormModal>
      ) : null}
    </MarketingPage>
  );
}
