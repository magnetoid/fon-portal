"use client";

import Link from "next/link";
import { useState } from "react";
import { FIELD_LABEL, MODELS, sourceGone, TOOLS, valueText, type Proposal, type Turn, type World } from "@/data/assistant";
import { confirm, drop } from "@/data/assistant-store";
import { When } from "../cases/parts";
import { assetHref } from "../media/parts";
import { Badge } from "../production/parts";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";

/** What the person confirms. Every field is shown, and the text can be corrected first. */
function Offer({ p, id, world }: { p: Proposal; id: string; world: World }) {
  const [r, setR] = useState(p);
  const set = (change: Partial<Proposal>) => setR({ ...r, ...change } as Proposal);
  if (p.state === "dropped") return <p className="quiet">Not used. Nothing was changed.</p>;
  if (p.state === "applied") return <p><Badge colour="done">Applied</Badge> {p.kind === "task" ? "The task was added." : p.kind === "page" ? "The page was saved." : p.kind === "idea" ? "The idea was saved. Nobody has chosen it yet." : `${FIELD_LABEL[p.field]} is now ${valueText(p.field, p.to, world.today)}.`} <Link href={p.href}>Open it</Link></p>;
  const label = { task: "Add the task", change: "Make the change", page: "Save as a page", idea: "Save as an idea" }[p.kind];
  return (
    <form className="proposal" aria-label={label} onSubmit={(e) => { e.preventDefault(); confirm(id, r, world); }} noValidate>
      {r.kind === "change" ? (
        <dl className="terms"><div><dt>Task</dt><dd>{r.title}</dd></div><div className="changed"><dt>{FIELD_LABEL[r.field]}</dt><dd>{valueText(r.field, r.to, world.today)}<small>Before: {valueText(r.field, r.from, world.today)}</small></dd></div></dl>
      ) : (
        <>
          <TextField label="Title" value={r.title} onChange={(title) => set({ title })} />
          {r.kind === "idea" ? <label className="field"><span>Idea</span><textarea rows={3} value={r.text} onChange={(e) => set({ text: e.target.value })} /></label> : <SelectField label="Belongs to" value={r.scope} options={world.scopes} onChange={(scope) => set({ scope })} />}
          {r.kind === "task" ? <div className="ask-box-row"><SelectField label="Owner" value={r.ownerId} empty="No owner" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /><DateField label="Due date" value={r.due} onSave={(due) => set({ due })} /></div> : null}
        </>
      )}
      {p.state === "failed" ? <p role="alert" className="field-error">{p.result}</p> : null}
      <div className="inline-actions wrap"><button className="button button-primary button-small">{p.state === "failed" ? "Try again" : label}</button><button type="button" className="text-button" onClick={() => drop(id, p)}>Do not use it</button></div>
    </form>
  );
}

const STATE = { answer: null, draft: ["Draft", "in-progress"], waiting: ["Waiting for you", "review"], failed: ["Not done", "blocked"] } as const;
export function TurnView({ t, id, world, onAgain, onWork }: { t: Turn; id: string; world: World; onAgain: (t: Turn) => void; onWork?: (from: string) => void }) {
  const { reply: r, place } = t;
  const gone = sourceGone(r, world.knowledge, world.audience);
  const state = r.proposal && r.proposal.state !== "waiting" && r.state === "waiting" ? null : STATE[r.state];
  const at = [place.name || place.page, place.scope === "all" ? "" : world.scopes.find((s) => s.id === place.scope)?.label].filter(Boolean).join(" · ");
  return (
    <>
      <li className="own"><p>{t.text}</p>{t.files.length ? <p>{t.files.map((f) => <Link key={f.assetId} href={assetHref(f.assetId)}>{f.name}</Link>)}</p> : null}<small>{at ? `${at} · ` : ""}{t.tool === "work" ? "" : `${TOOLS.find((x) => x.id === t.tool)?.label} · `}<When at={t.at} /></small></li>
      <li aria-label="Assistant">
        {gone ? <p className="quiet">This answer used a source you can no longer open, so it is hidden.</p> : (
          <>
            {state ? <Badge colour={state[1]}>{state[0]}</Badge> : null}
            <p>{r.text}</p>
            {t.files.length ? <p className="quiet">I cannot read files yet. They stay with your message.</p> : null}
            {r.points.length ? <ul>{r.points.map((x, i) => <li key={i}>{x.href ? <Link href={x.href}><b>{x.text}</b></Link> : <span>{x.text}</span>}{x.note ? <small>{x.note}</small> : null}</li>)}</ul> : null}
            {r.edition && onWork ? <button type="button" className="button button-small" onClick={() => onWork(r.edition!.name)}>Draft a new edition from this</button> : null}
            {r.more ? <p className="quiet">And {r.more} more. Choose “Detailed” to see them, or open <Link href="/my-work">My Work</Link>.</p> : null}
            {r.sources.length ? <p className="quiet">From: {r.sources.map((s) => `${s.title}, version ${s.version}${s.draft ? " (draft)" : ""}, ${s.from}`).join("; ")}</p> : null}
            {r.proposal ? <Offer key={`${r.proposal.id} ${r.proposal.state}`} p={r.proposal} id={id} world={world} /> : null}
          </>
        )}
        {gone || r.state === "failed" ? <button type="button" className="text-button" onClick={() => onAgain(t)}>Ask again</button> : null}
        <small>{MODELS.find((m) => m.id === t.model)?.label ?? "Assistant"}</small>
      </li>
    </>
  );
}
