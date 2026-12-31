"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { downloadFile } from "@/data/csv";
import { changePress, usePress } from "@/data/marketing-store";
import { addCoverage, addFact, addPitch, answerPitch, askReview, changeFact, confirmFact, editCoverage, emptyRelease, families, issue, outletName, PITCH, releaseProblem, removeFact, reviewRelease, saveJournalist, saveOutlet, saveRelease, setDeclined, toCorrect, type Coverage, type Fact, type Journalist, type Outlet, type Pitch, type Release } from "@/data/press";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";
import { StaleNote } from "../shared/reach";
import { CoverageReport } from "./coverage-report";
import { HouseVoice, VoiceHelp } from "./house-voice";
import { MarketingPage, useMarketingData } from "./parts";

type Data = ReturnType<typeof useMarketingData>;
const VIEWS = [["newsroom", "Newsroom"], ["contacts", "Media contacts"], ["coverage", "Coverage"]] as const;

export function PressScreen() {
  const d = useMarketingData("PR workspace");
  const [view, setView] = useState<string>(useSearchParams().get("view") ?? "newsroom");
  return (
    <MarketingPage d={d} title="PR workspace" note="Releases, the journalists who know about them, and what they wrote. Nothing is sent or published from here.">
      <div className="view-tabs" role="group" aria-label="View">{VIEWS.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}</div>
      {view === "contacts" ? <Contacts d={d} /> : view === "coverage" ? <CoverageList d={d} /> : <Newsroom d={d} />}
    </MarketingPage>
  );
}

