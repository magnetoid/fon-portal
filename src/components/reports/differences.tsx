"use client";

import Link from "next/link";
import { useState } from "react";
import { accepted, closeLook, markSeen, mayLook, newFindings, type Found, type Look } from "@/data/reports";
import { changeReports, closeWith, followUp } from "@/data/reports-store";
import { CURRENT_PERSON_ID, personName } from "@/data/work";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";
import { SeverityBadge, upTo } from "./parts";
import type { Screen } from "./reports";

export function Differences({ x }: { x: Screen }) {
  const [following, setFollowing] = useState<Found | null>(null);
  const [closing, setClosing] = useState<{ look: Look; how: "fixed" | "accepted" } | null>(null);
  const fresh = newFindings(x.s, x.found);
  const quiet = x.found.filter((f) => accepted(x.s, f));
  const looks = x.s.looks.filter((l) => l.scope === x.scope && mayLook(l.key, x.may));
  const open = looks.filter((l) => !l.closed);
  const closed = looks.filter((l) => l.closed).toReversed();
  return (
    <>
      <section className="panel" aria-label="New">
        <h2>New</h2>
        <p>Goals that are not reached and sources with gaps. A difference is a question for a person. The portal does not guess the reason.</p>
        {fresh.length ? (
          <ul className="rows">{fresh.map((f) => <li key={f.key}><div><Link href={f.href}><b>{f.title}</b></Link><small>{f.evidence}</small></div><SeverityBadge s={f.severity} />{x.canEdit ? <button type="button" className="button button-small" aria-label={`Give to somebody: ${f.title}`} onClick={() => setFollowing(f)}>Give to somebody</button> : null}</li>)}</ul>
        ) : <p className="empty">Nothing new.</p>}
      </section>
      <section className="panel" aria-label="Somebody looks at it">
        <h2>Somebody looks at it</h2>
        {open.length ? (
          <ul className="rows">{open.map((l) => {
            const now = x.found.find((f) => f.key === l.key);
            return (
              <li key={l.id}><div>
                <Link href={`/projects-tasks?record=${l.taskId}`}><b>{l.title}</b></Link>
                <small>{l.evidence} · {personName(l.ownerId)}, by {upTo(l.due)}</small>
                <small>{now ? (now.evidence === l.evidence ? "Still the same" : `Now: ${now.evidence}`) : "No longer found. It can be closed."}</small>
                {l.seen.length ? <small>Seen by {l.seen.map((a) => personName(a.by)).join(", ")}</small> : null}
                <span className="inline-actions wrap">
                  {l.seen.some((a) => a.by === CURRENT_PERSON_ID) ? null : <button type="button" className="text-button" onClick={() => changeReports((s, act) => markSeen(s, l.id, act))}>I have seen it</button>}
                  {x.canEdit ? <button type="button" className="text-button" onClick={() => setClosing({ look: l, how: "fixed" })}>It is fixed</button> : null}
                  {x.canApprove ? <button type="button" className="text-button" onClick={() => setClosing({ look: l, how: "accepted" })}>Accept it</button> : null}
                </span>
              </div><SeverityBadge s={l.severity} /></li>
            );
          })}</ul>
        ) : <p className="empty">Nobody follows anything now.</p>}
      </section>
      {closed.length || quiet.length ? (
        <section className="panel" aria-label="Closed">
          <h2>Closed</h2>
          {quiet.length ? <p>Accepted ones come back when their figures change.</p> : null}
          <ul className="rows">{closed.map((l) => <li key={l.id}><div><b>{l.title}</b><small>{l.closed!.evidence}</small><small>{l.closed!.how === "fixed" ? "Fixed" : "Accepted"}: {l.closed!.text} · {personName(l.closed!.by)}, <When at={l.closed!.at} /></small></div></li>)}</ul>
        </section>
      ) : null}
      {following ? (
        <FormModal title={following.title} saveLabel="Make a task" initial={{ ownerId: following.ownerId, due: null as string | null }} onClose={() => setFollowing(null)} onSave={(r) => followUp(following, r, x.d.today)}>
          {(r, set) => <><p>{following.evidence}</p><div className="record-fields two stacked"><SelectField label="Who looks at it" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /><DateField label="By" value={r.due} onSave={(due) => set({ due })} /></div></>}
        </FormModal>
      ) : null}
      {closing ? (
        <FormModal title={closing.look.title} saveLabel={closing.how === "fixed" ? "Close as fixed" : "Accept"} initial={{ text: "" }} onClose={() => setClosing(null)} onSave={(r) => closeWith(closing.look.taskId, (s, act) => closeLook(s, closing.look.id, closing.how, r.text, x.found, act))}>
          {(r, set) => <><p>{closing.look.evidence}</p><div className="stacked"><TextField label={closing.how === "fixed" ? "What was done" : "Why it is acceptable"} value={r.text} onChange={(text) => set({ text })} /></div></>}
        </FormModal>
      ) : null}
    </>
  );
}
