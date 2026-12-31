"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { money } from "@/data/artists";
import { flagBlock, PARTY, say, submit } from "@/data/cases";
import { changeCase } from "@/data/cases-store";
import { isStaff } from "@/data/dashboard";
import { PER } from "@/data/hiring";
import { accessesOf, activate, confirmRead, portalView, roleLabel, saveDraft, type Draft, type PortalView } from "@/data/portal";
import { changePortal, sendApplication, usePortalData } from "@/data/portal-store";
import { useNow } from "@/data/production-store";
import { addVendorDocument } from "@/data/purchases";
import { changePurchasing } from "@/data/purchases-store";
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
import { dateText, FileLink, Problem } from "../purchases/parts";
import { SupplierSide } from "../purchases/supplier-preview";
import { PrintButton } from "../print-button";
import { FormModal } from "../settings/form-modal";
import { DateField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { useGuest } from "./guest";
import { TabRow } from "../tab-row";

type Data = ReturnType<typeof usePortalData>;
type Confirm = (key: string) => string;
const portalHref = (id: string) => `/portal?open=${id}`;
/** Times on site stay in the time of the site, wherever the reader is. */
const onSite = (start: string, end: string, zone: string) => `${formatDate(start.slice(0, 10))}, ${start.slice(11)}–${end.slice(11)} (${zone.split("/").at(-1)!.replaceAll("_", " ")} time)`;

/** Draws only what `portalView` returns. When the database exists, that function runs on the server. */
export function PortalScreen() {
  const query = useSearchParams();
  const { roleId, setRoleId, setGuestId } = useWorkspace();
  const { guest } = useGuest();
  const d = usePortalData();
  const today = useToday();
  const now = useNow();
  const asked = query.get("open") ?? "";
  if (isStaff(roleId)) {
    const access = d.portal.accesses.find((a) => a.id === asked && !a.ended);
    const contact = d.portal.contacts.find((c) => c.id === access?.contactId);
    return (
      <div className="notice">
        <h1>Portal</h1>
        <p>This is the page for people outside FoN. Choose whose portal you want to see.</p>
        {access && contact ? <button type="button" className="button button-primary" onClick={() => { setRoleId(access.role); setGuestId(contact.id); }}>Preview as {contact.name}</button> : null}
        <Link href="/outside-access" className="button">Outside access</Link>
      </div>
    );
  }
  if (!guest) return <div className="notice"><h1>Portal</h1><p>Nobody has access with this role yet.</p></div>;
  const places = accessesOf(d, guest.id, today);
  const active = places.filter((p) => p.state === "active");
  const waiting = places.filter((p) => p.state === "invited" || p.state === "expired");
  const invitation = waiting.find((p) => p.id === asked);
  const id = asked || (active.find((p) => p.role === roleId) ?? active[0])?.id || "";
  const view = invitation ? null : portalView(d, id, guest.id, today, now ? new Date(now).toISOString() : "");
  return (
    <div className="work portal">
      {active.length > 1 ? <TabRow className="people-nav" label="My events">{active.map((p) => <Link key={p.id} href={portalHref(p.id)} aria-current={p.id === view?.id ? "page" : undefined} onClick={() => setRoleId(p.role)}>{p.episode} · {roleLabel(p.role)}{p.title === guest.name || active.filter((x) => x.episode === p.episode && x.role === p.role).length < 2 ? "" : ` · ${p.title}`}</Link>)}</TabRow> : null}
      {waiting.map((p) => <Invitation key={p.id} d={d} place={p} n={p.id === asked && query.has("invitation") ? Number(query.get("invitation")) : p.n} today={today} />)}
      {view ? <PortalPage key={view.id} d={d} view={view} contactId={guest.id} today={today} />
        : asked && !invitation ? <div className="notice"><h1>You do not have access to this</h1><p>It does not exist, or it is not yours. Ask your FoN contact if you expected to see it.</p><Link href="/portal" className="button">My portal</Link></div>
        : !waiting.length ? <div className="notice"><h1>Welcome</h1><p>Nothing is open for you right now.</p></div> : null}
      <p className="sample-note">Preview as {guest.name}. Sample data in this browser only. Real sign-in comes with the database.</p>
    </div>
  );
}

function Invitation({ d, place, n, today }: { d: Data; place: ReturnType<typeof accessesOf>[number]; n: number; today: string }) {
  const [problem, setProblem] = useState("");
  return (
    <section className="panel" aria-label="Invitation">
      <h2>You are invited</h2>
      <p className="stacked">{place.title}, {roleLabel(place.role)} at {place.episode}. Your FoN contact is {place.contact}.</p>
      {place.state === "expired" ? <p className="returned">This invitation ended on {dateText(place.until)}. Ask {place.contact} for a new one.</p>
        : <><p className="quiet">It works once, until {dateText(place.until)}.</p><div className="inline-actions"><button type="button" className="button button-primary" onClick={() => setProblem(changePortal(d, (x, act) => activate(x.portal, place.id, n, today, act), PARTY))}>Accept the invitation</button></div></>}
      <Problem text={problem} />
    </section>
  );
}

const Panel = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => <section id={id} className="panel outside" aria-label={title}><h2>{title}</h2>{children}</section>;

function PortalPage({ d, view, contactId, today }: { d: Data; view: PortalView; contactId: string; today: string }) {
  const { event, work, arrival, candidate, supplier, artist, scope, sponsor } = view;
  const [problem, setProblem] = useState("");
  const confirm: Confirm = (key) => changePortal(d, (x, act) => confirmRead(x, view.id, key, act), PARTY);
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
            {candidate.shifts.length ? <Shifts list={candidate.shifts} /> : null}
            <Payments list={candidate.paid} />
          </>
        ) : null}
        {supplier ? (
          <>
            {supplier.list.map((p) => <section key={p.id} id={p.id} className="panel outside" aria-label={p.seen.title}><SupplierSide seen={p.seen} purchaseId={p.id} vendorId={supplier.vendorId} today={today} canEdit={!view.closed} /></section>)}
            <PapersPanel vendorId={supplier.vendorId} papers={supplier.papers} today={today} open={!view.closed} />
            <Payments list={supplier.payments} />
          </>
        ) : null}
        {artist ? (
          <>
            {artist.money ? <Panel id="offer" title="Offer"><p>{artist.code}{artist.set ? ` · ${artist.set}` : ""}</p><Moved from={artist.moved} /><fieldset className="plain" disabled={view.closed}>{artist.offer ? <OfferAnswer key={artist.offer.n} id={artist.id} offer={artist.offer} /> : <p className="quiet">Nothing yet.</p>}</fieldset></Panel> : null}
            {artist.sheet ? <Panel id="sheet" title={`Day sheet, version ${artist.sheet.n}`}><p className="day-sheet">{artist.sheet.text}</p><p className="stacked"><PrintButton about={view.event.name} /></p>{view.closed ? null : <ReadIt what="this day sheet" at={artist.sheet.confirmed} onConfirm={() => confirm(artist.sheet!.key)} />}</Panel> : null}
            {artist.press ? <Panel id="approvals" title="For your approval"><fieldset className="plain" disabled={view.closed}>{artist.approvals.length ? artist.approvals.map((a) => <ApprovalAnswer key={`${a.id} ${a.n}`} a={a} />) : <p className="quiet">Nothing right now.</p>}</fieldset></Panel> : null}
            <Payments list={artist.paid} />
          </>
        ) : null}
        {sponsor ? <Panel id="benefits" title="What you get"><Benefits seen={sponsor} id={sponsor.id} live={!view.closed} /></Panel> : null}
        {work ? <Panel id="work" title="Files and messages"><p>{work.code} · {work.stage}</p><WorkSide view={work} /></Panel> : null}
        {scope?.agreement ? <Panel id="scope" title={`Agreed scope, version ${scope.agreement.n}`}><Terms v={scope.agreement} money /></Panel> : null}
        {scope?.annex ? <Panel id="annex" title="Your part of the work"><AnnexCopy a={scope.annex} place={view.event.name} staff={false} /></Panel> : null}
        {scope?.times.length ? <Panel id="times" title="Days on site"><ul className="rows">{scope.times.map((t) => <li key={t.id}><div><b>{t.what}</b><small>{t.stage}</small></div><span>{onSite(t.start, t.end, t.zone)}</span></li>)}</ul></Panel> : null}
        {candidate?.jobs.length ? <Jobs d={d} accessId={view.id} contactId={contactId} jobs={candidate.jobs} person={candidate} today={today} /> : null}
      </div>
    </>
  );
}

