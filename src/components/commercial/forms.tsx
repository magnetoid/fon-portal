"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { acceptIntake, closeIntake, dutiesFromSetup, emptyGuest, GUEST_TYPES, saveGuest, submitIntake, type Guest, type Intake } from "@/data/commercial";
import { changeCommercial, changeCommercialAndCases, changeConsent, useConsent } from "@/data/commercial-store";
import { ownerOr } from "@/data/me";
import { channelLabel, CHANNELS, lastRecord, mayReceive, saveWording, signUp, withdraw, wordingOf, type Channel, type Contact } from "@/data/consent";
import { waiting } from "@/data/news";
import { useNow } from "@/data/production-store";
import { useSetup } from "@/data/setup-store";
import { CURRENT_PERSON_ID, inEpisode, personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { caseHref, When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { CommercialPage, useCommercialData } from "./parts";

const VIEWS = [{ id: "partners", label: "Partner form" }, { id: "consent", label: "Consent" }, { id: "guests", label: "Guest access" }];
type Data = ReturnType<typeof useCommercialData>;

export function FormsScreen() {
  const d = useCommercialData("Forms, consent & access");
  const router = useRouter();
  const asked = useSearchParams().get("view");
  const view = VIEWS.find((v) => v.id === asked)?.id ?? "partners";
  return (
    <CommercialPage title="Forms, consent & access" needs="Forms, consent & access" note="Forms people outside FoN fill in, and what they agreed to.">
      <div className="view-tabs" role="group" aria-label="Form">{VIEWS.map((v) => <button key={v.id} type="button" aria-pressed={v.id === view} onClick={() => router.replace(`/forms?view=${v.id}`, { scroll: false })}>{v.label}</button>)}</div>
      {view === "partners" ? <Partners d={d} /> : view === "consent" ? <ConsentView d={d} /> : <Guests d={d} />}
    </CommercialPage>
  );
}

const Preview = () => <p className="quiet">Preview of the public form. What you send here is saved as if a visitor sent it.</p>;

function Partners({ d }: { d: Data }) {
  const { episodes } = useSetup();
  const [closing, setClosing] = useState<Intake | null>(null);
  const [accepting, setAccepting] = useState<Intake | null>(null);
  const list = d.s.intakes.filter(d.visible).toReversed();
  const canCase = (i: Intake) => d.can(i.scope, "edit") && d.may("Partners & Local Heroes", i.scope, "edit");
  return (
    <div className="two-columns">
      <section className="panel" aria-label="Answers">
        <h2>Received</h2>
        {list.length ? <ul className="rows">{list.map((i) => (
          <li key={i.id}>
            <div><b>{i.organisation}</b><small>{i.email} · {scopeLabel(d.scopes, i.scope)} · <When at={i.at} /></small>{i.duties.length ? <small>Could take: {i.duties.join(", ")}</small> : null}{i.text ? <p>{i.text}</p> : null}{i.closed ? <small>Declined: {i.closed}</small> : null}</div>
            {i.caseId ? <Link href={caseHref(i.caseId)}>Open the case</Link> : !i.closed && canCase(i) ? <span className="inline-actions"><button type="button" className="button button-small" onClick={() => setAccepting(i)}>Accept</button><button type="button" className="text-button" onClick={() => setClosing(i)}>Decline</button></span> : null}
          </li>
        ))}</ul> : <p className="empty">No forms here yet.</p>}
      </section>
      {d.first ? <PartnerForm key={d.first.id} scope={d.first.id} place={d.first.label} duties={dutiesFromSetup(episodes.find((e) => e.id === d.first!.id), "local-hero")} /> : null}
      {closing ? <FormModal title={`Decline ${closing.organisation}`} saveLabel="Decline" initial={{ reason: "" }} onClose={() => setClosing(null)} onSave={(r) => changeCommercial((s) => closeIntake(s, closing.id, r.reason))}>{(r, set) => <Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} />}</FormModal> : null}
      {accepting ? <FormModal title={`Accept ${accepting.organisation}`} saveLabel="Open a case" initial={{ typeId: accepting.duties.length ? "local-hero" : "partner", ownerId: ownerOr("commercial-lead") }} onClose={() => setAccepting(null)} onSave={(r) => changeCommercialAndCases((s, cases, act) => acceptIntake(s, cases, accepting.id, r.typeId as "partner" | "local-hero", r.ownerId, act))}>{(r, set) => <><p>This opens a case. Nothing is agreed or sent yet.</p><div className="record-fields two"><SelectField label="As" value={r.typeId} options={[{ id: "partner", label: "Partner" }, { id: "local-hero", label: "Local Hero" }]} onChange={(typeId) => set({ typeId })} /><SelectField label="FoN contact" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></div></>}</FormModal> : null}
    </div>
  );
}

function PartnerForm({ scope, place, duties }: { scope: string; place: string; duties: string[] }) {
  const empty = { organisation: "", email: "", duties: [] as string[], text: "" };
  const [r, setR] = useState(empty);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);
  const set = (c: Partial<typeof empty>) => { setR({ ...r, ...c }); setSent(false); };
  function send(e: FormEvent) {
    e.preventDefault();
    const no = changeCommercial((s, act) => submitIntake(s, { ...r, scope }, act));
    setProblem(no);
    setSent(!no);
    if (!no) setR(empty);
  }
  return (
    <section className="panel outside" aria-label="Partner form">
      <Preview />
      <h2>Work with us on {place}</h2>
      <form onSubmit={send} noValidate>
        <TextField label="Organisation" value={r.organisation} onChange={(organisation) => set({ organisation })} />
        <TextField label="Email" type="email" value={r.email} onChange={(email) => set({ email })} />
        {duties.length ? <fieldset className="checks stacked"><legend>What you could take on</legend>{duties.map((x) => <label key={x} className="check"><input type="checkbox" checked={r.duties.includes(x)} onChange={(e) => set({ duties: e.target.checked ? [...r.duties, x] : r.duties.filter((y) => y !== x) })} />{x}</label>)}</fieldset> : null}
        <Area label="Your idea" rows={3} value={r.text} onChange={(text) => set({ text })} />
        <Problem text={problem} />
        <button className="button button-small">Send</button>
        {sent ? <p role="status" className="stacked">Thank you. We have your form.</p> : null}
      </form>
    </section>
  );
}

