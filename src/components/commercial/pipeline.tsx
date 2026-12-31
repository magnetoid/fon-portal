"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { money as amount } from "@/data/artists";
import { accountOf, addOpportunity, BY_HAND, claim, editOpportunity, emptyAccount, isOpen, relatedCompanies, sameCompany, saveAccount, setStage, STAGES, totals, type Account, type Opportunity, type OpportunityChange, type Stage } from "@/data/commercial";
import { changeCommercial } from "@/data/commercial-store";
import { authorName } from "@/data/cases";
import { CURRENT_PERSON_ID, personName, scopeLabel } from "@/data/work";
import { Select } from "../select";
import { Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, InlineText, SelectField, TextField } from "../work/fields";
import { AccountFields, OpportunityPanel } from "./opportunity";
import { CommercialPage, salesHref, useCommercialData } from "./parts";

const SHOW = [{ id: "open", label: "Open" }, { id: "paused", label: "Paused" }, { id: "closed", label: "Won and lost" }, { id: "all", label: "All" }];
const shown = (o: Opportunity, show: string) => show === "all" || (show === "closed" ? !isOpen(o) : show === "paused" ? o.stage === "paused" : isOpen(o) && o.stage !== "paused");

export function PipelineScreen() {
  const d = useCommercialData("Sponsor pipeline");
  const { s, scopes, first } = d;
  const router = useRouter();
  const asked = useSearchParams().get("opportunity");
  const [show, setShow] = useState("open");
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState("");
  const [adding, setAdding] = useState(false);
  const readable = s.opportunities.filter(d.visible);
  const selected = s.opportunities.find((o) => o.id === asked && d.can(o.scope, "read"));
  const text = (o: Opportunity) => { const a = accountOf(s, o); return `${o.code} ${o.title} ${a.name} ${a.parent} ${a.aliases} ${a.domain}`.toLowerCase(); };
  // The open record stays in the table, also when a filter would hide it.
  const list = readable.filter((o) => o.id === asked || (shown(o, show) && text(o).includes(query.trim().toLowerCase()))).toSorted((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
  const known = name.trim() ? sameCompany(s, { name }) : undefined;
  const related = relatedCompanies(s, name);
  function add(e: FormEvent) {
    e.preventDefault();
    let created = "";
    const no = changeCommercial((x, act) => { const next = claim(x, name, first!.id, act); if (typeof next !== "string") created = next.opportunities.at(-1)!.id; return next; });
    setProblem(no);
    if (!no) { setName(""); router.push(salesHref(created), { scroll: false }); }
  }
  return (
    <CommercialPage title="Sponsor pipeline" needs="Sponsor pipeline" note="Every company once, with one owner. Each episode has its own opportunity." action={first ? <button type="button" className="button button-primary" onClick={() => setAdding(true)}>New sponsor account</button> : undefined}>
      {readable.some((o) => d.can(o.scope, "finance")) ? <dl className="summary">{totals(readable.filter((o) => d.can(o.scope, "finance"))).map((t) => <div key={t.currency}><dt>Open in {t.currency}</dt><dd>{amount(t.open, t.currency)}</dd></div>)}{totals(readable.filter((o) => d.can(o.scope, "finance"))).map((t) => <div key={t.currency}><dt>Contracted in {t.currency}</dt><dd>{amount(t.cash, t.currency)}{t.contra ? <small>and {amount(t.contra, t.currency)} in goods</small> : null}{t.inKind ? <small>and {amount(t.inKind, t.currency)} in services</small> : null}</dd></div>)}</dl> : null}
      <div className="view-options stacked">
        <SelectField label="Show" value={show} options={SHOW} onChange={setShow} />
        <TextField label="Search" type="search" placeholder="Company, other name, parent or website" value={query} onChange={setQuery} />
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Opportunities">
        <table className="work-table entry sales-table">
          <thead><tr>{["Sponsor", "Owner", "Stage", "Next action", "Follow-up", "Value", "Latest note"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>
            {list.map((o) => <Row key={o.id} o={o} account={accountOf(s, o)} place={scopeLabel(scopes, o.scope)} today={d.today} canEdit={d.can(o.scope, "edit") && !o.deal} money={d.can(o.scope, "finance")} current={o.id === asked} onProblem={setProblem} />)}
            {!list.length ? <tr><td colSpan={7} className="quiet">Nothing here.</td></tr> : null}
            {first ? <tr><td colSpan={7}><form className="inline-form" onSubmit={add}><input aria-label="New company name" placeholder={`Add a company for ${scopeLabel(scopes, first.id)}…`} value={name} onChange={(e) => setName(e.target.value)} /><button className="button button-small" disabled={!name.trim()}>Add</button></form></td></tr> : null}
          </tbody>
        </table>
      </div>
      {known ? <p className="returned stacked"><b>{known.name}</b> is already here. {personName(known.ownerId)} owns the relationship, so talk to them first. <OpenOne id={s.opportunities.findLast((o) => o.accountId === known.id && d.can(o.scope, "read"))?.id} /></p> : related.length ? <p className="stacked">Same family: {related.map((a) => `${a.name} (${personName(a.ownerId)})`).join(", ")}. Ask first.</p> : null}
      <Problem text={problem} />
      {selected ? <OpportunityPanel key={selected.id} s={s} o={selected} today={d.today} canEdit={d.can(selected.scope, "edit")} money={d.can(selected.scope, "finance")} may={d.may} /> : asked ? <p className="empty">This opportunity does not exist here, or your role cannot open it.</p> : <p className="quiet stacked">Open a row to see its notes.</p>}
      {adding && first ? <NewAccount scope={first.id} scopes={d.mine} accounts={s.accounts} onClose={() => setAdding(false)} onSaved={(id) => router.push(salesHref(id), { scroll: false })} /> : null}
    </CommercialPage>
  );
}
const OpenOne = ({ id }: { id?: string }) => (id ? <Link href={salesHref(id)} scroll={false}>Open the latest opportunity</Link> : null);

function Row({ o, account, place, today, canEdit, money, current, onProblem }: { o: Opportunity; account: Account; place: string; today: string; canEdit: boolean; money: boolean; current: boolean; onProblem: (text: string) => void }) {
  const name = `${account.name}, ${o.title}`;
  const change = (c: OpportunityChange) => onProblem(changeCommercial((s) => editOpportunity(s, o.id, c, today)));
  const note = o.notes.at(-1);
  const live = canEdit && isOpen(o);
  return (
    <tr className={current ? "selected" : undefined}>
      <th scope="row"><Link href={salesHref(o.id)} scroll={false} aria-current={current || undefined}>{account.name}</Link><small>{o.title} · {place}</small></th>
      <td>{personName(account.ownerId)}</td>
      <td>{live ? <Select aria-label={`Stage: ${name}`} value={o.stage} onChange={(e) => onProblem(changeCommercial((s, act) => setStage(s, o.id, e.target.value as Stage, act)))}>{STAGES.filter((x) => BY_HAND.includes(x.id) || x.id === o.stage).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select> : STAGES.find((x) => x.id === o.stage)!.label}</td>
      <td>{live ? <InlineText label={`Next action: ${name}`} placeholder="What happens next" value={o.next} onSave={(next) => change({ next })} /> : o.next || "–"}</td>
      <td className="compact-date">{live ? <DateField label={`Follow-up: ${name}`} value={o.due} onSave={(due) => change({ due })} /> : null}{today && o.due && o.due < today && isOpen(o) ? <small className="due-late">Late</small> : null}</td>
      <td>{money ? (live && !o.proposals.length ? <InlineText label={`Value in ${o.currency}: ${name}`} value={o.value ? String(o.value) : ""} placeholder="0" onSave={(v) => change({ value: v ? Number(v.replace(/[\s,]/g, "")) : 0 })} /> : amount(o.value, o.currency)) : <span className="quiet">Hidden</span>}</td>
      <td>{note ? <>{note.text}<small>{authorName({ party: account.name }, note.by)}</small></> : "–"}</td>
    </tr>
  );
}

/** Looks for the company first. A known one only gets a new opportunity, and keeps its owner. */
function NewAccount({ scope, scopes, accounts, onClose, onSaved }: { scope: string; scopes: { id: string; label: string }[]; accounts: Account[]; onClose: () => void; onSaved: (id: string) => void }) {
  return (
    <FormModal title="New sponsor account" saveLabel="Save account" initial={{ ...emptyAccount(CURRENT_PERSON_ID), accountId: "", scope, title: "" }} onClose={onClose} onSave={({ accountId, scope: place, title, ...account }) => {
      let id = "";
      const no = changeCommercial((s, act) => {
        const saved = accountId ? s : saveAccount(s, account);
        if (typeof saved === "string") return saved;
        const next = addOpportunity(saved, { accountId: accountId || saved.accounts.at(-1)!.id, scope: place, title }, act);
        if (typeof next !== "string") id = next.opportunities.at(-1)!.id;
        return next;
      });
      if (!no) onSaved(id);
      return no;
    }}>
      {(r, set) => (
        <>
          <div className="record-fields two">
            <SelectField label="Company" value={r.accountId} empty="A new company" options={accounts.map((a) => ({ id: a.id, label: `${a.name} (${personName(a.ownerId)})` }))} onChange={(accountId) => set({ accountId })} />
            <SelectField label="Episode" value={r.scope} options={scopes} onChange={(x) => set({ scope: x })} />
            <TextField label="What it is about" placeholder="Drinks partner" value={r.title} onChange={(title) => set({ title })} />
          </div>
          {r.accountId ? null : <AccountFields a={r} set={set} />}
        </>
      )}
    </FormModal>
  );
}