function WorkSide({ view }: { view: NonNullable<PortalView["work"]> }) {
  const id = view.id;
  return <Outside view={view} talks={view.talks} onSend={(itemId) => (seen, input) => changeCase(id, (c, act) => submit(c, itemId, seen, input, act), PARTY)} onSay={(text) => changeCase(id, (c, act) => say(c, "messages", text, act), PARTY)} onStuck={(itemId, text) => changeCase(id, (c, act) => flagBlock(c, itemId, text, act), PARTY)} />;
}

function ReadIt({ what, at, onConfirm }: { what: string; at: string; onConfirm: () => string }) {
  const [problem, setProblem] = useState("");
  return at ? <p className="quiet stacked">You confirmed this on <When at={at} />.</p> : <div className="stacked"><button type="button" className="button button-small button-primary" onClick={() => setProblem(onConfirm())}>I have read {what}</button><Problem text={problem} /></div>;
}

function Payments({ list }: { list: { id: string; date: string; amount: number; currency: string; order?: string }[] }) {
  if (!list.length) return null;
  return <Panel id="payments" title="Payments to you"><ul className="rows">{list.map((p) => <li key={p.id}><div><b>{money(p.amount, p.currency)}</b><small>{p.amount < 0 ? "Taken back" : "Sent"} {dateText(p.date)}{p.order ? ` · Order ${p.order}` : ""}</small></div></li>)}</ul></Panel>;
}

