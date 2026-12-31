"use client";

import { useState } from "react";
import { outsideView, type Case, type OutsideView } from "@/data/cases";
import { openItems } from "@/data/portal";
import { after, type Answer } from "@/data/portal-actions";
import { useDesk } from "../portal/desk";
import { SelectField } from "../work/fields";
import { SendForm } from "./case-view";
import { DueText, StateBadge, When } from "./parts";

/** Draws only what `outsideView` returns. The sending forms let staff rehearse the other side. */
export function OutsidePreview({ c }: { c: Case }) {
  const view = outsideView(c);
  return (
    <section className="panel outside" aria-label="What they see">
      <p className="quiet">Preview for staff. Anything you send here is recorded as sent by {c.party}.</p>
      <h2>{view.party}</h2>
      <p>{view.code} · {view.stage} · Your FoN contact: {view.contact}</p>
      <Outside id={c.id} view={view} />
    </section>
  );
}

/** Used here and in the external portal. `talks` is false for a person who may not read the messages. */
export function Outside({ id, view, talks = true }: { id: string; view: OutsideView; talks?: boolean }) {
  const { send } = useDesk();
  const onSend = (itemId: string): OnSend => (seen, input) => send("send", id, { itemId, seen, ...input });
  const [problem, setProblem] = useState("");
  const [text, setText] = useState("");
  const [about, setAbout] = useState("");
  const todo = openItems(view);
  const rest = view.items.filter((i) => !todo.includes(i));
  return (
    <>
      <h3>For you to do</h3>
      {todo.length ? todo.map((i) => (
        <article key={i.id} className="revision">
          <p><b>{i.title}</b> <StateBadge state={i.state} /> <DueText due={i.due} /></p>
          <p>{i.criteria}</p>
          {i.state === "returned" ? <p className="returned">{i.revisions.at(-1)?.note}</p> : null}
          <SendForm label={i.revisions.length ? "Send the corrected version" : "Your answer"} seen={i.revisions.length} onSend={onSend(i.id)} />
          <Stuck title={i.title} text={i.stuck} onSave={(text) => send("stuck", id, { itemId: i.id, text })} />
        </article>
      )) : <p className="quiet">Nothing right now.</p>}
      <h3>Everything else</h3>
      <ul className="rows">
        {rest.map((i) => {
          const last = i.revisions.at(-1);
          return (
            <li key={i.id}>
              <div className="sent-item"><b>{i.title}</b><small>{last ? <>Version {last.n}, <When at={last.at} /> · Receipt {last.receipt}{last.text ? ` · ${last.text}` : ""}</> : i.waitsFor ? `After “${i.waitsFor}”` : i.later ? "Later" : ""}</small>{last?.link ? <a href={last.link} target="_blank" rel="noopener noreferrer">Open the file</a> : null}<Sent item={i} open={!view.closed} onSend={onSend(i.id)} /></div>
              {i.side === "fon" ? <span className="badge">From FoN</span> : i.state === "submitted" ? <span className="badge badge-review">FoN is reviewing</span> : <StateBadge state={i.state} />}
            </li>
          );
        })}
      </ul>
      {talks ? <>
      <h3>Shared documents</h3>
      {view.documents.length ? <ul className="rows">{view.documents.map((d) => <li key={d.id}><a href={d.link} target="_blank" rel="noopener noreferrer">{d.title}</a></li>)}</ul> : <p className="quiet">None yet.</p>}
      <h3>Messages</h3>
      <ul className="comments">{view.messages.map((m) => <li key={m.id}><b>{m.from}</b> <When at={m.at} /><p>{m.text}</p></li>)}</ul>
      {view.closed ? null : <form className="send-form" onSubmit={(event) => { event.preventDefault(); after(send("say", id, { text: about ? `About “${about}”: ${text}` : text }), (no) => { setProblem(no); if (!no) { setText(""); setAbout(""); } }); }}>
        <SelectField label="About" value={about} empty="Anything" options={view.items.map((i) => ({ id: i.title, label: i.title }))} onChange={setAbout} />
        <textarea rows={2} aria-label="Write to FoN" value={text} onChange={(e) => setText(e.target.value)} />
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <button className="button button-small" disabled={!text.trim()}>Send to FoN</button>
      </form>}
      </> : null}
    </>
  );
}

type OnSend = Parameters<typeof SendForm>[0]["onSend"];
/** Earlier versions stay readable. A correction becomes a new version, also after FoN accepted one. */
function Sent({ item: i, open, onSend }: { item: OutsideView["items"][number]; open: boolean; onSend: OnSend }) {
  if (i.side !== "them" || !i.revisions.length) return null;
  const valid = i.revisions.findLast((r) => r.answer === "accepted");
  const earlier = i.revisions.slice(0, -1).toReversed();
  return (
    <>
      {valid && valid.n < i.revisions.length ? <small>Version {valid.n} stays valid until FoN accepts the new one.</small> : null}
      {earlier.length ? <details><summary>Earlier versions</summary><ul className="rows">{earlier.map((r) => <li key={r.n}><div><b>Version {r.n}</b><small><When at={r.at} /> · Receipt {r.receipt}{r.text ? ` · ${r.text}` : ""}</small>{r.note ? <small>FoN: {r.note}</small> : null}{r.link ? <a href={r.link} target="_blank" rel="noopener noreferrer">Open version {r.n}</a> : null}</div></li>)}</ul></details> : null}
      {open && (i.state === "submitted" || i.state === "accepted") ? <details><summary aria-label={`Send a new version of ${i.title}`}>Send a new version</summary><SendForm label="What changed" seen={i.revisions.length} onSend={onSend} /></details> : null}
    </>
  );
}

function Stuck({ title, text, onSave }: { title: string; text: string; onSave: (text: string) => Answer }) {
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState("");
  if (text) return <p className="returned">You told FoN what stops you: {text} <button type="button" className="text-button" onClick={() => after(onSave(""), setProblem)}>It is solved</button>{problem ? <span role="alert"> {problem}</span> : null}</p>;
  return (
    <details className="stacked">
      <summary>Something stops me</summary>
      <form className="send-form" onSubmit={(e) => { e.preventDefault(); after(reason.trim() ? onSave(reason) : "Say what stops you.", (no) => { setProblem(no); if (!no) setReason(""); }); }}>
        <textarea rows={2} aria-label={`What stops you: ${title}`} value={reason} onChange={(e) => setReason(e.target.value)} />
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <button className="button button-small">Tell FoN</button>
      </form>
    </details>
  );
}
