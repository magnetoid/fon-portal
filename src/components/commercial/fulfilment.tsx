"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { money as amount } from "@/data/artists";
import { accountOf, addProof, answerProof, benefitDone, caseOf, checkProof, editBenefit, endDeal, isSigned, paymentState, savePlacement, sponsorView, stockOf, waiveBenefit, type Benefit, type Commercial, type Opportunity, type Placement } from "@/data/commercial";
import { changeCommercial, changeCommercialAndCases } from "@/data/commercial-store";
import { PARTY, type Case } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { caseHref, DueText, When } from "../cases/parts";
import { FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { CommercialPage, salesHref, useCommercialData } from "./parts";

export function FulfilmentScreen() {
  const d = useCommercialData("Sponsorship fulfilment");
  const { s, today, first, scopes } = d;
  const cases = useCases("full");
  const asked = useSearchParams().get("opportunity");
  const [editing, setEditing] = useState<Placement | null>(null);
  const deals = s.opportunities.filter((o) => o.deal && (o.id === asked ? d.can(o.scope, "read") : !asked && d.visible(o)));
  const places = s.placements.filter(d.visible);
  return (
    <CommercialPage title="Sponsorship fulfilment" needs="Sponsorship fulfilment" note="What can be sold, what is promised, and proof that it was delivered." action={first && !asked ? <button type="button" className="button button-primary" onClick={() => setEditing({ id: "", scope: first.id, name: "", site: "", total: 1 })}>Add a place to sell</button> : undefined}>
      {asked ? <p className="record-path"><Link href="/fulfilment">All places and deals</Link></p> : (
        <section className="panel" aria-label="Places to sell">
          <header><div><h2>Places to sell</h2><p>Held and sold places are not free. Proposed ones still are.</p></div></header>
          {places.length ? (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Stock">
              <table className="work-table entry">
                <thead><tr>{["Place", "Total", "Proposed", "Held", "Sold", "Delivered", "Free"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
                <tbody>{places.map((p) => {
                  const x = stockOf(s, p.id, today);
                  return <tr key={p.id}><th scope="row">{d.can(p.scope, "edit") ? <button type="button" className="text-button" onClick={() => setEditing(p)}>{p.name}</button> : p.name}<small>{[p.site, scopeLabel(scopes, p.scope)].filter(Boolean).join(" · ")}</small></th>{[p.total, x.proposed, x.held, x.sold, x.delivered].map((n, i) => <td key={i}>{n}</td>)}<td><b>{x.available}</b></td></tr>;
                })}</tbody>
              </table>
            </div>
          ) : <p className="empty">Nothing to sell here yet.</p>}
        </section>
      )}
      {deals.length ? deals.map((o) => <DealPanel key={o.id} s={s} o={o} cases={cases} today={today} canEdit={d.can(o.scope, "edit")} canApprove={d.can(o.scope, "approve")} money={d.can(o.scope, "finance")} sales={d.may("Sponsor pipeline", o.scope, "read")} />) : <p className="empty">{asked ? "This deal does not exist here, or your role cannot open it." : "No won deals here yet."}</p>}
      {editing ? (
        <FormModal title={editing.id ? "Edit place" : "Add a place to sell"} initial={{ ...editing, total: editing.total as number | null }} onClose={() => setEditing(null)} onSave={(r) => changeCommercial((x) => savePlacement(x, { ...r, total: r.total ?? -1 }, today))}>
          {(r, set) => (
            <div className="record-fields two">
              {editing.id ? null : <SelectField label="Episode" value={r.scope} options={d.mine} onChange={(scope) => set({ scope })} />}
              <TextField label="What it is" placeholder="Bar signage" value={r.name} onChange={(name) => set({ name })} />
              <TextField label="Where" placeholder="Main bar" value={r.site} onChange={(site) => set({ site })} />
              <NumberField label="How many" min={0} value={r.total} onChange={(total) => set({ total })} />
            </div>
          )}
        </FormModal>
      ) : null}
    </CommercialPage>
  );
}

function DealPanel({ s, o, cases, today, canEdit, canApprove, money, sales }: { s: Commercial; o: Opportunity; cases: Case[]; today: string; canEdit: boolean; canApprove: boolean; money: boolean; sales: boolean }) {
  const [view, setView] = useState("work");
  const [ending, setEnding] = useState(false);
  const deal = o.deal!;
  const c = caseOf(o, cases);
  const a = accountOf(s, o);
  const done = deal.benefits.filter(benefitDone).length;
  const live = canEdit && !deal.ended;
  return (
    <section className="panel setup" aria-label={a.name}>
      <header>
        <div><h2>{sales ? <Link href={salesHref(o.id)}>{a.name}</Link> : a.name}</h2><p>{o.title} · proposal version {deal.n}{c ? <> · <Link href={caseHref(c.id)}>Case {c.code}</Link></> : null}</p></div>
        <span className={`badge badge-${deal.ended ? "blocked" : isSigned(o, cases) ? "done" : "review"}`}>{deal.ended ? "Ended" : isSigned(o, cases) ? "Signed" : "Not signed yet"}</span>
      </header>
      {deal.ended ? <p className="returned">{deal.ended}</p> : null}
      <p><b>{done} of {deal.benefits.length} delivered</b></p>
      <div className="view-tabs" role="group" aria-label={`View of ${a.name}`}>{[["work", "Delivery"], ["sponsor", "What they see"]].map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}</div>
      {view === "work" ? (
        <>
          <div className="case-items">{deal.benefits.map((b) => <BenefitRow key={b.id} o={o} b={b} live={live} canApprove={canApprove && !deal.ended} />)}</div>
          {money ? <><h3>Payments</h3>{deal.payments.length ? <ul className="rows">{deal.payments.map((p) => { const x = paymentState(o, p, cases, today); return <li key={p.id}><div><b>{p.label}, {amount(p.amount, o.currency)}</b><small>{x.text}</small></div>{x.ready ? <span className="badge badge-done">Ready</span> : null}</li>; })}</ul> : <p className="quiet">No money in this deal.</p>}</> : null}
          {live && canApprove ? <p className="stacked"><button type="button" className="text-button" onClick={() => setEnding(true)}>End this deal</button></p> : null}
        </>
      ) : <SponsorPreview s={s} o={o} live={live} />}
      {ending ? <FormModal title="End this deal" saveLabel="End the deal" initial={{ reason: "" }} onClose={() => setEnding(false)} onSave={(r) => changeCommercialAndCases((x, all, act) => endDeal(x, all, o.id, r.reason, act))}>{(r, set) => <><p>The case stops too, and the places can be sold again. The sponsor sees the reason in the case.</p><Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </section>
  );
}

const benefitText = (b: Benefit): [string, string] => {
  const p = b.proofs.at(-1);
  return b.waived ? ["Agreed instead", "done"] : p?.answer === "accepted" ? ["Accepted", "done"] : p?.answer === "changes" ? ["Changes asked", "blocked"] : p?.checked ? ["Waits for the sponsor", "in-progress"] : p ? ["Proof to check", "review"] : ["To deliver", ""];
};
function BenefitRow({ o, b, live, canApprove }: { o: Opportunity; b: Benefit; live: boolean; canApprove: boolean }) {
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState("");
  const [waiving, setWaiving] = useState(false);
  const last = b.proofs.at(-1);
  const [text, colour] = benefitText(b);
  const open = live && !benefitDone(b);
  return (
    <details className="case-item">
      <summary><b>{b.quantity} × {b.title}</b><span className="quiet">{personName(b.ownerId)}</span>{benefitDone(b) ? null : <DueText due={b.due} />}<span className={`badge badge-${colour}`}>{text}</span></summary>
      <div>
        {b.waived ? <p>Agreed instead: {b.waived}</p> : null}
        {b.proofs.toReversed().map((p) => <div key={p.n} className="revision"><p><b>Proof {p.n}</b> <FileLink link={p.link} /> <span className="quiet">{personName(p.by)}, <When at={p.at} /></span></p><p className="quiet">{p.checked ? `Checked by ${personName(p.checked.by)}` : "The sponsor cannot see it yet"}</p>{p.note ? <p className="returned">{p.note}</p> : null}</div>)}
        {open ? (
          <>
            {last && !last.checked && canApprove ? <button type="button" className="button button-small button-primary" onClick={() => setProblem(changeCommercial((s, act) => checkProof(s, o.id, b.id, last.n, act)))}>Show proof {last.n} to the sponsor</button> : null}
            <form className="entry-row" onSubmit={(e) => { e.preventDefault(); const no = changeCommercial((s, act) => addProof(s, o.id, b.id, link, act)); setProblem(no); if (!no) setLink(""); }}><TextField label="Link to a photo or post" placeholder="https://" value={link} onChange={setLink} /><button className="button button-small">Add proof</button></form>
            <div className="entry-row">
              <DateField label="Deliver by" value={b.due} onSave={(due) => setProblem(changeCommercial((s, act) => editBenefit(s, o.id, b.id, { due, ownerId: b.ownerId }, act)))} />
              <SelectField label="Who delivers" value={b.ownerId} options={OPTIONS.people} onChange={(ownerId) => setProblem(changeCommercial((s, act) => editBenefit(s, o.id, b.id, { due: b.due, ownerId }, act)))} />
              {canApprove ? <button type="button" className="text-button" onClick={() => setWaiving(true)}>Agree something else</button> : null}
            </div>
          </>
        ) : null}
        <Problem text={problem} />
      </div>
      {waiving ? <FormModal title={`Instead of: ${b.title}`} saveLabel="Save the agreement" initial={{ text: "" }} onClose={() => setWaiving(false)} onSave={(r) => changeCommercial((s, act) => waiveBenefit(s, o.id, b.id, r.text, act))}>{(r, set) => <><p>Use this when the sponsor agreed to something else, or to nothing. The place becomes free.</p><Area label="What was agreed. The sponsor reads this." value={r.text} onChange={(t) => set({ text: t })} /></>}</FormModal> : null}
    </details>
  );
}

function SponsorPreview({ s, o, live }: { s: Commercial; o: Opportunity; live: boolean }) {
  const seen = sponsorView(s, o);
  return (
    <div className="outside">
      <p className="quiet">Preview for staff. Anything you answer here is recorded as sent by {seen.company}.</p>
      <h3>{seen.company}</h3><p>Your FoN contact: {seen.contact}</p>
      <Benefits seen={seen} id={o.id} live={live} />
    </div>
  );
}

/** Draws only what `sponsorView` returns. Used here and in the external portal. */
export function Benefits({ seen, id, live }: { seen: Pick<ReturnType<typeof sponsorView>, "benefits">; id: string; live: boolean }) {
  const [asking, setAsking] = useState("");
  const [problem, setProblem] = useState("");
  return (
    <>
      <ul className="rows">{seen.benefits.map((b) => {
        const last = b.proofs.at(-1);
        const answer = (kind: "accepted" | "changes", note: string) => changeCommercial((x, act) => answerProof(x, id, b.id, last!.n, kind, note, act), PARTY);
        return (
          <li key={b.id}>
            <div><b>{b.quantity} × {b.title}</b><small>{b.instead ? `Agreed instead: ${b.instead}` : b.done ? "Delivered and accepted" : last ? (last.answer === "changes" ? `You asked: ${last.note}` : "Please look at the proof") : <DueText due={b.due} />}</small>{last ? <FileLink link={last.link}>Open proof {last.n}</FileLink> : null}</div>
            {live && !b.done && last && !last.answer ? <span className="inline-actions"><button type="button" className="button button-small" onClick={() => setProblem(answer("accepted", ""))}>Accept</button><button type="button" className="text-button" onClick={() => setAsking(b.id)}>Ask for a change</button></span> : null}
            {asking === b.id ? <FormModal title={`Change to ${b.title}`} saveLabel="Send" initial={{ note: "" }} onClose={() => setAsking("")} onSave={(r) => answer("changes", r.note)}>{(r, set) => <Area label="What should change" value={r.note} onChange={(note) => set({ note })} />}</FormModal> : null}
          </li>
        );
      })}</ul>
      <Problem text={problem} />
    </>
  );
}
