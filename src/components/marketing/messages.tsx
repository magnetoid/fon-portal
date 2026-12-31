"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { askApproval, compose, emptyMessage, makeList, markTested, MESSAGE_STATE, messageProblem, messageState, personLabel, RESULTS, reviewMessage, saveMessage, saveResults, type RunResults, SEND_CHANNELS, stopMessage, target, targetsOf, type Audience, type Message, type Person, type SendChannel } from "@/data/audience";
import { channelLabel } from "@/data/consent";
import { downloadCsv, toCsv } from "@/data/csv";
import { changeAudience } from "@/data/marketing-store";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { dateText, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { StaleNote } from "../shared/reach";
import type { MarketingData } from "./parts";

type A = { s: Audience; people: Person[] };
const StateMark = ({ s, m }: { s: Audience; m: Message }) => { const [label, colour] = MESSAGE_STATE[messageState(s, m)]; return <span className={`badge badge-${colour}`}>{label}</span>; };

export function Messages({ d, a, count }: { d: MarketingData; a: A; count: (segmentId: string) => number }) {
  const asked = useSearchParams().get("message");
  const [open, setOpen] = useState(asked ?? "");
  const [editing, setEditing] = useState<Message | null>(null);
  const list = a.s.messages.filter((m) => m.scope === d.scope);
  const campaigns = d.s.campaigns.filter((c) => c.scope === d.scope);
  const chosen = list.find((m) => m.id === open);
  return (
    <section className="panel stacked" aria-label="Messages">
      <header><div><h2>Messages</h2><p>Write, test, review, then make the send list. The portal sends nothing by itself.</p></div>{d.canEdit && campaigns.length ? <button type="button" className="button button-small" onClick={() => setEditing({ ...emptyMessage(d.scope, CURRENT_PERSON_ID), campaignId: campaigns[0].id })}>New message</button> : null}</header>
      {list.length ? <ul className="rows">{list.map((m) => <li key={m.id}><div><button type="button" className="text-button" onClick={() => setOpen(m.id)}><b>{m.name}</b></button><small>{channelLabel(m.channel)} · {m.purpose === "promo" ? "News and offers" : "Information for ticket buyers"} · {a.s.segments.find((x) => x.id === m.segmentId)?.name ?? "No group"} ({count(m.segmentId)}){m.when ? ` · ${dateText(m.when)}` : ""}</small></div><StateMark s={a.s} m={m} /></li>)}</ul> : <p className="quiet">No messages yet.</p>}
      {chosen ? <MessageRecord d={d} a={a} m={chosen} onEdit={() => setEditing(chosen)} onClose={() => setOpen("")} /> : null}
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.name}` : "New message"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeAudience((s) => saveMessage(s, r))}>
          {(r, set) => (
            <>
              {r.id && (r.tested || r.review) ? <p className="returned">A change makes a new version, which has to be tested and reviewed again.</p> : null}
              <TextField label="Name, only for us" value={r.name} onChange={(name) => set({ name })} />
              <div className="record-fields two">
                <SelectField label="Campaign" value={r.campaignId} empty="Choose" options={campaigns.map((c) => ({ id: c.id, label: c.name }))} onChange={(campaignId) => set({ campaignId })} />
                <SelectField label="Channel" value={r.channel} options={SEND_CHANNELS} onChange={(channel) => set({ channel: channel as SendChannel })} />
                <SelectField label="What it is" value={r.purpose} options={[{ id: "promo", label: "News and offers" }, { id: "service", label: "Information for ticket buyers" }]} onChange={(v) => set({ purpose: v as Message["purpose"] })} />
                <SelectField label="Who gets it" value={r.segmentId} empty="Choose a group" options={a.s.segments.filter((x) => x.scope === "company" || x.scope === r.scope).map((x) => ({ id: x.id, label: x.name }))} onChange={(segmentId) => set({ segmentId })} />
                <DateField label="Not before" value={r.when} onSave={(when) => set({ when })} />
              </div>
              {r.purpose === "promo" ? <label className="check"><input type="checkbox" checked={r.skipBuyers} onChange={(e) => set({ skipBuyers: e.target.checked })} /> Leave out people who already have a ticket for this event</label> : <p className="quiet">Only buyers of this event get it. Never use it for offers.</p>}
              {r.channel === "email" ? <TextField label="Subject" value={r.subject} onChange={(subject) => set({ subject })} /> : null}
              <Area label="Text. You can use {{name}}, {{event}} and {{link}}" rows={6} value={r.text} onChange={(text) => set({ text, template: false })} />
              {r.channel === "whatsapp" ? <label className="check"><input type="checkbox" checked={r.template} onChange={(e) => set({ template: e.target.checked })} /> WhatsApp has approved this text</label> : null}
              <TextField label="Link" type="url" value={r.link} onChange={(link) => set({ link })} />
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}

function MessageRecord({ d, a, m, onEdit, onClose }: { d: MarketingData; a: A; m: Message; onEdit: () => void; onClose: () => void }) {
  const [problem, setProblem] = useState("");
  const [asking, setAsking] = useState("");
  const [who, setWho] = useState("");
  const state = messageState(a.s, m);
  const run = a.s.runs.find((r) => r.messageId === m.id);
  const targets = targetsOf(a.s, a.people, m, d.today);
  const free = targets.filter((t) => t.contactId);
  const reader = a.people.find((p) => p.id === who) ?? targets[0]?.person;
  const values = { name: reader?.name ?? "", event: d.episode?.name ?? "" };
  const bad = messageProblem(a.s, m);
  const act = (change: Parameters<typeof changeAudience>[0]) => setProblem(changeAudience(change));
  const mayShare = d.can("share");
  const address = (contactId: string) => { const c = a.people.flatMap((p) => p.contacts).find((x) => x.id === contactId); return (m.channel === "email" ? c?.email : c?.phone) ?? "Removed"; };
  // Somebody can leave after the list was made, so the file asks every permission once more.
  const still = run?.given.flatMap((g) => { const p = a.people.find((x) => x.contacts.some((c) => c.id === g.contactId)); return p && target({ ...a.s, runs: [] }, p, m, d.today).contactId === g.contactId ? [{ ...g, name: p.name }] : []; }) ?? [];
  const label = (personId: string) => { const p = a.people.find((x) => x.id === personId || x.contacts.some((c) => c.id === personId)); return p ? personLabel(p) : "Removed person"; };
  return (
    <>
      <Modal label={`Message ${m.id}`} onClose={onClose}>
        <article className="record">
          <h1 className="form-title">{m.name}</h1>
          <p>{channelLabel(m.channel)} · version {m.n} · {d.s.campaigns.find((c) => c.id === m.campaignId)?.name}</p>
          <StateMark s={a.s} m={m} />
          {m.note ? <p className="returned">{m.note}</p> : null}
          <StaleNote scope={m.scope} texts={[m.subject, m.text]} />
          {m.stopped ? <p>Stopped: {m.stopped}</p> : null}
          <section className="record-section" aria-label="Test">
            <h2>Test</h2>
            {targets.length ? <SelectField label="Read it as" value={reader?.id ?? ""} options={targets.map((t) => ({ id: t.person.id, label: personLabel(t.person) }))} onChange={setWho} /> : null}
            <div className="email-preview">{m.channel === "email" ? <p><b>{m.subject || "No subject"}</b></p> : null}<p style={{ whiteSpace: "pre-wrap" }}>{compose(m, values)}</p></div>
            {bad ? <p className="returned">{bad}</p> : m.tested ? <p className="quiet">Tested, <When at={m.tested.at} /></p> : null}
          </section>
          <section className="record-section" aria-label="Who gets it">
            <h2>Who gets it</h2>
            {run ? (
              <><p>The list was made <When at={run.at} />: {run.given.length} in it, {run.held.length} left out. {run.results ? "" : "Nobody wrote down yet what happened after that."}{still.length < run.given.length ? ` ${run.given.length - still.length} may not get it any more, so the file leaves them out.` : ""}</p>
                <ul className="rows">{run.held.map((h) => <li key={h.personId}><div><b>{label(h.personId)}</b><small>{h.reason}</small></div></li>)}</ul>
                <h3>What happened after that</h3>
                {run.results ? <><dl className="counts">{RESULTS.map((x) => <div key={x.id}><dt>{x.label}</dt><dd>{run.results![x.id] ?? <span className="quiet">No data</span>}</dd></div>)}</dl><p className="quiet">From {run.results.source}, written down by {personName(run.results.by)}, <When at={run.results.at} />.</p></> : <p className="quiet">The portal does not send, so the figures come from the program that did.</p>}
                {d.canEdit ? <button type="button" className="button button-small" onClick={() => setAsking("results")}>{run.results ? "Correct the results" : "Write down the results"}</button> : null}</>
            ) : (
              <><p>If the list were made now: <b>{free.length}</b> of {targets.length}. Permissions are asked again when the list is made.</p>
                <ul className="rows">{targets.map((t) => <li key={t.person.id}><div><b>{personLabel(t.person)}</b><small>{t.contactId ? "Gets it" : t.reason}</small></div></li>)}</ul></>
            )}
          </section>
          <Problem text={problem} />
          <div className="inline-actions wrap">
            {d.canEdit && ["draft", "changes"].includes(state) ? <><button type="button" className="button" onClick={() => act((s, x) => markTested(s, m.id, x))}>I read the test</button><button type="button" className="button button-primary" onClick={() => act((s) => askApproval(s, m.id))}>Ask for a review</button></> : null}
            {d.canApprove && state === "review" ? <><button type="button" className="button button-primary" onClick={() => act((s, x) => reviewMessage(s, m.id, m.n, true, "", x))}>Approve</button><button type="button" className="button" onClick={() => setAsking("changes")}>Ask for changes</button></> : null}
            {state === "approved" && mayShare ? <button type="button" className="button button-primary" onClick={() => act((s, x) => makeList(s, a.people, m.id, d.today, x))}>Make the send list</button> : null}
            {run && mayShare ? <button type="button" className="button" onClick={() => downloadCsv(`${m.name} send list`, toCsv([["Address", "Text"], ...still.map((g) => [address(g.contactId), compose(m, { ...values, name: g.name })])]))}>Download the list</button> : null}
            {d.canEdit && !["given", "stopped"].includes(state) ? <><button type="button" className="button" onClick={onEdit}>Edit</button><button type="button" className="text-button" onClick={() => setAsking("stop")}>Stop this message</button></> : null}
          </div>
        </article>
      </Modal>
      {asking === "results" && run ? <FormModal title={`Results of ${m.name}`} initial={{ source: "", arrived: null, back: null, opened: null, clicked: null, left: null, ...run.results } as RunResults} onClose={() => setAsking("")} onSave={({ source, arrived, back, opened, clicked, left }) => changeAudience((s, x) => saveResults(s, run.id, { source, arrived, back, opened, clicked, left }, x))}>{(r, set) => <><p>Leave a field empty when the report does not say it. Empty is not a zero.</p><TextField label="Where the figures come from" value={r.source} onChange={(source) => set({ source })} /><div className="record-fields">{RESULTS.map((x) => <NumberField key={x.id} label={x.label} min={0} value={r[x.id]} onChange={(n) => set({ [x.id]: n })} />)}</div></>}</FormModal> : asking ? <FormModal title={asking === "stop" ? `Stop ${m.name}` : `Changes for ${m.name}`} initial={{ text: "" }} onClose={() => setAsking("")} onSave={(r) => changeAudience((s, x) => (asking === "stop" ? stopMessage(s, m.id, r.text) : reviewMessage(s, m.id, m.n, false, r.text, x)))}>{(r, set) => <Area label={asking === "stop" ? "Why" : "What has to change"} value={r.text} onChange={(text) => set({ text })} />}</FormModal> : null}
    </>
  );
}