function ConsentView({ d }: { d: Data }) {
  const s = useConsent();
  const [query, setQuery] = useState("");
  const [wording, setWording] = useState<Channel | null>(null);
  // A contact belongs to the episodes they asked about, and to every episode where they agreed to something.
  const seen = (c: Contact) => [...c.interests, ...c.records].some((x) => inEpisode(x, d.episodeId) && d.can(x.scope, "read"));
  const list = s.contacts.filter((c) => seen(c) && `${c.email} ${c.phone}`.includes(query.trim().toLowerCase()));
  const pending = waiting(s, new Date(useNow()).toISOString()).filter((a) => inEpisode(a, d.episodeId) && d.can(a.scope, "read")).length;
  const canWord = d.can("company", "edit");
  return (
    <>
      <div className="two-columns">
        <section className="panel" aria-label="What people agree to">
          <h2>What people agree to</h2>
          <p className="quiet">A changed sentence is a new version. Earlier answers keep the sentence that person saw.</p>
          <ul className="rows">{CHANNELS.map((c) => { const w = wordingOf(s, c.id); return <li key={c.id}><div><b>{c.label}</b><p>{w.text}</p><small>Version {w.n}</small></div>{canWord ? <button type="button" className="text-button" aria-label={`Change the sentence for ${c.label}`} onClick={() => setWording(c.id)}>Change</button> : null}</li>; })}</ul>
        </section>
        {d.first ? <ConsentForm key={d.first.id} scope={d.first.id} place={d.first.label} /> : null}
      </div>
      <section className="panel" aria-label="People">
        <header><div><h2>People</h2><p>One record for each email address.{pending ? ` ${pending} ${pending === 1 ? "person has" : "people have"} signed up on the website and not confirmed yet.` : ""}</p></div><TextField label="Search" type="search" placeholder="Email or phone" value={query} onChange={setQuery} /></header>
        {list.length ? <div className="case-items">{list.map((c) => <ContactRow key={c.id} c={c} d={d} />)}</div> : <p className="empty">Nobody here yet.</p>}
      </section>
      {wording ? <FormModal title={`Sentence for ${channelLabel(wording)}`} saveLabel="Save a new version" initial={{ text: wordingOf(s, wording).text }} onClose={() => setWording(null)} onSave={(r) => changeConsent((x, act) => saveWording(x, wording, r.text, act))}>{(r, set) => <Area label="What the person agrees to" rows={3} value={r.text} onChange={(text) => set({ text })} />}</FormModal> : null}
    </>
  );
}

function ContactRow({ c, d }: { c: Contact; d: Data }) {
  const [problem, setProblem] = useState("");
  const canEdit = c.records.some((r) => d.can(r.scope, "edit"));
  return (
    <details className="case-item">
      <summary><b>{c.email}</b>{CHANNELS.filter((x) => lastRecord(c, x.id)).map((x) => <span key={x.id} className={`badge badge-${mayReceive(c, x.id) ? "done" : ""}`}>{x.label}: {mayReceive(c, x.id) ? "yes" : "no"}</span>)}</summary>
      <div>
        <p>{c.phone || "No phone number"}{c.market ? ` · ${c.market}` : ""} · Interested in {c.interests.map((i) => scopeLabel(d.scopes, i.scope)).join(", ")}</p>
        {canEdit ? <div className="inline-actions wrap">{CHANNELS.filter((x) => mayReceive(c, x.id)).map((x) => <button key={x.id} type="button" className="button button-small" onClick={() => setProblem(changeConsent((s, act) => withdraw(s, c.id, x.id, `Asked us, recorded by ${personName(act.by)}`, act)))}>Withdraw {x.label}</button>)}</div> : null}
        <Problem text={problem} />
        <ul className="rows">{c.records.toReversed().map((r) => <li key={r.id}><div><b>{channelLabel(r.channel)}: {r.granted ? "agreed" : "withdrawn"}</b><small>{r.source} · {scopeLabel(d.scopes, r.scope)} · sentence version {r.wording} · <When at={r.at} /></small></div></li>)}</ul>
      </div>
    </details>
  );
}

