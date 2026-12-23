"use client";

import { useState } from "react";
import { outsideView, PARTY, say, submit, type Case, type OutsideView } from "@/data/cases";
import { changeCase } from "@/data/cases-store";
import { SendForm } from "./case-view";
import { DueText, StateBadge, When } from "./parts";

/** Draws only what `outsideView` returns. The sending forms let staff rehearse the other side. */
export function OutsidePreview({ c }: { c: Case }) {
  const send = (itemId: string) => (seen: number, input: { text: string; link: string }) => changeCase(c.id, (x, a) => submit(x, itemId, seen, input, a), PARTY);
  return (
    <section className="panel outside" aria-label="What they see">
      <p className="quiet">Preview for staff. Anything you send here is recorded as sent by {c.party}.</p>
      <Outside view={outsideView(c)} onSend={send} onSay={(text) => changeCase(c.id, (x, a) => say(x, "messages", text, a), PARTY)} />
    </section>
  );
}

function Outside({ view, onSend, onSay }: { view: OutsideView; onSend: (itemId: string) => Parameters<typeof SendForm>[0]["onSend"]; onSay: (text: string) => string }) {
  const [text, setText] = useState("");
  const todo = view.closed ? [] : view.items.filter((i) => i.side === "them" && !i.later && !i.waitsFor && (i.state === "requested" || i.state === "returned"));
  const rest = view.items.filter((i) => !todo.includes(i));
  return (
    <>
      <h2>{view.party}</h2>
      <p>{view.code} · {view.stage} · Your FoN contact: {view.contact}</p>
      <h3>For you to do</h3>
      {todo.length ? todo.map((i) => (
        <article key={i.id} className="revision">
          <p><b>{i.title}</b> <StateBadge state={i.state} /> <DueText due={i.due} /></p>
          <p>{i.criteria}</p>
          {i.state === "returned" ? <p className="returned">{i.revisions.at(-1)?.note}</p> : null}
          <SendForm label={i.revisions.length ? "Send the corrected version" : "Your answer"} seen={i.revisions.length} onSend={onSend(i.id)} />
        </article>
      )) : <p className="quiet">Nothing right now.</p>}
      <h3>Everything else</h3>
      <ul className="rows">
        {rest.map((i) => {
          const last = i.revisions.at(-1);
          return (
            <li key={i.id}>
              <div><b>{i.title}</b><small>{last ? <>Version {last.n}, <When at={last.at} /> · Receipt {last.receipt}{last.text ? ` · ${last.text}` : ""}</> : i.waitsFor ? `After “${i.waitsFor}”` : i.later ? "Later" : ""}</small></div>
              {i.side === "fon" ? <span className="badge">From FoN</span> : i.state === "submitted" ? <span className="badge badge-review">FoN is reviewing</span> : <StateBadge state={i.state} />}
            </li>
          );
        })}
      </ul>
      <h3>Shared documents</h3>
      {view.documents.length ? <ul className="rows">{view.documents.map((d) => <li key={d.id}><a href={d.link} target="_blank" rel="noopener noreferrer">{d.title}</a></li>)}</ul> : <p className="quiet">None yet.</p>}
      <h3>Messages</h3>
      <ul className="comments">{view.messages.map((m) => <li key={m.id}><b>{m.from}</b> <When at={m.at} /><p>{m.text}</p></li>)}</ul>
      <form className="send-form" onSubmit={(event) => { event.preventDefault(); if (!onSay(text)) setText(""); }}>
        <textarea rows={2} aria-label="Write to FoN" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="button button-small" disabled={!text.trim()}>Send to FoN</button>
      </form>
    </>
  );
}
