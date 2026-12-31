"use client";

import { useState } from "react";
import { CHANNELS } from "@/data/marketing";
import { ACCOUNT_KINDS, accountsOf, removeAccount, saveAccount, unlisted, type Account } from "@/data/marketing-more";
import { changeMarketing } from "@/data/marketing-store";
import { CURRENCIES } from "@/data/plan";
import { personName } from "@/data/work";
import { Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import type { MarketingData } from "./parts";

const EMPTY: Account = { id: "", name: "", channel: "Instagram", kind: "social", ownerId: "", formats: "", inboxId: "", covers: "", currency: "", zone: "" };
/** The accounts of the company, for every event. Passwords never belong here. */
export function Accounts({ d }: { d: MarketingData }) {
  const [editing, setEditing] = useState<Account | null>(null);
  const [problem, setProblem] = useState("");
  const list = accountsOf(d.s), missing = unlisted(d.s);
  const kind = (id: string) => ACCOUNT_KINDS.find((k) => k.id === id)!.label;
  return (
    <section className="panel stacked" aria-label="Accounts">
      <header><div><h2>Accounts</h2><p>Every profile and ad account of the company, with the person who is responsible. No account is connected, and passwords never belong here.</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setEditing(EMPTY)}>Add an account</button> : null}</header>
      <Problem text={problem} />
      {list.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="List of accounts"><table className="work-table">
          <thead><tr>{["Account", "Responsible", "May publish", "Answers messages", "Reports cover", "Currency and time zone", ...(d.canEdit ? [""] : [])].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{list.map((x) => <tr key={x.id}><th scope="row">{x.name}<small>{x.channel} · {kind(x.kind)}</small></th><td>{personName(x.ownerId)}</td><td>{x.formats || "–"}</td><td>{x.inboxId ? personName(x.inboxId) : "Nobody"}</td><td>{x.covers || "–"}</td><td>{[x.currency, x.zone].filter(Boolean).join(", ") || "–"}</td>{d.canEdit ? <td><span className="inline-actions"><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit<span className="sr-only"> {x.name}</span></button><button type="button" className="text-button" onClick={() => setProblem(changeMarketing((s) => removeAccount(s, x.id)))}>Remove<span className="sr-only"> {x.name}</span></button></span></td> : null}</tr>)}</tbody>
        </table></div>
      ) : <p className="quiet">No account is on the list yet.</p>}
      {missing.length ? <><h3>Used in posts and ads, but not on the list</h3><ul className="rows">{missing.map((x) => <li key={x.channel + x.name}><div><b>{x.name}</b><small>{x.channel} · {kind(x.kind)}</small></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setEditing({ ...EMPTY, ...x })}>Add the details<span className="sr-only"> of {x.name}</span></button> : null}</li>)}</ul></> : null}
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.name}` : "Add an account"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeMarketing((s) => saveAccount(s, r))}>
          {(r, set) => (
            <div className="record-fields two">
              <TextField label="Name of the account" value={r.name} onChange={(name) => set({ name })} />
              <SelectField label="Channel" value={r.channel} options={CHANNELS.map((c) => ({ id: c, label: c }))} onChange={(channel) => set({ channel })} />
              <SelectField label="What it is" value={r.kind} options={ACCOUNT_KINDS} onChange={(v) => set({ kind: v as Account["kind"] })} />
              <SelectField label="Responsible" value={r.ownerId} empty="Choose" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
              <TextField label="What it may publish" placeholder="Pictures, stories, reels" value={r.formats} onChange={(formats) => set({ formats })} />
              <SelectField label="Who answers messages there" value={r.inboxId} empty="Nobody" options={OPTIONS.people} onChange={(inboxId) => set({ inboxId })} />
              <TextField label="What its reports cover" placeholder="All campaigns in Portugal" value={r.covers} onChange={(covers) => set({ covers })} />
              <SelectField label="Currency" value={r.currency} empty="None" options={CURRENCIES.map((c) => ({ id: c, label: c }))} onChange={(currency) => set({ currency })} />
              <TextField label="Time zone of its reports" placeholder="Europe/Lisbon" value={r.zone} onChange={(zone) => set({ zone })} />
            </div>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}