function ConsentForm({ scope, place }: { scope: string; place: string }) {
  const s = useConsent();
  const empty = { email: "", phone: "", channels: [] as Channel[] };
  const [r, setR] = useState(empty);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState(false);
  const set = (c: Partial<typeof empty>) => { setR({ ...r, ...c }); setSent(false); };
  function send(e: FormEvent) {
    e.preventDefault();
    const no = changeConsent((x, act) => signUp(x, { ...r, scope, source: "Website form" }, { ...act, by: "party" }));
    setProblem(no);
    setSent(!no);
    if (!no) setR(empty);
  }
  return (
    <section className="panel outside" aria-label="Consent form">
      <Preview />
      <h2>Stay in touch with {place}</h2>
      <form onSubmit={send} noValidate>
        <TextField label="Email" type="email" value={r.email} onChange={(email) => set({ email })} />
        <TextField label="Phone, only for SMS and WhatsApp" type="tel" value={r.phone} onChange={(phone) => set({ phone })} />
        <fieldset className="checks stacked"><legend>I agree</legend>{CHANNELS.map((c) => <label key={c.id} className="check"><input type="checkbox" checked={r.channels.includes(c.id)} onChange={(e) => set({ channels: e.target.checked ? [...r.channels, c.id] : r.channels.filter((x) => x !== c.id) })} />{wordingOf(s, c.id).text}</label>)}</fieldset>
        <Problem text={problem} />
        <button className="button button-small">Send</button>
        {sent ? <p role="status" className="stacked">Saved. You can change your mind at any time.</p> : null}
      </form>
    </section>
  );
}

const GUEST: Record<Guest["state"], [string, string]> = { new: ["To answer", "review"], arranged: ["Arranged", "done"], declined: ["Not possible", "blocked"] };
function Guests({ d }: { d: Data }) {
  const [editing, setEditing] = useState<Guest | null>(null);
  const list = d.s.guests.filter(d.visible);
  return (
    <section className="panel" aria-label="Guest access">
      <header><div><h2>Guest access</h2><p>What a guest needs on the day. Write what has to be ready, not a diagnosis.</p></div>{d.first ? <button type="button" className="button button-small" onClick={() => setEditing(emptyGuest(d.first!.id, CURRENT_PERSON_ID))}>Add a request</button> : null}</header>
      {list.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Requests">
          <table className="work-table entry">
            <thead><tr>{["Guest", "Needs", "Who arranges it", "Answer"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{list.map((g) => <tr key={g.id}><th scope="row">{d.can(g.scope, "edit") ? <button type="button" className="text-button" onClick={() => setEditing(g)}>{g.name}</button> : g.name}<small>{scopeLabel(d.scopes, g.scope)}</small></th><td>{g.type}<small>{g.needs}</small></td><td>{personName(g.ownerId)}</td><td><span className={`badge badge-${GUEST[g.state][1]}`}>{GUEST[g.state][0]}</span>{g.note ? <small>{g.note}</small> : null}</td></tr>)}</tbody>
          </table>
        </div>
      ) : <p className="empty">No requests here.</p>}
      {editing ? (
        <FormModal title={editing.id ? "Guest access request" : "Add a request"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeCommercial((s) => saveGuest(s, r))}>
          {(g, set) => (
            <>
              <div className="record-fields two">
                {editing.id ? null : <SelectField label="Episode" value={g.scope} options={d.mine} onChange={(scope) => set({ scope })} />}
                <TextField label="Name on the ticket" value={g.name} onChange={(name) => set({ name })} />
                <SelectField label="Type" value={g.type} options={GUEST_TYPES} onChange={(type) => set({ type })} />
                <SelectField label="Who arranges it" value={g.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
                <SelectField label="Answer" value={g.state} options={Object.entries(GUEST).map(([id, [label]]) => ({ id, label }))} onChange={(state) => set({ state: state as Guest["state"] })} />
              </div>
              <Area label="What has to be ready" value={g.needs} onChange={(needs) => set({ needs })} />
              <Area label="Answer to the guest" value={g.note} onChange={(note) => set({ note })} />
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}
