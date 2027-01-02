"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { PARTY } from "@/data/cases";
import { useCases } from "@/data/cases-store";
import { addSlot, appById, apply, book, candidateOf, candidateView, CONTRACTS, currentOffer, endEngagement, feeText, isOpen, jobSlug, makeOffer, moveTo, newVacancy, offerText, PER, placesHeld, publicJob, removeSlot, review, saveVacancy, slotOf, STAGES, vacancyOf, write, type Application, type Hiring, type Per, type Stage, type Vacancy } from "@/data/hiring";
import { changeBoth, changeHiring, useHiring, usePeopleAccess } from "@/data/people-store";
import { after } from "@/data/portal-actions";
import { linkText } from "@/data/files";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, formatDate, inEpisode, personName, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { caseHref, When } from "../cases/parts";
import { useDesk } from "../portal/desk";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { useWorkspace } from "../workspace";
import { StageBadge } from "./parts";

const roleHref = (id: string) => `/crew?view=hiring&role=${id}`;
const appHref = (a: Application) => `${roleHref(a.vacancyId)}&application=${a.id}`;
export const dates = (start: string | null, end: string | null) => (start && end ? `${formatDate(start)} to ${formatDate(end)} ${end.slice(0, 4)}` : "Dates to confirm");
const Area = ({ label, value, onChange, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) => <label className="field stacked"><span>{label}</span><textarea rows={rows} value={value} onChange={(e) => onChange(e.target.value)} /></label>;

export function NewRoleButton() {
  const { roleId, episodeId } = useWorkspace();
  const may = usePeopleAccess(roleId);
  const scopes = useScopes();
  const router = useRouter();
  const h = useHiring();
  const [open, setOpen] = useState(false);
  const mine = scopes.filter((s) => may("Crew & freelancers", s.id, "edit"));
  const first = mine.find((s) => s.id === episodeId) ?? mine.at(-1);
  if (!first) return null;
  return (
    <>
      <button type="button" className="button button-primary" onClick={() => setOpen(true)}>Request crew</button>
      {open ? <RoleForm vacancy={newVacancy(h, first.id, CURRENT_PERSON_ID)} isNew onClose={() => setOpen(false)} onSaved={(id) => router.push(roleHref(id))} /> : null}
    </>
  );
}

function RoleForm({ vacancy, isNew = false, onSaved, onClose }: { vacancy: Vacancy; isNew?: boolean; onSaved?: (id: string) => void; onClose: () => void }) {
  const { roleId } = useWorkspace();
  const may = usePeopleAccess(roleId);
  const { teams } = useSettings();
  const scopes = useScopes().filter((s) => may("Crew & freelancers", s.id, "edit"));
  return (
    <FormModal title={isNew ? "Request crew" : `Edit ${vacancy.title}`} initial={{ ...vacancy, asked: vacancy.questions.join("\n") }} saveLabel={isNew ? "Save as draft" : "Save"} onClose={onClose} onSave={({ asked, ...v }) => {
      let id = v.id;
      const failed = changeHiring((h) => {
        // Another tab may have used the number in the meantime.
        const fresh = isNew ? newVacancy(h, v.scope, v.ownerId) : v;
        id = fresh.id;
        return saveVacancy(h, { ...v, id: fresh.id, code: fresh.code, state: isNew ? "draft" : h.vacancies.find((x) => x.id === v.id)!.state, questions: asked.split("\n") });
      });
      if (failed) return failed;
      onSaved?.(id);
    }}>
      {(v, set) => {
        const money = may("Crew & freelancers", v.scope, "finance");
        return (
          <>
            <TextField label="Role" value={v.title} onChange={(title) => set({ title })} />
            <div className="record-fields stacked">
              <SelectField label="Episode" value={v.scope} options={scopes} onChange={(scope) => set({ scope })} />
              <SelectField label="Team" value={v.teamId} options={teams.map((t) => ({ id: t.id, label: t.name }))} onChange={(teamId) => set({ teamId })} />
              <NumberField label="Places" min={1} value={v.places} onChange={(places) => set({ places: places ?? 0 })} />
              <DateField label="First day" value={v.start} onSave={(start) => set({ start })} />
              <DateField label="Last day" value={v.end} onSave={(end) => set({ end })} />
              <DateField label="Applications close" value={v.closes} onSave={(closes) => set({ closes })} />
              {money ? <><NumberField label="Fee, EUR" min={0} value={v.fee} onChange={(fee) => set({ fee })} /><SelectField label="Fee is" value={v.per} options={PER} onChange={(per) => set({ per: per as Per })} /></> : null}
              <SelectField label="Contract" value={v.contract} options={CONTRACTS} onChange={(contract) => set({ contract })} />
              <TextField label="Location" value={v.location} onChange={(location) => set({ location })} />
              <SelectField label="Who decides" value={v.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
            </div>
            <Area label="Description" value={v.description} onChange={(description) => set({ description })} />
            <Area label="Requirements" rows={2} value={v.requirements} onChange={(requirements) => set({ requirements })} />
            <TextField label="Contact on the job page" value={v.contact ?? ""} onChange={(contact) => set({ contact })} />
            <Area label="Questions for applicants, one on each line" rows={2} value={v.asked} onChange={(asked) => set({ asked })} />
          </>
        );
      }}
    </FormModal>
  );
}

export function HiringView({ roleParam, applicationParam }: { roleParam: string; applicationParam: string }) {
  const h = useHiring();
  const { roleId, episodeId } = useWorkspace();
  const may = usePeopleAccess(roleId);
  const readable = h.vacancies.filter((v) => may("Crew & freelancers", v.scope, "read"));
  const v = readable.find((x) => x.id === roleParam);
  const a = v && h.applications.find((x) => x.id === applicationParam && x.vacancyId === v.id);
  // Applications hold private data and reviews, so reading them needs the right to edit.
  const canEdit = !!v && may("Crew & freelancers", v.scope, "edit");
  const money = !!v && may("Crew & freelancers", v.scope, "finance");
  if (v && a && canEdit) return <ApplicationView key={a.id} h={h} a={a} money={money} />;
  if (v) return <Role h={h} v={v} canEdit={canEdit} money={money} />;
  if (roleParam) return <p className="empty">This role does not exist here, or your role cannot open it. <Link href="/crew?view=hiring">All roles</Link></p>;
  return <Roles h={h} list={readable.filter((x) => inEpisode(x, episodeId))} />;
}

function StateOf({ v }: { v: Vacancy }) {
  const today = useToday();
  return v.state === "open" && isOpen(v, today) ? <span className="badge badge-done">Open</span> : <span className="badge">{v.state === "draft" ? "Draft" : "Closed"}</span>;
}

function Roles({ h, list }: { h: Hiring; list: Vacancy[] }) {
  const scopes = useScopes();
  if (!list.length) return <p className="empty">No roles here yet.</p>;
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Roles">
      <table className="work-table entry">
        <thead><tr>{["Role", "State", "Applications", "Places taken", "Closes", "Who decides"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
        <tbody>{list.map((v) => {
          const apps = h.applications.filter((a) => a.vacancyId === v.id);
          const fresh = apps.filter((a) => a.stage === "received").length;
          return (
            <tr key={v.id}>
              <th scope="row"><Link href={roleHref(v.id)}>{v.title}</Link><small>{v.code} · {scopeLabel(scopes, v.scope)}</small></th>
              <td><StateOf v={v} /></td><td>{apps.length}{fresh ? <small>{fresh} new</small> : null}</td><td>{placesHeld(h, v.id)} of {v.places}</td>
              <td>{v.closes ? `${formatDate(v.closes)} ${v.closes.slice(0, 4)}` : "–"}</td><td>{personName(v.ownerId)}</td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

function Role({ h, v, canEdit, money }: { h: Hiring; v: Vacancy; canEdit: boolean; money: boolean }) {
  const today = useToday();
  const [form, setForm] = useState<"edit" | "apply" | "page" | null>(null);
  const [problem, setProblem] = useState("");
  const [time, setTime] = useState("");
  const apps = h.applications.filter((a) => a.vacancyId === v.id);
  const slots = h.slots.filter((s) => s.vacancyId === v.id).toSorted((a, b) => a.at.localeCompare(b.at));
  const setState = (state: Vacancy["state"]) => setProblem(changeHiring((now) => saveVacancy(now, { ...now.vacancies.find((x) => x.id === v.id)!, state })));
  const open = isOpen(v, today);
  return (
    <div className="setup">
      <p className="record-path"><Link href="/crew?view=hiring">Hiring</Link> / {v.code}</p>
      <section className="panel" aria-label={v.title}>
        <header><div><h2>{v.title}</h2><p>{dates(v.start, v.end)}{v.location ? ` · ${v.location}` : ""} · {v.contract}{money && v.fee !== null ? ` · ${feeText(v.fee, v.per)}` : ""} · {placesHeld(h, v.id)} of {v.places} {v.places === 1 ? "place" : "places"} taken</p></div><StateOf v={v} /></header>
        {canEdit ? (
          <div className="inline-actions">
            {v.state === "open" ? <button type="button" className="button button-small" onClick={() => setState("closed")}>Close applications</button> : <button type="button" className="button button-small button-primary" onClick={() => setState("open")}>Open for applications</button>}
            <button type="button" className="button button-small" onClick={() => setForm("edit")}>Edit role</button>
            <button type="button" className="button button-small" onClick={() => setForm("page")}>Preview job page</button>
            {open ? <Link className="button button-small" href={`/website/jobs/${jobSlug(v)}`}>View on the website</Link> : null}
            {open ? <button type="button" className="button button-small" onClick={() => setForm("apply")}>Add application</button> : null}
          </div>
        ) : null}
        {v.state === "open" && !open ? <p className="quiet stacked">The closing date has passed. Change it to take more applications.</p> : null}
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      </section>
      {canEdit ? (
        <section aria-label="Applications" className="pipeline">
          {STAGES.filter((s) => ["received", "shortlist", "interview", "selected", "hired"].includes(s.id) || apps.some((a) => a.stage === s.id)).map((s) => {
            const here = apps.filter((a) => a.stage === s.id);
            return (
              <div key={s.id} className="column">
                <header><b>{s.label}</b><span>{here.length}</span></header>
                {here.map((a) => <article key={a.id} className="card"><h2><Link href={appHref(a)}>{candidateOf(h, a).name}</Link></h2><div className="card-meta"><span>{a.code}</span>{s.id === "selected" ? <OfferState a={a} /> : null}</div></article>)}
              </div>
            );
          })}
        </section>
      ) : <p className="panel">Your role can see this job, but not who applied.</p>}
      {canEdit ? (
        <section className="panel" aria-label="Interview times">
          <h2>Interview times</h2><p>People in the interview stage can pick one free time. The times below are shown in your time zone.</p>
          {slots.length ? <ul className="rows">{slots.map((s) => {
            const a = h.applications.find((x) => x.id === s.applicationId);
            return <li key={s.id}><div><b><When at={s.at} /></b></div>{a ? <Link href={appHref(a)}>{candidateOf(h, a).name}</Link> : <><span className="quiet">Free</span><button type="button" className="text-button" onClick={() => setProblem(changeHiring((now) => removeSlot(now, s.id)))}>Remove</button></>}</li>;
          })}</ul> : null}
          <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const failed = changeHiring((now, act) => addSlot(now, v.id, time ? new Date(time).toISOString() : "", act)); setProblem(failed); if (!failed) setTime(""); }}>
            <input type="datetime-local" aria-label="New interview time" value={time} onChange={(e) => setTime(e.target.value)} /><button className="button">Add time</button>
          </form>
        </section>
      ) : null}
      {form === "edit" ? <RoleForm vacancy={v} onClose={() => setForm(null)} /> : form === "apply" ? <ApplyForm v={v} onClose={() => setForm(null)} /> : form === "page" ? <JobPage v={v} onClose={() => setForm(null)} /> : null}
    </div>
  );
}
const OfferState = ({ a }: { a: Application }) => {
  const o = currentOffer(a);
  return <span>{!o ? "Needs an offer" : o.answer === "change" ? "Asked for a change" : `Offer ${o.n} sent`}</span>;
};

function JobPage({ v, onClose }: { v: Vacancy; onClose: () => void }) {
  const job = publicJob(v);
  return (
    <FormModal title={job.title} initial={{}} saveLabel="Close" onClose={onClose} onSave={() => undefined}>
      {() => (
        <>
          <p className="quiet">Preview. Visitors see this page while the role is open.</p>
          <p className="stacked">{dates(job.start, job.end)}{job.location ? ` · ${job.location}` : ""} · {job.contract}{job.fee === null ? "" : ` · ${feeText(job.fee, job.per)}`}</p>
          <p className="stacked">{job.description || "No description yet."}</p>
          {job.requirements ? <><h2 className="stacked">What you need</h2><p>{job.requirements}</p></> : null}
          {job.closes ? <p className="stacked"><b>Apply by {formatDate(job.closes)} {job.closes.slice(0, 4)}</b></p> : null}
          {job.contact ? <p className="stacked">Questions: {job.contact}</p> : null}
        </>
      )}
    </FormModal>
  );
}

function ApplyForm({ v, onClose }: { v: Vacancy; onClose: () => void }) {
  const today = useToday();
  return (
    <FormModal title={`Apply for ${v.title}`} saveLabel="Submit application" initial={{ vacancyId: v.id, name: "", email: "", phone: "", availability: "", experience: "", portfolio: "", cv: "", answers: v.questions.map(() => "") }} onClose={onClose} onSave={(input) => changeHiring((h, act) => apply(h, input, today, act), PARTY)}>
      {(r, set) => (
        <>
          <div className="record-fields two">
            <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
            <TextField label="Email" type="email" value={r.email} onChange={(email) => set({ email })} />
            <TextField label="Phone" type="tel" value={r.phone} onChange={(phone) => set({ phone })} />
            <TextField label="When can you work?" value={r.availability} onChange={(availability) => set({ availability })} />
            <FileField label="CV" value={r.cv} onChange={(cv) => set({ cv })} uploadLabel="Upload the CV" />
            <FileField label="Portfolio link" value={r.portfolio} onChange={(portfolio) => set({ portfolio })} />
          </div>
          <Area label="Experience" value={r.experience} onChange={(experience) => set({ experience })} />
          {v.questions.map((q, i) => <Area key={q} label={q} rows={2} value={r.answers[i]} onChange={(text) => set({ answers: r.answers.with(i, text) })} />)}
          <p className="quiet stacked">The same email is the same person, also for another role.</p>
        </>
      )}
    </FormModal>
  );
}

const AFTER: Partial<Record<Stage, [Stage, string][]>> = {
  received: [["shortlist", "Shortlist"], ["interview", "Invite to interview"]], shortlist: [["interview", "Invite to interview"], ["selected", "Select"]],
  interview: [["selected", "Select"]], selected: [], reserve: [["selected", "Select"], ["interview", "Invite to interview"]], declined: [["shortlist", "Consider again"]],
};
const ASIDE: [Stage, string][] = [["reserve", "Put on reserve"], ["declined", "Decline"]];

function ApplicationView({ h, a, money }: { h: Hiring; a: Application; money: boolean }) {
  const { roleId } = useWorkspace();
  const v = vacancyOf(h, a);
  const person = candidateOf(h, a);
  const c = useCases(roleId).find((x) => x.id === a.caseId);
  const slot = slotOf(h, a.id);
  const today = useToday();
  const [problem, setProblem] = useState("");
  const [form, setForm] = useState<"offer" | "end" | null>(null);
  const [note, setNote] = useState("");
  const [score, setScore] = useState("");
  const [message, setMessage] = useState("");
  const [asCandidate, setAsCandidate] = useState(false);
  const run = (change: Parameters<typeof changeHiring>[0], by?: string) => setProblem(changeHiring(change, by));
  const move = (stage: Stage) => run((now, act) => moveTo(now, a.id, stage, act));
  const offer = currentOffer(a);
  const moves = [...(AFTER[a.stage] ?? []), ...(["received", "shortlist", "interview", "selected", "reserve"].includes(a.stage) ? ASIDE.filter(([s]) => s !== a.stage) : [])];
  const others = h.applications.filter((x) => x.candidateId === a.candidateId && x.id !== a.id);
  const answers: [string, ReactNode][] = [["Can work", a.availability], ["Experience", a.experience || "–"], ...v.questions.map((q, i): [string, ReactNode] => [q, a.answers[i] ?? "–"])];
  return (
    <div className="setup">
      <p className="record-path"><Link href="/crew?view=hiring">Hiring</Link> / <Link href={roleHref(v.id)}>{v.title}</Link> / {a.code}</p>
      <section className="panel" aria-label={person.name}>
        <header><div><h2>{person.name}</h2><p><a href={`mailto:${person.email}`}>{person.email}</a>{person.phone ? ` · ${person.phone}` : ""} · applied <When at={a.at} /></p></div><StageBadge stage={a.stage} /></header>
        <div className="inline-actions wrap">
          {moves.map(([stage, label], i) => <button key={stage} type="button" className={i === 0 && !["reserve", "declined"].includes(stage) ? "button button-small button-primary" : "button button-small"} onClick={() => move(stage)}>{label}</button>)}
          {a.stage === "selected" && money ? <button type="button" className={offer && offer.answer !== "change" ? "button button-small" : "button button-small button-primary"} onClick={() => setForm("offer")}>{offer ? "Change the offer" : "Make an offer"}</button> : null}
          {a.stage === "hired" ? <>{c ? <Link className="button button-small button-primary" href={caseHref(c.id)}>Open case {c.code}</Link> : null}<button type="button" className="button button-small" onClick={() => setForm("end")}>End engagement</button></> : null}
        </div>
        {a.stage === "selected" && !money ? <p className="quiet stacked">Only a role with financial details can see or make the offer.</p> : null}
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <dl className="answers">{answers.map(([q, text]) => <div key={q}><dt>{q}</dt><dd>{text}</dd></div>)}{a.cv ? <div><dt>CV</dt><dd><a href={a.cv} target="_blank" rel="noreferrer">{linkText(a.cv)}</a></dd></div> : null}{a.portfolio ? <div><dt>Portfolio</dt><dd><a href={a.portfolio} target="_blank" rel="noreferrer">{a.portfolio}</a></dd></div> : null}</dl>
        {others.length ? <p className="quiet">Also applied: {others.map((x, i) => <span key={x.id}>{i ? ", " : ""}{vacancyOf(h, x).title} ({STAGES.find((s) => s.id === x.stage)!.label.toLowerCase()})</span>)}</p> : null}
      </section>
      <div className="split">
        <section className="panel" aria-label="Interview and offer">
          <h2>Interview</h2>
          {slot ? <p><b><When at={slot.at} /></b>, your time.</p> : <p>{a.stage === "interview" ? "No time booked yet." : "Nothing booked."}</p>}
          {a.stage === "interview" ? <SelectField label={slot ? "Move to another time" : "Book a time"} value="" empty="Pick a free time" options={h.slots.filter((s) => s.vacancyId === v.id && !s.applicationId).map((s) => ({ id: s.id, label: today ? new Date(s.at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "" }))} onChange={(id) => run((now, act) => book(now, a.id, id, act))} /> : null}
          {money && a.offers.length ? <><h3>Offers</h3>{a.offers.toReversed().map((o) => <div key={o.n} className="revision"><p><b>Version {o.n}</b> <small>{o.answer === null ? "Waiting for an answer" : o.answer === "change" ? `Asked for a change: ${o.note}` : o.answer === "replaced" ? "No longer valid" : o.answer === "accepted" ? "Accepted" : "Declined"}</small></p><p>{offerText(v.title, o)}</p></div>)}</> : null}
        </section>
        <section className="panel notes" aria-label="Reviews">
          <h2>Reviews</h2><p>Only the hiring team sees these.</p>
          <ul className="comments">{a.reviews.map((r) => <li key={r.id}><b>{personName(r.by)}</b> <When at={r.at} />{r.score === null ? null : <span className="chip">{r.score} of 5</span>}<p>{r.text}</p></li>)}</ul>
          <form className="send-form" onSubmit={(e) => { e.preventDefault(); const failed = changeHiring((now, act) => review(now, a.id, score ? Number(score) : null, note, act)); setProblem(failed); if (!failed) { setNote(""); setScore(""); } }}>
            <SelectField label="Score" value={score} empty="No score" options={[1, 2, 3, 4, 5].map((n) => ({ id: String(n), label: `${n} of 5` }))} onChange={setScore} />
            <textarea aria-label="Review" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="button" disabled={!note.trim() && !score}>Save review</button>
          </form>
        </section>
      </div>
      <section className="panel notes" aria-label="Messages with the candidate">
        <h2>Messages with {person.name}</h2><p>{person.name} reads these in their portal.</p>
        <ul className="comments">{(a.messages ?? []).map((m) => <li key={m.id}><b>{m.by === PARTY ? person.name : personName(m.by)}</b> <When at={m.at} /><p>{m.text}</p></li>)}</ul>
        <form className="send-form" onSubmit={(e) => { e.preventDefault(); const failed = changeHiring((now, act) => write(now, a.id, message, act)); setProblem(failed); if (!failed) setMessage(""); }}>
          <textarea aria-label="Message to the candidate" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
          <button className="button" disabled={!message.trim()}>Send message</button>
        </form>
      </section>
      <section className="panel" aria-label="What the candidate sees">
        <header><div><h2>What {person.name} sees</h2><p>Preview for staff. Anything you answer here is recorded as {person.name}.</p></div><button type="button" className="button button-small" aria-expanded={asCandidate} onClick={() => setAsCandidate(!asCandidate)}>{asCandidate ? "Hide" : "Show"}</button></header>
        {asCandidate ? <CandidatePreview h={h} a={a} money={money} onProblem={setProblem} /> : null}
      </section>
      <section className="panel" aria-label="History"><h2>History</h2><ul className="rows">{a.history.toReversed().map((e) => <li key={e.id}><div><b>{e.text}</b><small>{e.by === PARTY ? person.name : personName(e.by)} <When at={e.at} /></small></div>{e.notify ? <span className="quiet">Notice to {e.notify === "them" ? person.name : "FoN"} not sent</span> : null}</li>)}</ul></section>
      {form === "offer" ? (
        <FormModal title={`Offer for ${person.name}`} saveLabel={offer ? "Replace the offer" : "Make the offer"} initial={{ start: offer?.start ?? v.start ?? "", end: offer?.end ?? v.end ?? "", fee: offer?.fee ?? v.fee, per: offer?.per ?? v.per, terms: offer?.terms ?? "" }} onClose={() => setForm(null)} onSave={(r) => changeHiring((now, act) => makeOffer(now, a.id, r, act))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <DateField label="First day" value={r.start || null} onSave={(d) => set({ start: d ?? "" })} /><DateField label="Last day" value={r.end || null} onSave={(d) => set({ end: d ?? "" })} />
                <NumberField label="Fee, EUR" min={0} value={r.fee} onChange={(fee) => set({ fee })} /><SelectField label="Fee is" value={r.per} options={PER} onChange={(per) => set({ per: per as Per })} />
              </div>
              <Area label="Payment terms" rows={2} value={r.terms} onChange={(terms) => set({ terms })} />
              <p className="quiet stacked">{offer ? "The earlier version can no longer be accepted." : "One place is kept for this person until they answer."}</p>
            </>
          )}
        </FormModal>
      ) : null}
      {form === "end" ? (
        <FormModal title="End this engagement" saveLabel="End engagement" initial={{ reason: "" }} onClose={() => setForm(null)} onSave={(r) => changeBoth((now, cases, act) => endEngagement(now, cases, a.id, r.reason, act))}>
          {(r, set) => <><p>This stops the case, takes {person.name} off their shifts and frees one place. Work in other episodes stays.</p><Area label="Why it ends" value={r.reason} onChange={(reason) => set({ reason })} /></>}
        </FormModal>
      ) : null}
    </div>
  );
}

function CandidatePreview({ h, a, money, onProblem }: { h: Hiring; a: Application; money: boolean; onProblem: (text: string) => void }) {
  const [now] = useState(() => new Date().toISOString());
  return <CandidateSide seen={candidateView(h, appById(h, a.id), now)} id={a.id} money={money} onProblem={onProblem} />;
}
/** Draws only what `candidateView` returns. Used here and in the external portal. */
export function CandidateSide({ seen, id, money, onProblem }: { seen: ReturnType<typeof candidateView>; id: string; money: boolean; onProblem: (text: string) => void }) {
  const { send } = useDesk();
  const [change, setChange] = useState("");
  const [text, setText] = useState("");
  const answer = (kind: "accepted" | "declined" | "change") => after(send("offer", id, { n: seen.offer!.n, kind, change }), onProblem);
  return (
    <div className="revision">
      <p><b>{seen.job.title}</b> <span className="badge">{seen.status}</span></p><p>{seen.code} · {dates(seen.job.start, seen.job.end)}</p>
      <ol className="progress-steps" aria-label="How far your application is">{seen.steps.map((x) => <li key={x.label} className={x.state} aria-current={x.state === "now" ? "step" : undefined}>{x.label}<span className="sr-only">{x.state === "done" ? ", done" : x.state === "now" ? ", now" : ", later"}</span></li>)}</ol>
      {seen.interview ? <p>Your interview: <b><When at={seen.interview} /></b></p> : null}
      {seen.times.length ? <div className="chips">{seen.times.map((t) => <button key={t.id} type="button" className="toggle" onClick={() => after(send("book", id, { slotId: t.id }), onProblem)}><When at={t.at} /></button>)}</div> : null}
      {seen.offer ? (money ? (
        <>
          <p>{seen.offer.text}</p>
          {seen.offer.answer === null ? (
            <div className="send-form">
              <TextField label="What should change? Only if you ask for a change." value={change} onChange={setChange} />
              <div className="inline-actions"><button type="button" className="button button-small button-primary" onClick={() => answer("accepted")}>Accept offer</button><button type="button" className="button button-small" onClick={() => answer("change")}>Ask for a change</button><button type="button" className="button button-small" onClick={() => answer("declined")}>Decline</button></div>
            </div>
          ) : <p>{seen.offer.answer === "change" ? "You asked for a change." : "You answered this offer."}</p>}
        </>
      ) : <p>The offer is hidden, because your role cannot see financial details.</p>) : null}
      {seen.messages.length || seen.mayWrite ? <p><b>Messages</b></p> : null}
      {seen.messages.length ? <ul className="comments">{seen.messages.map((m) => <li key={m.id}><b>{m.us ? "You" : "FoN"}</b> <When at={m.at} /><p>{m.text}</p></li>)}</ul> : null}
      {seen.mayWrite ? <form className="send-form" onSubmit={(e) => { e.preventDefault(); after(send("write", id, { text }), (no) => { onProblem(no); if (!no) setText(""); }); }}><textarea rows={2} aria-label="Write to the hiring team" value={text} onChange={(e) => setText(e.target.value)} /><button className="button button-small" disabled={!text.trim()}>Send to FoN</button></form> : null}
      {seen.canWithdraw ? <p><button type="button" className="text-button" onClick={() => window.confirm("Withdraw this application?") && after(send("withdraw", id, {}), onProblem)}>Withdraw application</button></p> : null}
    </div>
  );
}