const HOURS = { submitted: ["FoN is checking", "review"], approved: ["Approved", "done"], returned: ["Please correct", "blocked"] } as const;
function Shifts({ list }: { list: NonNullable<PortalView["candidate"]>["shifts"] }) {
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
      {editing ? <HoursForm shift={editing} x={editing.hours} by={PARTY} onClose={() => setEditing(null)} /> : null}
    </Panel>
  );
}

function PapersPanel({ vendorId, papers, today, open }: { vendorId: string; papers: NonNullable<PortalView["supplier"]>["papers"]; today: string; open: boolean }) {
  const [adding, setAdding] = useState(false);
  return (
    <Panel id="papers" title="Your documents">
      {papers.length ? <ul className="rows">{papers.map((x) => <li key={x.id}><div><FileLink link={x.link}><b>{x.title}</b></FileLink><small>{x.until ? `Valid until ${dateText(x.until)}` : "No end date"}</small>{x.note ? <small className="loss">{x.note}</small> : null}</div>{x.state === "checked" ? <span className="badge badge-done">Checked</span> : x.state === "returned" ? <span className="badge badge-blocked">Send a new one</span> : null}{x.until && today && x.until < today ? <span className="badge badge-blocked">Expired</span> : null}</li>)}</ul> : <p className="quiet stacked">None yet.</p>}
      {open ? <div className="inline-actions"><button type="button" className="button button-small" onClick={() => setAdding(true)}>Add a document</button></div> : null}
      {adding ? (
        <FormModal title="Add a document" initial={{ title: "", link: "", until: null as string | null }} onClose={() => setAdding(false)} onSave={(r) => changePurchasing((s) => addVendorDocument(s, vendorId, r), PARTY)}>
          {(r, set) => <div className="record-fields two"><TextField label="Name" placeholder="Liability insurance" value={r.title} onChange={(title) => set({ title })} /><TextField label="Link" type="url" value={r.link} onChange={(link) => set({ link })} /><DateField label="Valid until" value={r.until} onSave={(until) => set({ until })} /></div>}
        </FormModal>
      ) : null}
    </Panel>
  );
}

type Job = NonNullable<PortalView["candidate"]>["jobs"][number];
function Jobs({ d, accessId, contactId, jobs, person, today }: { d: Data; accessId: string; contactId: string; jobs: Job[]; person: { name: string; email: string; phone: string }; today: string }) {
  return (
    <Panel id="jobs" title="Other open roles">
      {jobs.map(({ id, job, draft }) => (
        <details key={id} className="case-item" open={!!draft || undefined}>
          <summary><b>{job.title}</b><span className="quiet">{job.location}</span>{draft ? <span className="badge">Draft</span> : null}{job.closes ? <DueText due={job.closes} /> : null}</summary>
          <div>
            <p>{job.description}</p>
            {job.requirements ? <p>What you need: {job.requirements}</p> : null}
            {job.fee ? <p>{money(job.fee, "EUR")} {PER.find((p) => p.id === job.per)!.label}</p> : null}
            <Apply d={d} accessId={accessId} draft={draft ?? { contactId, vacancyId: id, phone: person.phone, availability: "", experience: "", portfolio: "", answers: job.questions.map(() => "") }} questions={job.questions} person={person} today={today} />
          </div>
        </details>
      ))}
    </Panel>
  );
}
/** Saved with every letter, so a half-written application is still here the next time. */
function Apply({ d, accessId, draft, questions, person, today }: { d: Data; accessId: string; draft: Draft; questions: string[]; person: { name: string; email: string }; today: string }) {
  const [problem, setProblem] = useState("");
  const set = (change: Partial<Draft>) => changePortal(d, (x) => saveDraft(x.portal, { ...draft, ...change }), PARTY);
  return (
    <form className="send-form" noValidate onSubmit={(e) => { e.preventDefault(); setProblem(sendApplication(accessId, draft, today)); }}>
      <p>You apply as {person.name}, {person.email}.</p>
      <div className="record-fields two">
        <TextField label="Phone" type="tel" value={draft.phone} onChange={(phone) => set({ phone })} />
        <TextField label="Portfolio link" placeholder="https://" value={draft.portfolio} onChange={(portfolio) => set({ portfolio })} />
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