const KIND = { press: "Press release", blog: "Blog post" };
function Newsroom({ d }: { d: Data }) {
  const s = usePress();
  const [editing, setEditing] = useState<Release | null>(null);
  const list = s.releases.filter((r) => r.scope === d.scope);
  return (
    <>
      {d.canEdit ? <div className="inline-actions wrap stacked">{(["press", "blog"] as const).map((k) => <button key={k} type="button" className="button" onClick={() => setEditing(emptyRelease(d.scope, k, CURRENT_PERSON_ID))}>New {KIND[k].toLowerCase()}</button>)}</div> : null}
      {list.length ? list.map((r) => <ReleaseCard key={r.id} d={d} r={r} onEdit={() => setEditing(r)} />) : <p className="empty">Nothing written for this event yet.</p>}
      <HouseVoice d={d} />
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.title}` : `New ${KIND[editing.kind].toLowerCase()}`} initial={{ id: editing.id, scope: editing.scope, kind: editing.kind, title: editing.title, text: editing.text, ownerId: editing.ownerId, embargo: editing.embargo }} onClose={() => setEditing(null)} onSave={(r) => changePress((x) => saveRelease(x, r))}>
          {(r, set) => <><TextField label="Title" value={r.title} onChange={(title) => set({ title })} /><Area label="Text" rows={10} value={r.text} onChange={(text) => set({ text })} /><VoiceHelp /><div className="record-fields two"><SelectField label="Owner" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /><DateField label="Nobody may get it before" value={r.embargo} onSave={(embargo) => set({ embargo })} /></div></>}
        </FormModal>
      ) : null}
    </>
  );
}
function ReleaseCard({ d, r, onEdit }: { d: Data; r: Release; onEdit: () => void }) {
  const s = usePress();
  const [problem, setProblem] = useState("");
  const [fact, setFact] = useState<Fact | null>(null);
  const [changes, setChanges] = useState(false);
  const [pitching, setPitching] = useState(false);
  const [answering, setAnswering] = useState<Pitch | null>(null);
  const last = r.issues.at(-1);
  const bad = releaseProblem(r, d.names, d.today);
  const pitches = s.pitches.filter((p) => p.releaseId === r.id);
  const old = toCorrect(s, r);
  const who = (id: string) => { const j = s.journalists.find((x) => x.id === id); return j ? `${j.name}, ${outletName(s, j.outletId)}` : "Removed"; };
  const act = (f: Parameters<typeof changePress>[0]) => setProblem(changePress(f));
  const same = last && last.title === r.title && last.text === r.text && !r.correction;
  return (
    <section className="panel stacked" aria-label={r.title}>
      <header><div><h2>{r.title}</h2><p>{KIND[r.kind]} · {personName(r.ownerId)}{r.embargo ? ` · not before ${dateText(r.embargo)}` : ""}</p></div><span className={`badge badge-${r.correction ? "blocked" : same ? "done" : r.review === "asked" ? "review" : r.review === "approved" ? "in-progress" : ""}`}>{r.correction ? "Needs a correction" : same ? `Version ${last.n} issued` : r.review === "asked" ? "Waiting for review" : r.review === "approved" ? "Approved" : r.review === "changes" ? "Changes asked" : "Draft"}</span></header>
      {r.correction ? <p className="returned">{r.correction}. Correct the text and issue a new version.</p> : null}
      {r.review === "changes" ? <p className="returned">{r.note}</p> : null}
      <p style={{ whiteSpace: "pre-wrap" }}>{r.text || "No text yet."}</p>
      <StaleNote scope={r.scope} texts={[r.title, r.text]} />
      <h3>Facts in the text</h3>
      {r.facts.length ? <ul className="rows">{r.facts.map((f) => <li key={f.id}><div><b>{f.text}</b><small>{f.source}{f.confirmed ? <> · confirmed by {personName(f.confirmed.by)}, <When at={f.confirmed.at} /></> : ""}</small></div>{f.confirmed ? null : <span className="badge badge-review">Not confirmed</span>}{d.canEdit ? <span className="inline-actions wrap">{f.confirmed ? null : <button type="button" className="button button-small" onClick={() => changePress((x, a) => confirmFact(x, r.id, f.id, a))}>Confirm<span className="sr-only">: {f.text}</span></button>}<button type="button" className="text-button" onClick={() => setFact(f)}>Change<span className="sr-only">: {f.text}</span></button><button type="button" className="text-button" onClick={() => changePress((x) => removeFact(x, r.id, f.id))}>Remove<span className="sr-only">: {f.text}</span></button></span> : null}</li>)}</ul> : <p className="quiet">None yet. A text cannot go out without them.</p>}
      {pitches.length ? <><h3>Who knows about it</h3><ul className="rows">{pitches.toReversed().map((p) => <li key={p.id}><div><b>{who(p.journalistId)}</b><small>Version {p.n} · {personName(p.by)}, <When at={p.at} /></small>{p.notes.map((n, i) => <small key={i}>{n.text}</small>)}{p.nextAt ? <small className={d.today && p.nextAt < d.today ? "loss" : undefined}>Write again on {dateText(p.nextAt)}</small> : null}{old.includes(p) ? <small className="loss">Has a version that is no longer right</small> : null}</div><span className={`badge badge-${PITCH[p.state][1]}`}>{PITCH[p.state][0]}</span>{d.canEdit ? <button type="button" className="text-button" onClick={() => setAnswering(p)}>Add the answer<span className="sr-only"> of {who(p.journalistId)}</span></button> : null}</li>)}</ul></> : null}
      <Problem text={problem} />
      <div className="inline-actions wrap stacked">
        {d.canEdit && !same && !["asked", "approved"].includes(r.review) ? <button type="button" className="button button-primary" onClick={() => act((x) => askReview(x, r.id, d.names, d.today))}>Ask for a review</button> : null}
        {d.canApprove && r.review === "asked" ? <><button type="button" className="button button-primary" onClick={() => act((x) => reviewRelease(x, r.id, true, ""))}>Approve</button><button type="button" className="button" onClick={() => setChanges(true)}>Ask for changes</button></> : null}
        {d.canApprove && r.review === "approved" && !same ? <button type="button" className="button button-primary" onClick={() => act((x, a) => issue(x, r.id, d.names, d.today, a))}>Issue version {(last?.n ?? 0) + 1}</button> : null}
        {d.canEdit && last ? <button type="button" className="button" onClick={() => setPitching(true)}>Write down who got it</button> : null}
        {d.canEdit ? <><button type="button" className="button" onClick={() => setFact({ id: "", text: "", source: "", confirmed: null })}>Add a fact</button><button type="button" className="button" onClick={onEdit}>Edit<span className="sr-only"> {r.title}</span></button></> : null}
        {last && d.can("share") ? <button type="button" className="text-button" onClick={() => downloadFile(`${last.title} v${last.n}`, "txt", "text/plain", `${last.title}\n\n${last.text}`)}>Download version {last.n}</button> : null}
      </div>
      {bad && !same ? <p className="quiet">Before a review: {bad}</p> : null}
      {fact ? <FormModal title={fact.id ? "Change a fact" : "Add a fact"} initial={{ text: fact.text, source: fact.source }} onClose={() => setFact(null)} onSave={(x) => changePress((y) => (fact.id ? changeFact(y, r.id, fact.id, x.text, x.source) : addFact(y, r.id, x.text, x.source)))}>{(x, set) => <><TextField label="Fact, as it is in the text" value={x.text} onChange={(text) => set({ text })} /><TextField label="Where it comes from" value={x.source} onChange={(source) => set({ source })} /></>}</FormModal> : null}
      {changes ? <FormModal title={`Changes for ${r.title}`} initial={{ text: "" }} onClose={() => setChanges(false)} onSave={(x) => changePress((y) => reviewRelease(y, r.id, false, x.text))}>{(x, set) => <Area label="What has to change" value={x.text} onChange={(text) => set({ text })} />}</FormModal> : null}
      {pitching ? <FormModal title="Who got it?" initial={{ id: "", again: false, nextAt: null as string | null }} onClose={() => setPitching(false)} onSave={(x) => changePress((y, a) => addPitch(y, x.id, r.id, x.again, d.today, a, x.nextAt))}>{(x, set) => { const before = pitches.filter((p) => p.journalistId === x.id); return <><p>Write to them from your own mail first. This keeps two people from writing to the same journalist.</p><SelectField label="Journalist" value={x.id} empty="Choose" options={s.journalists.map((j) => ({ id: j.id, label: who(j.id) }))} onChange={(id) => set({ id, again: false })} />{before.length ? <><p className="returned" role="status">{personName(before.at(-1)!.by)} already wrote to this person about this story.</p><label className="check"><input type="checkbox" checked={x.again} onChange={(e) => set({ again: e.target.checked })} /> I know, this is a follow-up</label></> : null}<DateField label="Write again on, if they do not answer" value={x.nextAt} onSave={(nextAt) => set({ nextAt })} /></>; }}</FormModal> : null}
      {answering ? <FormModal title={`Answer of ${who(answering.journalistId)}`} initial={{ state: "answered" as Pitch["state"], note: "", nextAt: null as string | null }} onClose={() => setAnswering(null)} onSave={(x) => changePress((y, a) => answerPitch(y, answering.id, x.state, x.note, a, x.nextAt))}>{(x, set) => <><SelectField label="Result" value={x.state} options={Object.entries(PITCH).map(([id, [label]]) => ({ id, label }))} onChange={(v) => set({ state: v as Pitch["state"] })} /><Area label="What was said" value={x.note} onChange={(note) => set({ note })} />{x.state === "declined" ? null : <DateField label="Write again on" value={x.nextAt} onSave={(nextAt) => set({ nextAt })} />}</>}</FormModal> : null}
    </section>
  );
}

function Contacts({ d }: { d: Data }) {
  const s = usePress();
  const scopes = useScopes();
  const [outlet, setOutlet] = useState<Outlet | null>(null);
  const [person, setPerson] = useState<Journalist | null>(null);
  const [declining, setDeclining] = useState<Journalist | null>(null);
  const [query, setQuery] = useState("");
  const list = s.journalists.filter((j) => `${j.name} ${outletName(s, j.outletId)} ${j.beat} ${j.market}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="panel stacked" aria-label="Media contacts">
      <header><div><h2>Media contacts</h2><p>For every event. They never get news for visitors.</p></div>{d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => setOutlet({ id: "", name: "", site: "", country: "" })}>Add an outlet</button>{s.outlets.length ? <button type="button" className="button button-small" onClick={() => setPerson({ id: "", outletId: "", name: "", beat: "", route: "", market: "", ownerId: CURRENT_PERSON_ID, prefers: "", declined: null })}>Add a journalist</button> : null}</div> : null}</header>
      <div className="view-options"><TextField label="Search" type="search" value={query} onChange={setQuery} /></div>
      {s.outlets.filter((o) => !query || list.some((j) => j.outletId === o.id)).map((o) => (
        <div key={o.id} className="stacked"><h3>{d.canEdit ? <button type="button" className="text-button" onClick={() => setOutlet(o)}>{o.name}</button> : o.name}</h3>
          <ul className="rows">{list.filter((j) => j.outletId === o.id).map((j) => { const last = s.pitches.findLast((p) => p.journalistId === j.id); return <li key={j.id}><div><b>{d.canEdit ? <button type="button" className="text-button" onClick={() => setPerson(j)}>{j.name}</button> : j.name}</b><small>{[j.beat, j.market, j.route, j.prefers].filter(Boolean).join(" · ")}</small><small>{last ? <>Last contact: {personName(last.by)}, <When at={last.at} /></> : "No contact yet"} · {personName(j.ownerId)}</small>{j.declined ? <small className="loss">Do not contact{j.declined.scope === "company" ? "" : ` about ${scopeLabel(scopes, j.declined.scope)}`}: {j.declined.reason}</small> : null}</div>{d.canEdit ? j.declined ? <button type="button" className="text-button" onClick={() => changePress((x) => setDeclined(x, j.id, null))}>Allow again<span className="sr-only"> {j.name}</span></button> : <button type="button" className="text-button" onClick={() => setDeclining(j)}>Asked us to stop<span className="sr-only">, {j.name}</span></button> : null}</li>; })}</ul></div>
      ))}
      {outlet ? <FormModal title={outlet.id ? `Edit ${outlet.name}` : "Add an outlet"} initial={outlet} onClose={() => setOutlet(null)} onSave={(r) => changePress((x) => saveOutlet(x, r))}>{(r, set) => <div className="record-fields two"><TextField label="Name" value={r.name} onChange={(name) => set({ name })} /><TextField label="Website" type="url" value={r.site} onChange={(site) => set({ site })} /><TextField label="Country" value={r.country} onChange={(country) => set({ country })} /></div>}</FormModal> : null}
      {person ? <FormModal title={person.id ? `Edit ${person.name}` : "Add a journalist"} initial={person} onClose={() => setPerson(null)} onSave={(r) => changePress((x) => saveJournalist(x, r))}>{(r, set) => <><div className="record-fields two"><TextField label="Name" value={r.name} onChange={(name) => set({ name })} /><SelectField label="Outlet" value={r.outletId} empty="Choose" options={s.outlets.map((o) => ({ id: o.id, label: o.name }))} onChange={(outletId) => set({ outletId })} /><TextField label="Writes about" value={r.beat} onChange={(beat) => set({ beat })} /><TextField label="Market" value={r.market} onChange={(market) => set({ market })} /><TextField label="Public address or contact page" value={r.route} onChange={(route) => set({ route })} /><SelectField label="Who keeps the contact" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></div><TextField label="How they like to be contacted" value={r.prefers} onChange={(prefers) => set({ prefers })} /></>}</FormModal> : null}
      {declining ? <FormModal title={`${declining.name} asked us to stop`} initial={{ scope: "company", reason: "" }} onClose={() => setDeclining(null)} onSave={(r) => changePress((x) => setDeclined(x, declining.id, r))}>{(r, set) => <><SelectField label="About" value={r.scope} options={[{ id: "company", label: "Everything" }, { id: d.scope, label: scopeLabel(scopes, d.scope) }]} onChange={(scope) => set({ scope })} /><TextField label="What they said" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
    </section>
  );
}

