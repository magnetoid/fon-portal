"use client";

import Link from "next/link";
import { useState } from "react";
import { MONEY } from "@/data/artists";
import { accountOf, addNote, editOpportunity, handOffAccount, isOpen, liveHold, rivalOf, saveAccount, stop, type Account, type Commercial, type Opportunity } from "@/data/commercial";
import { askForDeck, changeCommercial } from "@/data/commercial-store";
import { ownerOr } from "@/data/me";
import type { useAccess } from "@/data/settings-store";
import { authorName } from "@/data/cases";
import { addDays, formatDate, personName, statusLabel } from "@/data/work";
import { useWork } from "@/data/work-store";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";
import { Problem } from "../purchases/parts";
import { SameCompany } from "./join";
import { StageBadge } from "./parts";

export function OpportunityPanel({ s, o, today, canEdit, money, may }: { s: Commercial; o: Opportunity; today: string; canEdit: boolean; money: boolean; may: ReturnType<typeof useAccess> }) {
  const work = useWork();
  const [form, setForm] = useState<"account" | "owner" | "details" | "deck" | "paused" | "lost" | null>(null);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const a = accountOf(s, o);
  const decks = o.decks.map((id) => work.find((w) => w.id === id)).filter((w) => !!w);
  const hold = liveHold(o, today);
  const rival = isOpen(o) ? rivalOf(s, o, today) : undefined;
  const live = canEdit && isOpen(o);
  const close = () => setForm(null);
  return (
    <section className="panel setup stacked" aria-label={a.name}>
      <header>
        <div>
          <h2>{a.name}</h2>
          <p>{[a.parent, a.contact].filter(Boolean).join(" · ")}{a.email ? <> · <a href={`mailto:${a.email}`}>{a.email}</a></> : null}</p>
          <p>{o.code} · {o.title} · Owner: {personName(a.ownerId)}{o.category ? ` · ${o.category}${o.exclusive ? ", exclusive" : ""}` : ""}</p>
        </div>
        <StageBadge stage={o.stage} />
      </header>
      {canEdit ? (
        <div className="inline-actions wrap">
          <button type="button" className="button button-small" onClick={() => setForm("account")}>Edit company</button>
          <button type="button" className="button button-small" onClick={() => setForm("owner")}>Hand over</button>
          {live ? <><button type="button" className="button button-small" onClick={() => setForm("details")}>Edit opportunity</button><button type="button" className="button button-small" onClick={() => setForm("deck")}>Ask for a deck</button><button type="button" className="text-button" onClick={() => setForm("paused")}>Pause</button><button type="button" className="text-button" onClick={() => setForm("lost")}>Mark as lost</button></> : null}
        </div>
      ) : null}
      <SameCompany s={s} a={a} canEdit={canEdit} mayEdit={(scope) => may("Sponsor pipeline", scope, "edit")} />
      {o.reason ? <p className="returned stacked"><b>{o.stage === "paused" ? "Paused" : "Lost"}:</b> {o.reason}</p> : null}
      {hold ? <p className="stacked">Places are held until {formatDate(hold.until)}.</p> : null}
      {rival ? <p className="returned stacked">{accountOf(s, rival).name} already has a place for {rival.category.toLowerCase()} in this episode, and exclusivity was promised.</p> : null}
      <p className="stacked">
        {may("Sponsorship proposals", o.scope, "read") ? <Link href={`/proposals?opportunity=${o.id}`}>{o.proposals.length ? `Proposals (${o.proposals.length})` : "Add a proposal"}</Link> : null}
        {o.deal && may("Sponsorship fulfilment", o.scope, "read") ? <> · <Link href={`/fulfilment?opportunity=${o.id}`}>Fulfilment</Link></> : null}
      </p>
      {decks.length ? <><h3>Decks</h3><ul className="rows">{decks.map((w) => <li key={w.id}><div><Link href={`/projects-tasks?record=${w.id}`}><b>{w.title}</b></Link><small>{personName(w.ownerId)} · {statusLabel(w.status)}{w.due ? ` · due ${formatDate(w.due)}` : ""}</small></div></li>)}</ul></> : null}
      <h3>Notes</h3>
      {canEdit ? <form className="send-form" onSubmit={(e) => { e.preventDefault(); const no = changeCommercial((x, act) => addNote(x, o.id, text, act)); setProblem(no); if (!no) setText(""); }}><Area label="New note: a call, an answer or a decision" value={text} onChange={setText} /><button className="button button-small">Add note</button></form> : null}
      <Problem text={problem} />
      <ul className="rows">{o.notes.toReversed().map((n) => <li key={n.id}><div>{n.text}<small>{authorName({ party: a.name }, n.by)} · <When at={n.at} /></small></div></li>)}</ul>

      {form === "account" ? <FormModal title="Edit company" initial={a} onClose={close} onSave={(r) => changeCommercial((x) => saveAccount(x, r))}>{(r, set) => <AccountFields a={r} set={set} />}</FormModal> : null}
      {form === "owner" ? (
        <FormModal title="Hand over the relationship" saveLabel="Hand over" initial={{ to: "", why: "" }} onClose={close} onSave={(r) => (r.to ? changeCommercial((x, act) => handOffAccount(x, a.id, r.to, r.why, act)) : "Choose the new owner.")}>
          {(r, set) => <><p>This moves the whole company, with every open opportunity.</p><SelectField label="New owner" value={r.to} empty="Choose" options={OPTIONS.people} onChange={(to) => set({ to })} /><Area label="Why" value={r.why} onChange={(why) => set({ why })} /></>}
        </FormModal>
      ) : null}
      {form === "details" ? (
        <FormModal title="Edit opportunity" initial={{ title: o.title, currency: o.currency, category: o.category, exclusive: o.exclusive }} onClose={close} onSave={(r) => changeCommercial((x) => editOpportunity(x, o.id, r, today))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <TextField label="What it is about" value={r.title} onChange={(title) => set({ title })} />
                {money ? <SelectField label="Currency" value={r.currency} options={MONEY} onChange={(currency) => set({ currency })} /> : null}
                <TextField label="What the sponsor sells" placeholder="Beer" list="categories" value={r.category} onChange={(category) => set({ category })} />
              </div>
              <datalist id="categories">{[...new Set(s.opportunities.map((x) => x.category).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
              <label className="check stacked"><input type="checkbox" checked={r.exclusive} onChange={(e) => set({ exclusive: e.target.checked })} /> Promised to be the only one of this kind in the episode</label>
            </>
          )}
        </FormModal>
      ) : null}
      {form === "deck" ? (
        <FormModal title="Ask for a deck" saveLabel="Create the task" initial={{ objective: "", due: today ? addDays(today, 7) : null as string | null, ownerId: ownerOr("creative-lead") }} onClose={close} onSave={(r) => askForDeck(work, o.id, r)}>
          {(r, set) => <><p>Creative gets one task. A second request waits until the first deck is finished.</p><Area label="What it has to achieve, for whom, and which places to show" rows={4} value={r.objective} onChange={(objective) => set({ objective })} /><div className="record-fields two stacked"><DateField label="Needed by" value={r.due} onSave={(due) => set({ due })} /><SelectField label="Who makes it" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></div></>}
        </FormModal>
      ) : null}
      {form === "paused" || form === "lost" ? (
        <FormModal title={form === "lost" ? "Mark as lost" : "Pause this opportunity"} saveLabel={form === "lost" ? "Mark as lost" : "Pause"} initial={{ reason: "", again: null as string | null }} onClose={close} onSave={(r) => changeCommercial((x, act) => stop(x, o.id, form, r.reason, r.again, today, act))}>
          {(r, set) => <>{hold ? <p>The held places become free.</p> : null}<Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} />{form === "paused" ? <DateField label="Contact again on" value={r.again} onSave={(again) => set({ again })} /> : null}</>}
        </FormModal>
      ) : null}
    </section>
  );
}

export function AccountFields({ a, set }: { a: Account; set: (change: Partial<Account>) => void }) {
  return (
    <div className="record-fields two stacked">
      <TextField label="Company name" value={a.name} onChange={(name) => set({ name })} />
      <TextField label="Parent company or brand" value={a.parent} onChange={(parent) => set({ parent })} />
      <TextField label="Other names, separated by commas" value={a.aliases} onChange={(aliases) => set({ aliases })} />
      <TextField label="Website" value={a.domain} onChange={(domain) => set({ domain })} />
      <TextField label="Contact person" value={a.contact} onChange={(contact) => set({ contact })} />
      <TextField label="Email" type="email" value={a.email} onChange={(email) => set({ email })} />
      {a.id ? null : <SelectField label="Owner of the relationship" value={a.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />}
    </div>
  );
}
