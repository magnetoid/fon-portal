"use client";

import Link from "next/link";
import { useState } from "react";
import { acceptedRevision, addDocument, addItem, authorName, blockers, caseType, decide, editItem, finish, flagBlock, isPrivate, itemState, moveStage, nextSteps, receiptOf, reopen, say, shareDocument, submit, waitsFor, waive, type Act, type Case, type CaseItem, type Result, type Side } from "@/data/cases";
import { changeCase } from "@/data/cases-store";
import { after, type Answer } from "@/data/portal-actions";
import type { Booking } from "@/data/artists";
import { useArtists } from "@/data/artists-store";
import { benefitDone, type Opportunity } from "@/data/commercial";
import { useCommercial } from "@/data/commercial-store";
import { linkText } from "@/data/files";
import { useHiring } from "@/data/people-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { personName, scopeLabel } from "@/data/work";
import { useWorkspace } from "../workspace";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { OutsidePreview } from "./outside-preview";
import { caseHref, DueText, Progress, StateBadge, When } from "./parts";
import { TabRow } from "../tab-row";

const TABS = [{ id: "items", label: "Items" }, { id: "talk", label: "Messages & notes" }, { id: "documents", label: "Documents" }, { id: "history", label: "History" }, { id: "outside", label: "What they see" }];
type Run = (change: (c: Case, act: Act) => Result) => string;

export function CaseView({ c, tab: asked, canEdit }: { c: Case; tab: string; canEdit: boolean }) {
  const scopes = useScopes();
  const tab = TABS.find((t) => t.id === asked)?.id ?? "items";
  const type = caseType(c.typeId);
  const run: Run = (change) => changeCase(c.id, change);
  const may = useAccess(useWorkspace().roleId);
  const mayHire = may("Crew & freelancers", c.scope, "edit");
  const booking = useArtists().bookings.find((b) => c.typeId === "artist" && b.caseId === c.id && b.scope === c.scope);
  const deal = useCommercial().opportunities.find((o) => c.typeId === "sponsor" && o.deal?.caseId === c.id && o.scope === c.scope);
  const application = useHiring().applications.find((a) => c.typeId === "crew" && a.caseId === c.id);
  return (
    <div className="setup">
      <p className="record-path"><Link href="/cases">Cases</Link> / {type.label} / {scopeLabel(scopes, c.scope)}</p>
      <div className="page-heading">
        <div>
          <h1>{c.party}</h1>
          <p>{c.code}{c.contact ? ` · ${c.contact}` : ""} · FoN contact: {personName(c.ownerId)}{application && mayHire ? <> · <Link href={`/crew?view=hiring&role=${application.vacancyId}&application=${application.id}`}>Application {application.code}</Link></> : null}{booking && may("Bookings", c.scope, "read") ? <> · <Link href={`/bookings?booking=${booking.id}`}>Booking {booking.code}</Link></> : null}{deal && may("Sponsorship fulfilment", c.scope, "read") ? <> · <Link href={`/fulfilment?opportunity=${deal.id}`}>{deal.deal!.benefits.filter(benefitDone).length} of {deal.deal!.benefits.length} benefits delivered</Link></> : null}</p>
        </div>
        <Progress of={c} />
      </div>
      {canEdit ? null : <p className="panel">Your role can read this case, but not change it.</p>}
      <Now c={c} booking={booking} deal={deal} run={run} canEdit={canEdit} />
      <TabRow label="Case">{TABS.map((t) => <Link key={t.id} href={caseHref(c.id, t.id)} aria-current={t.id === tab ? "page" : undefined}>{t.label}</Link>)}</TabRow>
      <fieldset className="plain" disabled={!canEdit}>
        {tab === "items" ? <Items c={c} run={run} canEdit={canEdit} /> : tab === "talk" ? <Talk c={c} run={run} /> : tab === "documents" ? <Documents c={c} run={run} /> : tab === "history" ? <History c={c} /> : <OutsidePreview c={c} />}
      </fieldset>
    </div>
  );
}

