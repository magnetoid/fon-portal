"use client";

import { useState, type ReactNode } from "react";
import { money } from "@/data/artists";
import { PER } from "@/data/hiring";
import { roleLabel, type Draft, type PortalView } from "@/data/portal";
import { after, type Answer } from "@/data/portal-actions";
import { formatDate } from "@/data/work";
import { useToday } from "@/data/work-store";
import { ApprovalAnswer, Moved, OfferAnswer } from "../artists/artist-preview";
import { Area } from "../artists/parts";
import { Outside } from "../cases/outside-preview";
import { DueText, ProgressBar, When } from "../cases/parts";
import { Benefits } from "../commercial/fulfilment";
import { Terms } from "../commercial/partners";
import { AnnexCopy } from "../commercial/worksheet";
import { CandidateSide } from "../people/hiring";
import { HoursForm } from "../people/hours-form";
import { PrintButton } from "../print-button";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { SupplierSide } from "../purchases/supplier-preview";
import { FormModal } from "../settings/form-modal";
import { DateField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { useDesk } from "./desk";

type Confirm = (key: string) => Answer;
/** Times on site stay in the time of the site, wherever the reader is. */
const onSite = (start: string, end: string, zone: string) => `${formatDate(start.slice(0, 10))}, ${start.slice(11)}–${end.slice(11)} (${zone.split("/").at(-1)!.replaceAll("_", " ")} time)`;

const Panel = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => <section id={id} className="panel outside" aria-label={title}><h2>{title}</h2>{children}</section>;

/** One piece of work for one person outside. Draws only what `portalView` returns, and sends every answer to the desk. */
export function PortalPage({ view }: { view: PortalView }) {
  const { send } = useDesk();
  const { event, work, arrival, candidate, supplier, artist, scope, sponsor } = view;
  const [problem, setProblem] = useState("");
  const confirm: Confirm = (key) => send("read", view.id, { key });
  const place = [event.name, event.city, event.date ? dateText(event.date) : "Date to confirm"].filter(Boolean).join(" · ");
  return (
    <>
      <div className="page-heading"><div><h1>{view.title}</h1><p>{roleLabel(view.role)} · {place}</p><p>Your FoN contact: {view.contact}</p></div>{work?.progress ? <ProgressBar {...work.progress} /> : null}</div>
      {view.parts.length ? <p className="quiet stacked">You see these parts: {view.parts.join(", ")}.</p> : null}
      <div className="setup">
        {view.closed ? <section className="panel" aria-label="Finished"><h2>This work is finished</h2><p>You can still read what was agreed and sent.</p></section> : (
          <section className="panel outside" aria-label="Next for you">
            <h2>Next for you</h2>
            {view.todo.length ? <ul className="next-steps stacked">{view.todo.map((t) => <li key={t.id}><a href={`#${t.place}`}><b>{t.text}</b></a><DueText due={t.due} /></li>)}</ul> : <p className="stacked">Nothing is waiting for you.</p>}
          </section>
        )}
        {event.venue ? <Panel id="venue" title="Venue and people"><dl className="terms"><div><dt>Venue</dt><dd>{event.venue.name || "To confirm"}</dd></div><div><dt>Contact at the venue</dt><dd>{event.venue.contact || "To confirm"}</dd></div><div><dt>FoN producer</dt><dd>{event.venue.producer}</dd></div></dl></Panel> : null}
        {arrival ? (
          <Panel id="arrival" title="How to arrive">
            <p className="day-sheet">{arrival.text}</p>
            <p className="stacked"><PrintButton about={event.name} /></p>
            {arrival.plan ? <p className="stacked"><b>Venue plan, version {arrival.plan.n}.</b> {arrival.plan.text} <FileLink link={arrival.plan.link}>Open the plan</FileLink></p> : null}
            <ReadIt what="the arrival instructions" at={arrival.confirmed} onConfirm={() => confirm(arrival.key)} />
          </Panel>
        ) : null}
        {candidate ? (
          <>
            <Panel id="application" title="Your application"><CandidateSide seen={candidate.seen} id={candidate.id} money onProblem={setProblem} /><Problem text={problem} /></Panel>
            {candidate.shifts.length ? <Shifts id={candidate.id} list={candidate.shifts} /> : null}
            <Payments list={candidate.paid} />
          </>
        ) : null}
        {supplier ? (
          <>
            {supplier.list.map((p) => <section key={p.id} id={p.id} className="panel outside" aria-label={p.seen.title}><SupplierSide seen={p.seen} purchaseId={p.id} vendorId={supplier.vendorId} canEdit={!view.closed} /></section>)}
            <PapersPanel vendorId={supplier.vendorId} papers={supplier.papers} open={!view.closed} />
            <Payments list={supplier.payments} />
          </>
        ) : null}
        {artist ? (
          <>
            {artist.money ? <Panel id="offer" title="Offer"><p>{artist.code}{artist.set ? ` · ${artist.set}` : ""}</p><Moved from={artist.moved} /><fieldset className="plain" disabled={view.closed}>{artist.offer ? <OfferAnswer key={artist.offer.n} id={artist.id} offer={artist.offer} /> : <p className="quiet">Nothing yet.</p>}</fieldset></Panel> : null}
            {artist.sheet ? <Panel id="sheet" title={`Day sheet, version ${artist.sheet.n}`}><p className="day-sheet">{artist.sheet.text}</p><p className="stacked"><PrintButton about={view.event.name} /></p>{view.closed ? null : <ReadIt what="this day sheet" at={artist.sheet.confirmed} onConfirm={() => confirm(artist.sheet!.key)} />}</Panel> : null}
            {artist.press ? <Panel id="approvals" title="For your approval"><fieldset className="plain" disabled={view.closed}>{artist.approvals.length ? artist.approvals.map((a) => <ApprovalAnswer key={`${a.id} ${a.n}`} id={artist.id} a={a} />) : <p className="quiet">Nothing right now.</p>}</fieldset></Panel> : null}
            <Payments list={artist.paid} />
          </>
        ) : null}
        {sponsor ? <Panel id="benefits" title="What you get"><Benefits seen={sponsor} id={sponsor.id} live={!view.closed} /></Panel> : null}
        {work ? <Panel id="work" title="Files and messages"><p>{work.code} · {work.stage}</p><Outside id={work.id} view={work} talks={work.talks} /></Panel> : null}
        {scope?.agreement ? <Panel id="scope" title={`Agreed scope, version ${scope.agreement.n}`}><Terms v={scope.agreement} money /></Panel> : null}
        {scope?.annex ? <Panel id="annex" title="Your part of the work"><AnnexCopy a={scope.annex} place={view.event.name} staff={false} /></Panel> : null}
        {scope?.times.length ? <Panel id="times" title="Days on site"><ul className="rows">{scope.times.map((t) => <li key={t.id}><div><b>{t.what}</b><small>{t.stage}</small></div><span>{onSite(t.start, t.end, t.zone)}</span></li>)}</ul></Panel> : null}
        {candidate?.jobs.length ? <Jobs accessId={view.id} jobs={candidate.jobs} person={candidate} /> : null}
      </div>
    </>
  );
}

function ReadIt({ what, at, onConfirm }: { what: string; at: string; onConfirm: () => Answer }) {
  const [problem, setProblem] = useState("");
  return at ? <p className="quiet stacked">You confirmed this on <When at={at} />.</p> : <div className="stacked"><button type="button" className="button button-small button-primary" onClick={() => after(onConfirm(), setProblem)}>I have read {what}</button><Problem text={problem} /></div>;
}

function Payments({ list }: { list: { id: string; date: string; amount: number; currency: string; order?: string }[] }) {
  if (!list.length) return null;
  return <Panel id="payments" title="Payments to you"><ul className="rows">{list.map((p) => <li key={p.id}><div><b>{money(p.amount, p.currency)}</b><small>{p.amount < 0 ? "Taken back" : "Sent"} {dateText(p.date)}{p.order ? ` · Order ${p.order}` : ""}</small></div></li>)}</ul></Panel>;
}

const HOURS = { submitted: ["FoN is checking", "review"], approved: ["Approved", "done"], returned: ["Please correct", "blocked"] } as const;
function Shifts({ id, list }: { id: string; list: NonNullable<PortalView["candidate"]>["shifts"] }) {
  const { send } = useDesk();
  const [editing, setEditing] = useState<(typeof list)[number] | null>(null);
  return (
    <Panel id="shifts" title="Your shifts">
      <ul className="rows">{list.map((s) => (
        <li key={s.id}>
          <div><b>{s.role}</b><small>{onSite(s.start, s.end, s.zone)}{s.worksite ? ` · ${s.worksite}` : ""}</small>{s.hours ? <small>You sent {s.hours.start.slice(11)}–{s.hours.end.slice(11)}{s.hours.expenses ? `, expenses €${s.hours.expenses}` : ""}</small> : null}{s.hours?.reason ? <p className="returned">{s.hours.reason}</p> : null}</div>
          {s.hours ? <span className={`badge badge-${HOURS[s.hours.state][1]}`}>{HOURS[s.hours.state][0]}</span> : null}
          {s.begun && s.hours?.state !== "approved" ? <button type="button" className="button button-small" onClick={() => setEditing(s)}>{s.hours ? "Correct the hours" : "Enter hours"}</button> : null}
        </li>
      ))}</ul>
      {editing ? <HoursForm shift={editing} x={editing.hours} send={(input) => send("hours", id, { shiftId: editing.id, ...input })} onClose={() => setEditing(null)} /> : null}
    </Panel>
  );
}

function PapersPanel({ vendorId, papers, open }: { vendorId: string; papers: NonNullable<PortalView["supplier"]>["papers"]; open: boolean }) {
  const { send } = useDesk();
  const today = useToday();
  const [adding, setAdding] = useState(false);
  return (
    <Panel id="papers" title="Your documents">
      {papers.length ? <ul className="rows">{papers.map((x) => <li key={x.id}><div><FileLink link={x.link}><b>{x.title}</b></FileLink><small>{x.until ? `Valid until ${dateText(x.until)}` : "No end date"}</small>{x.note ? <small className="loss">{x.note}</small> : null}</div>{x.state === "checked" ? <span className="badge badge-done">Checked</span> : x.state === "returned" ? <span className="badge badge-blocked">Send a new one</span> : null}{x.until && today && x.until < today ? <span className="badge badge-blocked">Expired</span> : null}</li>)}</ul> : <p className="quiet stacked">None yet.</p>}
      {open ? <div className="inline-actions"><button type="button" className="button button-small" onClick={() => setAdding(true)}>Add a document</button></div> : null}
      {adding ? (
        <FormModal title="Add a document" initial={{ title: "", link: "", until: null as string | null }} onClose={() => setAdding(false)} onSave={(r) => send("paper", vendorId, r)}>
          {(r, set) => <div className="record-fields two"><TextField label="Name" placeholder="Liability insurance" value={r.title} onChange={(title) => set({ title })} /><FileField label="Link" value={r.link} onChange={(link) => set({ link })} /><DateField label="Valid until" value={r.until} onSave={(until) => set({ until })} /></div>}
        </FormModal>
      ) : null}
    </Panel>
  );
}

type Job = NonNullable<PortalView["candidate"]>["jobs"][number];
type Person = Pick<NonNullable<PortalView["candidate"]>, "name" | "email" | "phone" | "contactId">;
function Jobs({ accessId, jobs, person }: { accessId: string; jobs: Job[]; person: Person }) {
  return (
    <Panel id="jobs" title="Other open roles">
      {jobs.map(({ id, job, draft }) => (
        <details key={id} className="case-item" open={!!draft || undefined}>
          <summary><b>{job.title}</b><span className="quiet">{job.location}</span>{draft ? <span className="badge">Draft</span> : null}{job.closes ? <DueText due={job.closes} /> : null}</summary>
          <div>
            <p>{job.description}</p>
            {job.requirements ? <p>What you need: {job.requirements}</p> : null}
            {job.fee ? <p>{money(job.fee, "EUR")} {PER.find((p) => p.id === job.per)!.label}</p> : null}
            <Apply accessId={accessId} saved={draft ?? { contactId: person.contactId, vacancyId: id, phone: person.phone, availability: "", experience: "", portfolio: "", answers: job.questions.map(() => "") }} questions={job.questions} person={person} />
          </div>
        </details>
      ))}
    </Panel>
  );
}
/** Saved while somebody writes, so a half-written application is still here the next time. */
function Apply({ accessId, saved, questions, person }: { accessId: string; saved: Draft; questions: string[]; person: Person }) {
  const { send, keep } = useDesk();
  const [draft, setDraft] = useState(saved);
  const [problem, setProblem] = useState("");
  const set = (change: Partial<Draft>) => { const next = { ...draft, ...change }; setDraft(next); keep(next); };
  return (
    <form className="send-form" noValidate onSubmit={(e) => { e.preventDefault(); after(send("apply", accessId, { draft }), setProblem); }}>
      <p>You apply as {person.name}, {person.email}.</p>
      <div className="record-fields two">
        <TextField label="Phone" type="tel" value={draft.phone} onChange={(phone) => set({ phone })} />
        <FileField label="CV" value={draft.cv ?? ""} onChange={(cv) => set({ cv })} uploadLabel="Upload your CV" />
        <FileField label="Portfolio link" value={draft.portfolio} onChange={(portfolio) => set({ portfolio })} />
      </div>
      <TextField label="When can you work?" value={draft.availability} onChange={(availability) => set({ availability })} />
      <Area label="Experience" value={draft.experience} onChange={(experience) => set({ experience })} />
      {questions.map((q, i) => <Area key={q} label={q} rows={2} value={draft.answers[i] ?? ""} onChange={(text) => set({ answers: questions.map((_, j) => (j === i ? text : draft.answers[j] ?? "")) })} />)}
      <p className="quiet">Saved while you write. FoN sees it after you send it.</p>
      <Problem text={problem} />
      <button className="button button-small button-primary">Send the application</button>
    </form>
  );
}
