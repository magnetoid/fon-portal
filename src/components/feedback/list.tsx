"use client";

import { useEffect, useState } from "react";
import { KINDS, type Feedback } from "@/data/feedback";
import { downloadFeedback, markFeedback, pictureOf, removeFeedback, useFeedback } from "@/data/feedback-store";
import { isSignedIn, mayRun } from "@/data/me";
import { CURRENT_PERSON_ID } from "@/data/work";
import { When } from "../shared/activity";
import { ContextView, usePictureAddress } from "./report";

export function FeedbackScreen() {
  const all = useFeedback();
  const [done, setDone] = useState(false);
  const open = all.filter((f) => !f.done);
  const list = done ? all.filter((f) => f.done) : open;
  return (
    <div className="work setup">
      <div className="page-heading">
        <div><h1>Feedback</h1><p>{!isSignedIn() ? "Reports from this browser." : mayRun("company") ? "Reports from everybody who uses the portal." : "Your reports."} Download the open ones and give the file to Claude Code or a developer.</p></div>
        <button type="button" className="button button-primary" disabled={!open.length} onClick={() => void downloadFeedback(open)}>Download open reports</button>
      </div>
      <div className="view-tabs" role="group" aria-label="Show">
        <button type="button" aria-pressed={!done} onClick={() => setDone(false)}>Open ({open.length})</button>
        <button type="button" aria-pressed={done} onClick={() => setDone(true)}>Done ({all.length - open.length})</button>
      </div>
      {list.map((f) => <Item key={f.id} f={f} />)}
      {list.length ? null : <p className="empty">{done ? "Nothing is done yet." : "No open feedback. Use “Give feedback” in your menu, on the screen it is about."}</p>}
    </div>
  );
}

function Item({ f }: { f: Feedback }) {
  const [blob, setBlob] = useState<Blob>();
  const url = usePictureAddress(blob);
  // A report that is only in this browser stays open to its user.
  const runs = !f.by || mayRun("company");
  useEffect(() => { let on = true; if (f.picture) void pictureOf(f).then((b) => { if (on) setBlob(b); }); return () => { on = false; }; }, [f.id, f.picture]);
  return (
    <section className="panel" aria-label={f.text.slice(0, 60)}>
      <header>
        <div><h2>{f.context.title}</h2><p>{KINDS.find((k) => k.id === f.kind)?.label} · {f.context.person || f.context.role} · <When at={f.at} /></p></div>
        <span className={`badge badge-${f.done ? "done" : "review"}`}>{f.done ? "Done" : "Open"}</span>
      </header>
      <p className="feedback-text">{f.text}</p>
      {url ? <a href={url} target="_blank" rel="noreferrer"><img className="feedback-picture" src={url} alt={`The screen when this was reported: ${f.context.title}`} /></a> : null}
      <details className="finance-more"><summary>Page, browser and {f.context.errors.length} {f.context.errors.length === 1 ? "error" : "errors"}</summary><ContextView c={f.context} /></details>
      <div className="inline-actions wrap stacked">
        {runs ? <button type="button" className="button button-small" onClick={() => markFeedback(f.id, !f.done)}>{f.done ? "Open again" : "Mark as done"}</button> : null}
        <button type="button" className="text-button" onClick={() => void downloadFeedback([f])}>Download</button>
        {runs || f.by === CURRENT_PERSON_ID ? <button type="button" className="text-button" onClick={() => { if (window.confirm("Delete this feedback and its picture?")) void removeFeedback(f.id); }}>Delete</button> : null}
      </div>
    </section>
  );
}
