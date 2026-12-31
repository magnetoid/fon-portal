"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { money as amount } from "@/data/artists";
import { accountOf, addProposal, CHECKS, freePlaces, holdPlaces, isOpen, liveHold, placementName, reviewProposal, sendProposal, stockOf, WHEN, win, type Commercial, type Opportunity, type Payment, type Proposal } from "@/data/commercial";
import { changeCommercial, changeCommercialAndCases } from "@/data/commercial-store";
import { addDays, formatDate, personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { amountText, CommercialPage, Places, ProposalBadge, salesHref, StageBadge, useCommercialData } from "./parts";

export function ProposalsScreen() {
  const d = useCommercialData("Sponsorship proposals");
  const asked = useSearchParams().get("opportunity");
  const [chosen, setChosen] = useState("");
  const { s } = d;
  const readable = s.opportunities.filter((o) => (o.id === asked ? d.can(o.scope, "read") : d.visible(o)));
  const list = readable.filter((o) => (asked ? o.id === asked : o.proposals.length || o.id === chosen));
  const without = readable.filter((o) => !o.proposals.length && isOpen(o) && d.can(o.scope, "edit") && o.id !== chosen);
  return (
    <CommercialPage title="Sponsorship proposals" needs="Sponsorship proposals" note="The presentation is made in Figma. Here is every version, who checked it and who received it.">
      {asked ? <p className="record-path"><Link href="/proposals">All proposals</Link></p> : without.length ? <div className="view-options"><SelectField label="Start a proposal for" value="" empty="Choose an opportunity" options={without.map((o) => ({ id: o.id, label: `${accountOf(s, o).name}, ${o.title}` }))} onChange={setChosen} /></div> : null}
      {list.length ? list.toReversed().map((o) => <ProposalPanel key={o.id} s={s} o={o} today={d.today} place={scopeLabel(d.scopes, o.scope)} canEdit={d.can(o.scope, "edit")} canApprove={d.can(o.scope, "approve")} money={d.can(o.scope, "finance")} sales={d.may("Sponsor pipeline", o.scope, "read")} />)
        : <p className="empty">{asked ? "This opportunity does not exist here, or your role cannot open it." : "No proposals here yet."}</p>}
    </CommercialPage>
  );
}

type Shared = { s: Commercial; o: Opportunity; today: string };
function ProposalPanel({ s, o, today, place, canEdit, canApprove, money, sales }: Shared & { place: string; canEdit: boolean; canApprove: boolean; money: boolean; sales: boolean }) {
  const [form, setForm] = useState<"new" | "review" | "return" | "send" | "hold" | "win" | null>(null);
  const [problem, setProblem] = useState("");
  const a = accountOf(s, o);
  const last = o.proposals.at(-1);
  const live = isOpen(o);
  const running = live && o.stage !== "paused";
  const hold = liveHold(o, today);
  const close = () => setForm(null);
  const button = (id: typeof form, label: string, primary = false) => <button type="button" className={`button button-small${primary ? " button-primary" : ""}`} onClick={() => setForm(id)}>{label}</button>;
  return (
    <section className="panel setup" aria-label={a.name}>
      <header><div><h2>{sales ? <Link href={salesHref(o.id)}>{a.name}</Link> : a.name}</h2><p>{o.code} · {o.title} · {place}</p></div><StageBadge stage={o.stage} /></header>
      {live ? (
        <div className="inline-actions wrap">
          {last && !last.review && canApprove ? <>{button("review", `Review version ${last.n}`, true)}{button("return", "Ask for changes")}</> : null}
          {running && last?.review?.ok && canEdit ? button("send", last.sent.length ? "Record another recipient" : "Record as sent", !last.sent.length) : null}
          {running && last?.sent.length && canApprove && money ? button("win", "The sponsor accepted", true) : null}
          {running && last && canEdit ? button("hold", hold ? "Change the hold" : "Hold the places") : null}
          {hold && canEdit ? <button type="button" className="text-button" onClick={() => setProblem(changeCommercial((x, act) => freePlaces(x, o.id, act)))}>Free the places</button> : null}
          {canEdit && money ? button("new", last ? "Add a new version" : "Add the first version", !last) : null}
        </div>
      ) : null}
      <Problem text={problem} />
      {hold ? <p className="stacked">Places are held until {formatDate(hold.until)}.</p> : null}
      {o.proposals.toReversed().map((p) => (
        <div key={p.n} className="revision">
          <p><b>Version {p.n}</b> <ProposalBadge o={o} p={p} /> <span className="quiet">{personName(p.by)}, <When at={p.at} /></span></p>
          <Places s={s} lines={p.lines} />
          <p>{money ? amountText(p, o.currency) : <span className="quiet">Amounts are hidden for your role</span>} · {p.validUntil ? `valid until ${dateText(p.validUntil)}` : "no end date"} · <FileLink link={p.link}>Open the presentation</FileLink></p>
          {p.review ? <p className={p.review.ok ? "quiet" : "returned"}>{p.review.ok ? "Checked and approved" : "Changes asked"} by {personName(p.review.by)}{p.review.note ? `: ${p.review.note}` : ""} · <When at={p.review.at} /></p> : null}
          {p.review?.checks?.length ? <p className="quiet">Looked at: {p.review.checks.join("; ")}</p> : null}
          {p.sent.map((x) => <p key={x.to} className="quiet">Sent to {x.to}, recorded by {personName(x.by)} <When at={x.at} /></p>)}
        </div>
      ))}
      {form === "new" ? <VersionForm s={s} o={o} today={today} onClose={close} /> : null}
      {form === "win" && last ? <WinForm s={s} o={o} p={last} today={today} onClose={close} /> : null}
      {form === "review" && last ? (
        <FormModal title={`Review version ${last.n}`} saveLabel="Approve this version" initial={{ checks: [] as string[] }} onClose={close} onSave={(r) => changeCommercial((x, act) => reviewProposal(x, o.id, last.n, true, r.checks, "", act))}>
          {(r, set) => <><p><FileLink link={last.link}>Open the presentation</FileLink></p><fieldset className="checks"><legend>Checked in the presentation</legend>{CHECKS.map((c) => <label key={c} className="check"><input type="checkbox" checked={r.checks.includes(c)} onChange={(e) => set({ checks: e.target.checked ? [...r.checks, c] : r.checks.filter((x) => x !== c) })} />{c}</label>)}</fieldset></>}
        </FormModal>
      ) : null}
      {form === "return" && last ? <FormModal title={`Ask for changes to version ${last.n}`} saveLabel="Ask for changes" initial={{ note: "" }} onClose={close} onSave={(r) => changeCommercial((x, act) => reviewProposal(x, o.id, last.n, false, [], r.note, act))}>{(r, set) => <Area label="What should change" value={r.note} onChange={(note) => set({ note })} />}</FormModal> : null}
      {form === "send" && last ? <FormModal title={`Version ${last.n} was sent`} saveLabel="Record" initial={{ to: last.sent.length ? "" : a.email }} onClose={close} onSave={(r) => changeCommercial((x, act) => sendProposal(x, o.id, last.n, r.to, today, act))}>{(r, set) => <><p>The portal sends nothing yet. Send it yourself, then record who got it.</p><TextField label="Email of the person who got it" type="email" value={r.to} onChange={(to) => set({ to })} /></>}</FormModal> : null}
      {form === "hold" && last ? <FormModal title="Hold the places" saveLabel="Hold" initial={{ until: hold?.until ?? (today ? addDays(today, 14) : null) }} onClose={close} onSave={(r) => changeCommercial((x, act) => holdPlaces(x, o.id, r.until, today, act))}>{(r, set) => <><p>Nobody else can hold or sell these until then:</p><Places s={s} lines={last.lines} /><DateField label="Until" value={r.until} onSave={(until) => set({ until })} /></>}</FormModal> : null}
    </section>
  );
}

function VersionForm({ s, o, today, onClose }: Shared & { onClose: () => void }) {
  const last = o.proposals.at(-1);
  const seen = o.proposals.length;
  const places = s.placements.filter((p) => p.scope === o.scope);
  return (
    <FormModal title={`${accountOf(s, o).name}, version ${seen + 1}`} saveLabel="Add for review" onClose={onClose} onSave={(r) => changeCommercial((x, act) => addProposal(x, o.id, seen, { ...r, cash: r.cash ?? 0, contra: r.contra ?? 0, inKind: r.inKind ?? 0 }, act))}
      initial={{ link: "", lines: last?.lines ?? [], cash: last?.cash ?? null as number | null, contra: last?.contra ?? null as number | null, inKind: last?.inKind ?? null as number | null, validUntil: null as string | null }}>
      {(r, set) => (
        <>
          <FileField label="Link to the presentation" value={r.link} onChange={(link) => set({ link })} />
          {places.length ? (
            <fieldset className="checks stacked"><legend>What the sponsor gets</legend>{places.map((p) => {
              const left = stockOf(s, p.id, today, o.id).available;
              const quantity = r.lines.find((l) => l.placementId === p.id)?.quantity ?? null;
              return <div key={p.id} className="entry-row"><NumberField label={`${placementName(s, p.id)} (${left} free)`} min={0} value={quantity} onChange={(n) => set({ lines: [...r.lines.filter((l) => l.placementId !== p.id), ...(n ? [{ placementId: p.id, quantity: n }] : [])] })} />{(quantity ?? 0) > left ? <span className="field-error">More than there is</span> : null}</div>;
            })}</fieldset>
          ) : <p className="returned">This episode has no places to sell yet. Add them in <Link href="/fulfilment">Sponsorship fulfilment</Link>.</p>}
          <div className="record-fields two stacked">
            <NumberField label={`Cash in ${o.currency}`} min={0} value={r.cash} onChange={(cash) => set({ cash })} />
            <NumberField label={`Goods in exchange, worth in ${o.currency}`} min={0} value={r.contra} onChange={(contra) => set({ contra })} />
            <NumberField label={`Services, worth in ${o.currency}`} min={0} value={r.inKind} onChange={(inKind) => set({ inKind })} />
            <DateField label="Valid until" value={r.validUntil} onSave={(validUntil) => set({ validUntil })} />
          </div>
        </>
      )}
    </FormModal>
  );
}

function WinForm({ s, o, p, today, onClose }: Shared & { p: Proposal; onClose: () => void }) {
  type Pay = Omit<Payment, "id">;
  const half = Math.floor(p.cash / 2);
  const payments: Pay[] = p.cash ? [{ label: "First half", amount: half, when: "signed", due: null }, { label: "Second half", amount: p.cash - half, when: "delivered", due: null }] : [];
  return (
    <FormModal title={`${accountOf(s, o).name} accepted version ${p.n}`} saveLabel="Confirm the deal" initial={{ payments, due: null as string | null }} onClose={onClose} onSave={(r) => changeCommercialAndCases((x, cases, act) => win(x, cases, o.id, p.n, r, today, act))}>
      {(r, set) => {
        const change = (i: number, c: Partial<Pay>) => set({ payments: r.payments.with(i, { ...r.payments[i], ...c }) });
        return (
          <>
            <p>This opens a case for the agreement and makes one obligation for each place:</p>
            <Places s={s} lines={p.lines} />
            <DateField label="Deliver everything by" value={r.due} onSave={(due) => set({ due })} />
            <h3>Payments, {amount(p.cash, o.currency)} in all</h3>
            {r.payments.map((x, i) => (
              <div key={i} className="entry-row stacked">
                <TextField label="Payment" value={x.label} onChange={(label) => change(i, { label })} />
                <NumberField label={`Amount in ${o.currency}`} min={0} step="any" value={x.amount || null} onChange={(n) => change(i, { amount: n ?? 0 })} />
                <SelectField label="When" value={x.when} options={WHEN} onChange={(when) => change(i, { when: when as Pay["when"], due: null })} />
                {x.when === "date" ? <DateField label="Day" value={x.due} onSave={(due) => change(i, { due })} /> : null}
                <button type="button" className="text-button" onClick={() => set({ payments: r.payments.toSpliced(i, 1) })}>Remove</button>
              </div>
            ))}
            <button type="button" className="text-button" onClick={() => set({ payments: [...r.payments, { label: "", amount: 0, when: "date", due: null }] })}>Add a payment</button>
          </>
        );
      }}
    </FormModal>
  );
}