function CoverageList({ d }: { d: Data }) {
  const s = usePress();
  const [adding, setAdding] = useState(false);
  const [copy, setCopy] = useState<Coverage | null>(null);
  const [gone, setGone] = useState<Coverage | null>(null);
  const [problem, setProblem] = useState("");
  const all = s.coverage.filter((c) => c.scope === d.scope);
  const right = all.filter((c) => c.state !== "wrong");
  const stories = families(right);
  const report = right.filter((c) => c.inReport);
  const edit = (id: string, change: Parameters<typeof editCoverage>[2]) => setProblem(changePress((x, a) => editCoverage(x, id, change, a)));
  const line = (c: Coverage) => (
    <li key={c.id}><div><b>{c.gone ? c.title : <FileLink link={c.url}>{c.title}</FileLink>}</b><small>{c.outlet} · {dateText(c.date)}{c.originId ? " · copy" : ""}</small>{c.summary ? <small>{c.summary}</small> : null}{c.gone ? <small className="loss">No longer online: {c.gone}</small> : null}</div>
      {c.state === "check" ? <span className="badge badge-review">Is it about us?</span> : c.inReport ? <span className="badge badge-done">In the report</span> : null}
      {d.canEdit ? <span className="inline-actions wrap">{c.state === "check" ? <><button type="button" className="button button-small" onClick={() => edit(c.id, { state: "ours" })}>Yes<span className="sr-only">, {c.outlet} is about us</span></button><button type="button" className="button button-small" onClick={() => edit(c.id, { state: "wrong" })}>No<span className="sr-only">, {c.outlet} is not about us</span></button></> : <><button type="button" className="text-button" onClick={() => edit(c.id, { inReport: !c.inReport })}>{c.inReport ? "Take out of the report" : "Add to the report"}</button><button type="button" className="text-button" onClick={() => edit(c.id, { state: "wrong", inReport: false })}>Not about us</button></>}<button type="button" className="text-button" onClick={() => setCopy(c)}>Copy of</button>{c.gone ? null : <button type="button" className="text-button" onClick={() => setGone(c)}>Gone</button>}</span> : null}</li>
  );
  const wrong = all.filter((c) => c.state === "wrong");
  return (
    <>
    <CoverageReport d={d} />
    <section className="panel stacked" aria-label="Coverage">
      <header><div><h2>Coverage</h2><p>{stories.length} {stories.length === 1 ? "story" : "stories"} in {right.length} {right.length === 1 ? "publication" : "publications"}. {report.length} in the report of the event.</p></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => setAdding(true)}>Add an article</button> : null}</header>
      <Problem text={problem} />
      {stories.length ? stories.map(({ first, copies }) => <ul key={first.id} className="rows">{[first, ...copies].map(line)}</ul>) : <p className="quiet">Nothing yet. No press service is connected, so people add what they find.</p>}
      {wrong.length ? <><h3>Not about us</h3><ul className="rows">{wrong.map((c) => <li key={c.id}><div><b>{c.title}</b><small>{c.outlet}</small></div>{d.canEdit ? <button type="button" className="text-button" onClick={() => edit(c.id, { state: "check" })}>Check again</button> : null}</li>)}</ul></> : null}
      {adding ? <FormModal title="Add an article" initial={{ scope: d.scope, outlet: "", url: "", title: "", date: d.today, summary: "", originId: "" }} onClose={() => setAdding(false)} onSave={(r) => changePress((x, a) => addCoverage(x, r, d.today, a))}>{(r, set) => <><TextField label="Address" type="url" value={r.url} onChange={(url) => set({ url })} /><div className="record-fields two"><TextField label="Outlet" list="outlets" value={r.outlet} onChange={(outlet) => set({ outlet })} /><datalist id="outlets">{s.outlets.map((o) => <option key={o.id} value={o.name} />)}</datalist><DateField label="Published" value={r.date} onSave={(date) => set({ date: date ?? "" })} /></div><TextField label="Headline" value={r.title} onChange={(title) => set({ title })} /><Area label="What it says, in your own words" value={r.summary} onChange={(summary) => set({ summary })} /><SelectField label="Copy of" value={r.originId} empty="Not a copy" options={stories.map(({ first }) => ({ id: first.id, label: `${first.outlet}: ${first.title}` }))} onChange={(originId) => set({ originId })} /></>}</FormModal> : null}
      {copy ? <FormModal title={`${copy.outlet} is a copy of`} initial={{ originId: copy.originId }} onClose={() => setCopy(null)} onSave={(r) => changePress((x) => editCoverage(x, copy.id, r))}>{(r, set) => <SelectField label="First publication" value={r.originId} empty="Not a copy" options={stories.filter(({ first }) => first.id !== copy.id).map(({ first }) => ({ id: first.id, label: `${first.outlet}: ${first.title}` }))} onChange={(originId) => set({ originId })} />}</FormModal> : null}
      {gone ? <FormModal title={`${gone.title} is gone`} initial={{ gone: "" }} onClose={() => setGone(null)} onSave={(r) => (r.gone.trim() ? changePress((x) => editCoverage(x, gone.id, r)) : "Write what you saw.")}>{(r, set) => <TextField label="What you saw" value={r.gone} onChange={(text) => set({ gone: text })} />}</FormModal> : null}
    </section>
    </>
  );
}