function Now({ c, booking, deal, run, canEdit }: { c: Case; booking?: Booking; deal?: Opportunity; run: Run; canEdit: boolean }) {
  const [problem, setProblem] = useState("");
  const [stopping, setStopping] = useState(false);
  const { stages } = caseType(c.typeId);
  const steps = nextSteps(c);
  const open = blockers(c);
  const last = c.stage === stages.length - 1;
  const act = (change: Parameters<Run>[0]) => setProblem(run(change));
  return (
    <section className="panel now" aria-label="Where it stands">
      <ol className="stages">{stages.map(([name, personId], i) => <li key={name} aria-current={!c.outcome && i === c.stage ? "step" : undefined} className={i < c.stage || c.outcome?.kind === "completed" ? "passed" : ""}><b>{name}</b><small>{personName(personId)}</small></li>)}</ol>
      {c.outcome ? (
        <p><b>{c.outcome.kind === "completed" ? "Completed" : "Stopped"}</b> <When at={c.outcome.at} />{c.outcome.reason ? `: ${c.outcome.reason}` : ""}</p>
      ) : (
        <ul className="next-steps" aria-label="Next steps">
          {steps.slice(0, 3).map((s) => (
            <li key={s.text}><b>{s.text}</b><span>{s.side === "them" ? c.party : personName(s.personId)}</span><DueText due={s.due} /></li>
          ))}
          {steps.length > 3 ? <li className="quiet">{steps.length - 3} more</li> : null}
        </ul>
      )}
      {canEdit ? (
        <div className="inline-actions">
          {c.outcome ? (booking?.ended || deal?.deal?.ended ? <span className="quiet">The {deal ? "deal" : "booking"} has ended, so this case stays closed.</span> : <button type="button" className="button button-small" onClick={() => act(reopen)}>Reopen case</button>) : (
            <>
              {last ? <button type="button" className="button button-small button-primary" disabled={open.length > 0} onClick={() => act((x, a) => finish(x, "completed", "", a))}>Close case</button>
                : <button type="button" className="button button-small button-primary" disabled={open.length > 0} onClick={() => act((x, a) => moveStage(x, 1, a))}>Move to {stages[c.stage + 1][0]}</button>}
              {open.length ? <span className="quiet">{open.length} open {open.length === 1 ? "item" : "items"} before the case can move on</span> : null}
              {c.stage ? <button type="button" className="text-button" onClick={() => act((x, a) => moveStage(x, -1, a))}>Back to {stages[c.stage - 1][0]}</button> : null}
              {/* Stopping only the case would leave the set booked, or the places sold. */}
              {booking ? <Link href={`/bookings?booking=${booking.id}`}>Cancel in the booking</Link> : deal ? <Link href={`/fulfilment?opportunity=${deal.id}`}>End the deal in fulfilment</Link> : <button type="button" className="text-button" onClick={() => setStopping(true)}>Stop case</button>}
            </>
          )}
        </div>
      ) : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {stopping ? <ReasonForm title="Stop this case" label="Why it stops" button="Stop case" onClose={() => setStopping(false)} onSave={(reason) => run((x, a) => finish(x, "cancelled", reason, a))} /> : null}
    </section>
  );
}

function ReasonForm({ title, label, button, onSave, onClose }: { title: string; label: string; button: string; onSave: (text: string) => string; onClose: () => void }) {
  return (
    <FormModal title={title} saveLabel={button} initial={{ text: "" }} onClose={onClose} onSave={(r) => onSave(r.text)}>
      {(r, set) => <label className="field"><span>{label}</span><textarea rows={3} value={r.text} onChange={(e) => set({ text: e.target.value })} /></label>}
    </FormModal>
  );
}

function Items({ c, run, canEdit }: { c: Case; run: Run; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const { stages } = caseType(c.typeId);
  return (
    <>
      {stages.map(([name], stage) => {
        const items = c.items.filter((i) => i.stage === stage);
        return items.length ? (
          <section key={name} className="panel case-items" aria-label={name}>
            <h2>{name}{stage > c.stage ? <small> later</small> : null}</h2>
            {items.map((item) => <Item key={item.id} c={c} item={item} run={run} hidden={!canEdit && isPrivate(c, item)} />)}
          </section>
        ) : null;
      })}
      {c.outcome ? null : <button type="button" className="button" onClick={() => setAdding(true)}>Add an item</button>}
      {adding ? (
        <FormModal title="New item" initial={{ title: "", criteria: "", side: "them" as Side, ownerId: c.ownerId, due: null as string | null }} onClose={() => setAdding(false)} onSave={(r) => run((x, a) => addItem(x, r, a))}>
          {(r, set) => (
            <>
              <TextField label="What is needed" value={r.title} onChange={(title) => set({ title })} />
              <div className="stacked"><TextField label="Accepted when" value={r.criteria} onChange={(criteria) => set({ criteria })} /></div>
              <div className="record-fields stacked">
                <SelectField label="Sent by" value={r.side} options={[{ id: "them", label: c.party }, { id: "fon", label: "FoN" }]} onChange={(side) => set({ side: side as Side })} />
                <SelectField label="FoN person" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
                <DateField label="Due" value={r.due} onSave={(due) => set({ due })} />
              </div>
            </>
          )}
        </FormModal>
      ) : null}
    </>
  );
}

function Item({ c, item, run, hidden }: { c: Case; item: CaseItem; run: Run; hidden: boolean }) {
  const [asking, setAsking] = useState<"return" | "waive" | null>(null);
  const [problem, setProblem] = useState("");
  const state = itemState(item);
  const last = item.revisions.at(-1);
  const inForce = acceptedRevision(item);
  const wait = waitsFor(c, item);
  const act = (change: Parameters<Run>[0]) => setProblem(run(change));
  const isOpen = !c.outcome && !item.waived;
  return (
    // The reader may open an item before the page has finished loading.
    <details className="case-item" open={state === "submitted" || !!item.stuck || undefined} suppressHydrationWarning>
      <summary><b>{item.title}</b><span className="quiet">{item.side === "them" ? `From ${c.party}` : "From FoN"}</span>{state === "accepted" || state === "waived" ? null : <DueText due={item.due} />}<StateBadge state={state} /></summary>
      <div>
        {item.criteria ? <p>Accepted when: {item.criteria}</p> : null}
        {item.waived ? <p>Not needed: {item.waived}</p> : null}
        {item.stuck ? <p className="returned">{c.party} cannot go on, <When at={item.stuck.at} />: {hidden ? "your role cannot read why." : item.stuck.text} {!c.outcome ? <button type="button" className="text-button" onClick={() => act((x, a) => flagBlock(x, item.id, "", a))}>Mark as solved</button> : null}</p> : null}
        {wait ? <p className="quiet">Waits for “{wait.title}”.</p> : null}
        {inForce && last !== inForce ? <p className="quiet">Version {inForce.n} stays in force until version {last?.n} is accepted.</p> : null}
        {hidden && last ? <p className="quiet">Something was sent, but your role cannot read it. It holds private details.</p> : null}
        {(hidden ? [] : item.revisions.toReversed()).map((r) => (
          <article key={r.n} className="revision">
            <p><b>Version {r.n}</b> {authorName(c, r.by)} <When at={r.at} /> <small>Receipt {receiptOf(c, item, r.n)}</small></p>
            {r.text ? <p>{r.text}</p> : null}
            {r.link ? <a href={r.link} target="_blank" rel="noopener noreferrer">{linkText(r.link)}</a> : null}
            {r.decisions.filter(() => item.side === "them" || r.decisions.length > 1).map((d) => <p key={d.at + d.kind} className="quiet">{d.kind === "accepted" ? "Accepted" : "Changes asked"} by {personName(d.by)} <When at={d.at} />{d.note ? `: ${d.note}` : ""}</p>)}
          </article>
        ))}
        {isOpen ? (
          <>
            <div className="inline-actions">
              {state === "submitted" && last ? <button type="button" className="button button-small button-primary" onClick={() => act((x, a) => decide(x, item.id, last.n, "accepted", "", a))}>Accept version {last.n}</button> : null}
              {last && state !== "returned" ? <button type="button" className="button button-small" onClick={() => setAsking("return")}>{state === "accepted" ? "Reopen" : "Ask for changes"}</button> : null}
              {state === "accepted" ? null : <button type="button" className="text-button" onClick={() => setAsking("waive")}>Not needed</button>}
            </div>
            {item.side === "fon" && !wait ? <SendForm label={last ? "Send a new version" : "Send to the other side"} onSend={(seen, input) => run((x, a) => submit(x, item.id, seen, input, a))} seen={item.revisions.length} /> : null}
            <div className="entry-row">
              <SelectField label={item.side === "them" ? "Reviewed by" : "Prepared by"} value={item.ownerId} options={OPTIONS.people} onChange={(ownerId) => act((x, a) => editItem(x, item.id, { ownerId }, a))} />
              <DateField label="Due" value={item.due} onSave={(due) => due !== item.due && act((x, a) => editItem(x, item.id, { due }, a))} />
            </div>
          </>
        ) : !c.outcome ? <button type="button" className="button button-small" onClick={() => act((x, a) => waive(x, item.id, "", a))}>Ask for it again</button> : null}
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        {asking === "return" && last ? <ReasonForm title={state === "accepted" ? `Reopen “${item.title}”` : `Ask for changes to “${item.title}”`} label={item.side === "them" ? "What needs to change (they will see this)" : "What needs to change"} button="Save" onClose={() => setAsking(null)} onSave={(note) => run((x, a) => decide(x, item.id, last.n, "returned", note, a))} /> : null}
        {asking === "waive" ? <ReasonForm title={`“${item.title}” is not needed`} label="Why (staff only)" button="Save" onClose={() => setAsking(null)} onSave={(reason) => (reason.trim() ? run((x, a) => waive(x, item.id, reason, a)) : "Say why it is not needed.")} /> : null}
      </div>
    </details>
  );
}

/** Remembers how many versions there were when the writing began, so the same form sent from two tabs makes one version. */
export function SendForm({ label, seen, onSend }: { label: string; seen: number; onSend: (seen: number, input: { text: string; link: string }) => Answer }) {
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState("");
  const [began, setBegan] = useState<number | null>(null);
  const start = () => setBegan(began ?? seen);
  return (
    <form className="send-form" onSubmit={(event) => {
      event.preventDefault();
      after(onSend(began ?? seen, { text, link }), (failed) => {
        setProblem(failed);
        // After a refusal the sender has been told about the newer version and may send again on purpose.
        setBegan(null);
        if (!failed) { setText(""); setLink(""); }
      });
    }}>
      <label className="field"><span>{label}</span><textarea rows={2} placeholder="Short note" value={text} onChange={(e) => { start(); setText(e.target.value); }} /></label>
      <div className="entry-row">
        <FileField label="Link to the file" value={link} onChange={(v) => { start(); setLink(v); }} />
        <button className="button button-small" disabled={!text.trim() && !link.trim()}>Send</button>
      </div>
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
    </form>
  );
}

function Talk({ c, run }: { c: Case; run: Run }) {
  return (
    <div className="talk">
      <Thread title="Messages" hint={`${c.party} sees these.`} entries={c.messages} c={c} onSay={(text) => run((x, a) => say(x, "messages", text, a))} />
      <Thread title="Staff notes" hint="Only FoN sees these." entries={c.notes} c={c} staff onSay={(text) => run((x, a) => say(x, "notes", text, a))} />
    </div>
  );
}
function Thread({ title, hint, entries, c, staff = false, onSay }: { title: string; hint: string; entries: Case["notes"]; c: Case; staff?: boolean; onSay: (text: string) => string }) {
  const [text, setText] = useState("");
  return (
    <section className={staff ? "panel staff-only" : "panel"} aria-label={title}>
      <h2>{title}</h2>
      <p>{hint}</p>
      <ul className="comments">{entries.map((m) => <li key={m.id}><b>{authorName(c, m.by)}</b> <When at={m.at} /><p>{m.text}</p></li>)}</ul>
      {entries.length ? null : <p className="quiet">Nothing yet.</p>}
      <form onSubmit={(event) => { event.preventDefault(); if (!onSay(text)) setText(""); }}>
        <textarea rows={3} aria-label={staff ? "Write a staff note" : `Write to ${c.party}`} value={text} onChange={(e) => setText(e.target.value)} />
        <button className={staff ? "button button-small" : "button button-small button-primary"} disabled={!text.trim()}>{staff ? "Save note" : "Send message"}</button>
      </form>
    </section>
  );
}

function Documents({ c, run }: { c: Case; run: Run }) {
  const [title, setTitle] = useState("");
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState("");
  return (
    <section className="panel" aria-label="Documents">
      <h2>Documents</h2>
      <p>A new document is for staff only until you share it.</p>
      <ul className="rows">
        {c.documents.map((d) => (
          <li key={d.id}>
            <div><a href={d.link} target="_blank" rel="noopener noreferrer"><b>{d.title}</b></a></div>
            <label className="check"><input type="checkbox" checked={d.shared} onChange={(e) => { const shared = e.target.checked; setProblem(run((x, a) => shareDocument(x, d.id, shared, a))); }} /> Shared with {c.party}</label>
          </li>
        ))}
      </ul>
      {c.documents.length ? null : <p className="quiet">No documents yet.</p>}
      <form onSubmit={(event) => {
        event.preventDefault();
        const failed = run((x, a) => addDocument(x, title, link, a));
        setProblem(failed);
        if (!failed) { setTitle(""); setLink(""); }
      }}>
        <div className="entry-row">
          <TextField label="Name" value={title} onChange={setTitle} />
          <FileField label="Link" value={link} onChange={setLink} />
          <button className="button button-small">Add</button>
        </div>
      </form>
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
    </section>
  );
}

function History({ c }: { c: Case }) {
  return (
    <section className="panel" aria-label="History">
      <h2>History</h2>
      <p>No email service is connected, so every notice below is still waiting.</p>
      <ul className="rows">
        {c.history.toReversed().map((h) => (
          <li key={h.id}>
            <div>{h.text}<small>{authorName(c, h.by)} <When at={h.at} /></small></div>
            {h.notify ? <span className="badge badge-review">Notice to {h.notify === "them" ? c.party : "FoN"} not sent</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
