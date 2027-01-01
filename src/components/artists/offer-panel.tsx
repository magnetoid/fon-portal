"use client";

import { useState } from "react";
import { agree, emptyTerms, issue, letterValues, MONEY, paperOf, payments, money as amount, saveDraft, signerOf, type Booking, type Status, type Terms } from "@/data/artists";
import { changeArtists, changeArtistsAndCases } from "@/data/artists-store";
import { templatesFor } from "@/data/setup";
import { fillIn } from "@/data/settings";
import { useScopes, useSetup } from "@/data/setup-store";
import { formatDate, personName, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { Sheet } from "../setup/documents-view";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { Area, TermList } from "./parts";

const ANSWER = { accepted: "Accepted", declined: "Declined", countered: "Answered with a counteroffer", replaced: "No longer valid" };

function Signed({ b, n }: { b: Booking; n: number }) {
  const s = signerOf(b, n);
  return s ? <p>Accepted by <b>{s.name}</b>{s.role ? `, ${s.role}` : ""}, <When at={s.at} /></p> : null;
}

/** The draft, the version that counts now, and every version before it. */
export function OfferPanel({ b, status, canEdit, money }: { b: Booking; status: Status; canEdit: boolean; money: boolean }) {
  const today = useToday();
  const { templates, stationery } = useSetup();
  const scopes = useScopes();
  const [writing, setWriting] = useState(false);
  const [templateId, setTemplateId] = useState("");
  const [problem, setProblem] = useState("");
  const last = b.offers.at(-1);
  const mayWrite = canEdit && money && !b.ended && b.dealN === null;
  const kinds = templatesFor(templates, b.scope).filter((t) => t.type === "Artist offer");
  const template = kinds.find((t) => t.id === templateId) ?? kinds[0];
  const letter = b.draft && template ? fillIn(template.body, letterValues(b, b.draft, scopeLabel(scopes, b.scope))) : "";
  const start: Terms = b.draft ?? last?.terms ?? emptyTerms();
  const confirmable = last && last.answer !== "replaced" && (status === "counter" || status === "answered");
  const plan = payments(b);
  return (
    <>
      <section className="panel" aria-label="Offer">
        <header>
          <div><h2>Offer</h2><p>{last ? `${b.offers.length} ${b.offers.length === 1 ? "version" : "versions"}. An offer books nobody until the terms are confirmed.` : "No offer yet."}</p></div>
          {mayWrite ? (
            <div className="inline-actions">
              <button type="button" className={confirmable || b.draft ? "button button-small" : "button button-small button-primary"} onClick={() => setWriting(true)}>{b.draft ? "Edit draft" : last ? "Prepare a new version" : "Prepare an offer"}</button>
              {confirmable ? <button type="button" className="button button-small button-primary" onClick={() => setProblem(changeArtistsAndCases((s, cases, act) => agree(s, cases, b.id, last.n, act)))}>{status === "counter" ? `Agree to version ${last.n}` : "Confirm the terms"}</button> : null}
            </div>
          ) : null}
        </header>
        {!money ? <p className="quiet stacked">Fees, payments and letters are hidden, because your role cannot see financial details.</p> : null}
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        {money && b.draft ? (
          <div className="draft">
            <h3>Draft of version {b.offers.length + 1}</h3>
            <div className="split">
              <TermList terms={b.draft} before={last?.terms} money />
              {letter ? <Sheet stationery={stationery} body={letter} /> : <p className="quiet">Setup has no template for an artist offer.</p>}
            </div>
            {mayWrite ? (
              <div className="entry-row">
                {kinds.length > 1 ? <SelectField label="Template" value={template.id} options={kinds.map((t) => ({ id: t.id, label: t.name }))} onChange={setTemplateId} /> : null}
                <button type="button" className="button button-primary" onClick={() => setProblem(changeArtists((s, act) => issue(s, b.id, b.offers.length, letter, today, act, stationery)))}>Send version {b.offers.length + 1}</button>
              </div>
            ) : null}
          </div>
        ) : null}
        {b.offers.toReversed().map((o, i) => (
          // The reader may open a version before the page has finished loading.
          <details key={o.n} className="case-item" open={i === 0 || undefined} suppressHydrationWarning>
            <summary><b>Version {o.n}</b><span className="quiet">{o.from === "fon" ? `From FoN, ${personName(o.by)}` : `From ${b.agency || b.artist}`} <When at={o.at} /></span><span className="badge">{b.dealN === o.n ? "Agreed" : o.answer ? ANSWER[o.answer] : o.from === "them" ? "Waiting for FoN" : "Waiting for an answer"}</span></summary>
            <div>
              {money && o.comment ? <p>“{o.comment}”</p> : null}
              <Signed b={b} n={o.n} />
              <TermList terms={o.terms} before={b.offers.find((x) => x.n === o.n - 1)?.terms} money={money} />
              {money && o.letter ? <Sheet stationery={paperOf(b.offers, o.n) ?? stationery} body={o.letter} /> : null}
            </div>
          </details>
        ))}
      </section>
      {money && plan.length ? (
        <section className="panel" aria-label="Payments">
          <h2>Payments</h2><p>Read from the agreed terms. Nothing is paid from here.</p>
          <ul className="rows">{plan.map((p) => <li key={p.label}><div><b>{p.label}</b><small>{p.due ? `Due ${formatDate(p.due)} ${p.due.slice(0, 4)}` : ""}</small></div><b>{amount(p.amount, p.currency)}</b></li>)}</ul>
        </section>
      ) : null}
      {writing ? (
        <FormModal title={`Offer for ${b.artist}`} initial={start} saveLabel="Save draft" onClose={() => setWriting(false)} onSave={(t) => changeArtists((s) => saveDraft(s, b.id, t))}>
          {(t, set) => (
            <>
              <div className="record-fields two">
                <NumberField label="Fee" min={0} value={t.fee} onChange={(fee) => set({ fee })} />
                <SelectField label="Currency" value={t.currency} options={MONEY} onChange={(currency) => set({ currency })} />
                <NumberField label="Deposit" min={0} value={t.deposit} onChange={(deposit) => set({ deposit: deposit ?? 0 })} />
                <DateField label="Deposit due" value={t.depositDue} onSave={(depositDue) => set({ depositDue })} />
                <DateField label="Balance due" value={t.balanceDue} onSave={(balanceDue) => set({ balanceDue })} />
                <DateField label="Answer by" value={t.expires} onSave={(expires) => set({ expires })} />
                <DateField label="Announce from" value={t.announceFrom} onSave={(announceFrom) => set({ announceFrom })} />
                <TextField label="Tax" value={t.tax} onChange={(tax) => set({ tax })} />
              </div>
              <Area label="Billing" value={t.billing} onChange={(billing) => set({ billing })} />
              <Area label="Travel and rooms" value={t.travel} onChange={(travel) => set({ travel })} />
              <Area label="Included" value={t.inclusions} onChange={(inclusions) => set({ inclusions })} />
              <Area label="Exclusivity" value={t.exclusivity} onChange={(exclusivity) => set({ exclusivity })} />
              <Area label="Photo and recording" value={t.capture} onChange={(capture) => set({ capture })} />
            </>
          )}
        </FormModal>
      ) : null}
    </>
  );
}
