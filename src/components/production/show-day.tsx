"use client";

import Link from "next/link";
import { useState } from "react";
import { momentOf, workerOn } from "@/data/hiring";
import { useHiring } from "@/data/people-store";
import { handOver, inControl, lastRelease, nowAndNext, openIncident, openIncidents, pendingHandover, recallHandover, showDay, takeOver, timeText, unreleased, updateIncident, type Incident, type Item, type NewIncident } from "@/data/production";
import { changeProduction, useNow } from "@/data/production-store";
import { cleared, forGate } from "@/data/readiness";
import { isSignedIn } from "@/data/me";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { Pickups } from "../artists/pickups";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, Person, SelectField, TextField } from "../work/fields";
import { Badge, ProductionPage, useProductionData, type ProductionData } from "./parts";
import { Cues } from "./cues";
import { OfflineCopy, OfflineLog } from "./offline";
import { SaveRelease } from "./save-release";

type Form = "handover" | { incident: NewIncident } | { update: Incident; close: boolean };

export function ShowDayScreen() {
  const d = useProductionData("Show day");
  const { s, scope, canEdit } = d;
  const [form, setForm] = useState<Form | null>(null);
  const [problem, setProblem] = useState("");
  const holder = inControl(s, scope);
  const pending = pendingHandover(s, scope);
  const run = (change: Parameters<typeof changeProduction>[0]) => setProblem(changeProduction(change));
  const open = openIncidents(s, scope);
  const closed = s.incidents.filter((i) => i.scope === scope && i.closed).toReversed();
  const toClose = forGate(s, scope, "close").filter((r) => !cleared(r, d.today));
  const clock = () => new Date().toLocaleString("sv-SE", { timeZone: d.zone }).slice(0, 16).replace(" ", "T");
  return (
    <ProductionPage title="Show day" note="The released plan, who has control, and what went wrong." needs="Show day" action={canEdit && scope ? <button type="button" className="button button-primary" onClick={() => setForm({ incident: { scope, title: "", stage: "", ownerId: holder ?? CURRENT_PERSON_ID, seen: clock(), zone: d.zone } })}>Report an incident</button> : undefined}>
      {d.picker ? <div className="view-options">{d.picker}</div> : null}
      <div className="setup">
        {scope ? <OfflineCopy d={d} /> : null}
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <section className="panel" aria-label="Control">
          <header><div><h2>{holder ? `${personName(holder)} has control` : "Nobody has control yet"}</h2><p>One person decides at a time. The earlier person keeps control until the next one takes it.</p></div>{canEdit && !pending && (!holder || holder === CURRENT_PERSON_ID) ? <button type="button" className="button button-small" onClick={() => setForm("handover")}>{holder ? "Hand over" : "Choose who starts"}</button> : null}</header>
          {pending ? <div className="returned"><b>Waiting for {personName(pending.to)} to take control.</b> {pending.note}{pending.open.length ? ` ${pending.open.length} open ${pending.open.length === 1 ? "incident goes" : "incidents go"} along.` : ""}{canEdit ? <div className="inline-actions wrap stacked">{pending.to === CURRENT_PERSON_ID ? <button type="button" className="button button-small button-primary" onClick={() => run((x, act) => takeOver(x, pending.id, act))}>Take control</button> : null}{pending.from === CURRENT_PERSON_ID ? <button type="button" className="text-button" onClick={() => run((x, act) => recallHandover(x, pending.id, act))}>Take the handover back</button> : null}</div> : null}</div> : null}
        </section>
        <Now d={d} />
        <Cues d={d} />
        {scope && (d.may("Advancing", scope, "read") || d.may("Bookings", scope, "read")) ? <Pickups s={d.artists} scope={scope} /> : null}
        {scope ? <OfflineLog d={d} /> : null}
        <section className="panel" aria-label="Open incidents">
          <h2>Open incidents</h2>
          {open.length ? <ul className="rows">{open.map((i) => (
            <li key={i.id}>
              <div><b>{i.code} {i.title}</b><small>{i.stage || "Whole site"} · seen <When at={i.seen} /></small>{i.updates.map((u) => <small key={u.at + u.text}><When at={u.at} /> {personName(u.by)}: {u.text}</small>)}</div>
              <Person id={i.ownerId} />
              {canEdit ? <div className="row-actions"><button type="button" className="text-button" aria-label={`Update ${i.code}`} onClick={() => setForm({ update: i, close: false })}>Update</button><button type="button" className="text-button" aria-label={`Close ${i.code}`} onClick={() => setForm({ update: i, close: true })}>Close</button></div> : null}
            </li>
          ))}</ul> : <p className="empty">Nothing is open.</p>}
          {closed.length ? <details><summary>{closed.length} closed</summary><ul className="rows">{closed.map((i) => <li key={i.id}><div><b>{i.code} {i.title}</b>{i.updates.map((u) => <small key={u.at + u.text}><When at={u.at} /> {personName(u.by)}: {u.text}</small>)}<small>Solved <When at={i.closed!.at} /> by {personName(i.closed!.by)}: {i.closed!.text}</small></div></li>)}</ul></details> : null}
        </section>
        {d.may("Readiness & documents", scope, "read") ? (
          <section className="panel" aria-label="After the show">
            <header><div><h2>After the show</h2><p>What has to be finished before the event is closed.</p></div><Link className="button button-small" href="/readiness?gate=close">Open the list</Link></header>
            {toClose.length ? <ul className="rows">{toClose.map((r) => <li key={r.id}><div><b>{r.title}</b></div><Person id={r.ownerId} /></li>)}</ul> : <p className="empty">Nothing is waiting.</p>}
          </section>
        ) : null}
      </div>
      {form === "handover" ? (
        <FormModal title={holder ? "Hand over control" : "Who starts"} saveLabel={holder ? "Hand over" : "Save"} initial={{ to: holder && !isSignedIn() ? "production-lead" : CURRENT_PERSON_ID, note: "" }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x, act) => handOver(x, scope, r.to, r.note, act))}>
          {(r, set) => <><SelectField label="Next person" value={r.to} options={OPTIONS.people} onChange={(to) => set({ to })} />{open.length ? <ul className="rows">{open.map((i) => <li key={i.id}><div><b>{i.code} {i.title}</b></div></li>)}</ul> : <p className="quiet stacked">No open incidents.</p>}<Area label="What the next person has to know" value={r.note} onChange={(note) => set({ note })} /></>}
        </FormModal>
      ) : form && "incident" in form ? (
        <FormModal title="Report an incident" saveLabel="Report" initial={form.incident} onClose={() => setForm(null)} onSave={(r) => changeProduction((x, act) => openIncident(x, r, act))}>
          {(r, set) => <><Area label="What happened" value={r.title} onChange={(title) => set({ title })} /><div className="record-fields two stacked"><TextField label="Stage or place. Leave empty for the whole site" value={r.stage} onChange={(stage) => set({ stage })} /><TextField label="Seen at, local time" type="datetime-local" value={r.seen} onChange={(seen) => set({ seen })} /><SelectField label="Who solves it" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /></div><p className="quiet">Do not write health details or full names of visitors.</p></>}
        </FormModal>
      ) : form && "update" in form ? (
        <FormModal title={`${form.close ? "Close" : "Update"} ${form.update.code}`} saveLabel={form.close ? "Close incident" : "Save"} initial={{ text: "", ownerId: form.update.ownerId }} onClose={() => setForm(null)} onSave={(r) => changeProduction((x, act) => updateIncident(x, form.update.id, r.text, r.ownerId, form.close, act))}>
          {(r, set) => <><Area label={form.close ? "How it was solved" : "What was decided"} value={r.text} onChange={(text) => set({ text })} />{form.close ? null : <SelectField label="Who solves it" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />}</>}
        </FormModal>
      ) : null}
    </ProductionPage>
  );
}

const Row = ({ x }: { x: Item }) => <li><div><b>{x.title}</b><small>{x.stage || "Whole site"} · {timeText(x)}{x.equipment ? ` · ${x.equipment}` : ""}</small></div><Person id={x.ownerId} /></li>;

/** Works only from the released timetable, so a change in progress cannot surprise anybody. */
function Now({ d }: { d: ProductionData }) {
  const real = useNow();
  const [other, setOther] = useState("");
  const shifts = useHiring().shifts;
  const last = lastRelease(d.s, d.scope);
  if (!last) return <section className="panel" aria-label="Now and next"><h2>Now and next</h2><p className="empty">No timetable has been released yet. <Link href="/schedule">Open the timetable</Link></p></section>;
  const now = other ? momentOf(other, d.zone) : real;
  const { current, next } = nowAndNext(last.items, now);
  const later = next ? last.items.filter((x) => x !== next && momentOf(x.start, x.zone) > now && showDay(x.start) === showDay(next.start)).slice(0, 4) : [];
  const crew = d.may("Crew & freelancers", d.scope, "read") ? shifts.filter((x) => x.scope === d.scope && momentOf(x.start, x.zone) <= now && momentOf(x.end, x.zone) > now) : [];
  const waiting = unreleased(d.s, d.items, d.scope).length;
  return (
    <section className="panel" aria-label="Now and next">
      <header><div><h2>Now and next</h2><p>Version {last.n}, released <When at={last.at} /> by {personName(last.by)}. <SaveRelease r={last} episode={d.episode!.name} /></p></div>{waiting && d.may("Stage scheduling", d.scope, "edit") ? <Link href="/schedule"><Badge colour="review">{waiting} not released</Badge></Link> : null}</header>
      <div className="entry-row time-row"><TextField label="Look at another time" type="datetime-local" value={other} onChange={setOther} />{other ? <button type="button" className="text-button" onClick={() => setOther("")}>Back to now</button> : null}</div>
      {now ? <>
      <h3>{other ? "At that time" : "Now"}</h3>
      {current.length ? <ul className="rows">{current.map((x) => <Row key={x.id} x={x} />)}</ul> : <p className="quiet">Nothing is running.</p>}
      {crew.length ? <p className="quiet">Crew on shift: {crew.map((x) => `${workerOn(x, d.cases)?.party ?? "nobody yet"}, ${x.role}, ${x.worksite}`).join("; ")}</p> : null}
      <h3>Next</h3>
      {next ? <ul className="rows"><Row x={next} />{later.map((x) => <Row key={x.id} x={x} />)}</ul> : <p className="quiet">Nothing more in this timetable.</p>}
      </> : null}
    </section>
  );
}
