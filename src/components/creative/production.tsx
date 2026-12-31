"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { CHOICES, handIn, notReady, outdated, outputOf, saveOutput, savePiece, stepTitle, stillFine, templateName, type Output, type Piece, type StepId } from "@/data/creative";
import { changeCreative, makeWork } from "@/data/creative-store";
import { assetById, latest } from "@/data/media";
import { embedOf } from "@/data/embed";
import { mayChange, NOT_YOURS } from "@/data/me";
import { FIGMA_TEMPLATES } from "@/data/setup";
import { useSetup } from "@/data/setup-store";
import { CURRENT_PERSON_ID, STATUSES, type Status, type WorkItem } from "@/data/work";
import { updateWork } from "@/data/work-store";
import { Area } from "../artists/parts";
import { DueText } from "../cases/parts";
import { assetHref, CHANNEL_OPTIONS, Checks, PickFile, Thumb } from "../media/parts";
import { FileLink } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { Embed } from "../shared/embed";
import { WaitsHere } from "../shared/waits-here";
import { TimelineView } from "../work/views";
import { DateField, InlineText, OPTIONS, Person, SelectField, StatusBadge, NumberField, TextField } from "../work/fields";
import { artistProblem } from "@/data/artist-use";
import { useArtists } from "@/data/artists-store";
import { ArtistUseList } from "../artists/artist-use";
import { useWorkspace } from "../workspace";
import { BriefChoices, BriefExtras } from "./brief-extras";
import { useCreativeSteps } from "./my-steps";
import { CreativePage, useCreativeData, type CreativeData } from "./parts";

const pieceHref = (p: Piece) => `/creative-production?piece=${p.id}&episode=${p.scope}`;
type Draft = Omit<Output, "quantity"> & { quantity: number | null };

function Waits({ scope }: { scope: string }) {
  const { roleId } = useWorkspace();
  return <WaitsHere steps={useCreativeSteps(roleId, scope, "")} mine={useCreativeSteps(roleId, scope, CURRENT_PERSON_ID).length} />;
}

export function CreativeProductionScreen() {
  const d = useCreativeData("Creative production");
  const { s, m, scope, work, today } = d;
  const asked = useSearchParams().get("piece");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [only, setOnly] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [layout, setLayout] = useState<"list" | "timeline">("list");
  const artists = useArtists();
  const piece = s.pieces.find((p) => p.id === asked && p.scope === scope);
  const task = piece && work.find((w) => w.id === piece.id);
  if (asked) return (
    <CreativePage d={d} title={task?.title ?? "Work not available"} action={<Link href={`/creative-production?episode=${scope}`} className="button">All creative work</Link>}>
      {piece && task ? <PieceRecord key={piece.id} d={d} p={piece} w={task} /> : <p className="empty">It may belong to another episode or browser.</p>}
    </CreativePage>
  );
  const outputs = s.outputs.filter((o) => o.scope === scope);
  const all = s.pieces.filter((p) => p.scope === scope).flatMap((p) => { const w = work.find((x) => x.id === p.id); return w ? [{ p, w }] : []; });
  const waiting = all.filter(({ w }) => w.status === "review").length;
  const rows = all.filter(({ w }) => (!only || w.status === only) && (!ownerId || w.ownerId === ownerId));
  return (
    <CreativePage d={d} title="Creative production" note="What this episode needs, and the work for it. Titles, owners and dates are the same as in Projects & Tasks."
      action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setEditing({ id: "", scope, title: "", templateId: "", quantity: 1, channel: "", size: "", format: "", follows: ["name", "look"] })}>Add what we need</button> : undefined}>
      <Waits scope={scope} />
      <section className="panel" aria-label="What we need">
        <h2>What we need</h2>
        {outputs.length ? <ul className="rows">{outputs.map((o) => { const made = s.pieces.filter((p) => p.outputId === o.id && work.some((w) => w.id === p.id)).length; return (
          <li key={o.id}><div><b>{o.quantity} × {o.title}</b><small>{[o.channel, o.size, o.format, o.templateId && `template ${templateName(o.templateId)}`].filter(Boolean).join(" · ")}{o.follows.length ? ` · follows ${o.follows.map(stepTitle).join(", ").toLowerCase()}` : ""}</small></div>
            <span className="inline-actions wrap">{made === o.quantity ? <span className="quiet">All in Projects &amp; Tasks</span> : d.canEdit ? <button type="button" className="button button-small" onClick={() => makeWork(work, o.id)}>Make {o.quantity - made} {o.quantity - made === 1 ? "task" : "tasks"}</button> : null}{d.canEdit ? <button type="button" className="text-button" onClick={() => setEditing(o)}>Edit</button> : null}</span></li>); })}</ul> : <p className="empty">Nothing yet.</p>}
      </section>
      <section className="panel" aria-label="Creative work">
        <header><h2>Work</h2><Link href="/projects-tasks">Open the board</Link></header>
        <div className="view-options"><SelectField label="Status" value={only} empty="All" options={STATUSES} onChange={setOnly} /><SelectField label="Owner" value={ownerId} empty="All" options={OPTIONS.people} onChange={setOwnerId} /><button type="button" className="toggle" aria-pressed={only === "review"} onClick={() => setOnly(only === "review" ? "" : "review")}>Waiting for review ({waiting})</button><div className="view-tabs push" role="group" aria-label="Layout"><button type="button" aria-pressed={layout === "list"} onClick={() => setLayout("list")}>List</button><button type="button" aria-pressed={layout === "timeline"} onClick={() => setLayout("timeline")}>Timeline</button></div></div>
        {rows.length && layout === "timeline" ? <TimelineView items={rows.map((x) => x.w)} today={today} href={(id) => pieceHref(rows.find((x) => x.p.id === id)!.p)} /> : rows.length ? <ul className="rows">{rows.map(({ p, w }) => { const a = p.result ? assetById(m, p.result.assetId) : undefined; const made = a?.versions.find((v) => v.n === p.result!.pin); const bad = (p.result || outdated(s, p).length ? notReady(s, m, p, today) : "") || (a && made ? artistProblem(artists, a, made, outputOf(s, p).channel, today) : ""); return (
          <li key={p.id} className="idea">{a ? <Thumb v={a.versions.find((v) => v.n === p.result!.pin)} kind={a.kind} /> : null}<div><Link href={pieceHref(p)}><b>{w.title}</b></Link><small><Person id={w.ownerId} /> · <DueText due={w.due} />{p.result ? ` · version ${p.result.pin}` : ""}</small>{bad ? <small className="loss">{bad}</small> : p.result ? <small>Ready to use</small> : null}</div><StatusBadge status={w.status} /></li>); })}</ul> : <p className="empty">{s.pieces.some((p) => p.scope === scope) ? "Nothing matches." : "Make tasks from what you need, and they show here."}</p>}
      </section>
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.title}` : "Add what we need"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeCreative((x) => saveOutput(x, r))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <TextField label="What" placeholder="Announcement poster" value={r.title} onChange={(title) => set({ title })} />
                <NumberField label="How many" min={1} max={50} value={r.quantity} onChange={(quantity) => set({ quantity })} />
                <SelectField label="Where it goes" value={r.channel} empty="Not decided" options={CHANNEL_OPTIONS} onChange={(channel) => set({ channel })} />
                <SelectField label="Company template" value={r.templateId} empty="None" options={FIGMA_TEMPLATES.map((t) => ({ id: t.id, label: t.name }))} onChange={(templateId) => set({ templateId })} />
                <TextField label="Size" placeholder="1080 × 1350" value={r.size} onChange={(size) => set({ size })} />
                <TextField label="File format" placeholder="PNG" value={r.format} onChange={(format) => set({ format })} />
              </div>
              <Checks label="Check it again when these choices change" options={CHOICES.map((x) => ({ id: x.id, label: x.title }))} value={r.follows} onChange={(follows) => set({ follows: follows as StepId[] })} />
            </>
          )}
        </FormModal>
      ) : null}
    </CreativePage>
  );
}

function PieceRecord({ d, p, w }: { d: CreativeData; p: Piece; w: WorkItem }) {
  const { s, m, today, canEdit } = d;
  const { figma } = useSetup();
  const [editing, setEditing] = useState(false);
  const [picking, setPicking] = useState(false);
  const o = outputOf(s, p);
  const old = outdated(s, p);
  const a = p.result ? assetById(m, p.result.assetId) : undefined;
  const made = a?.versions.find((v) => v.n === p.result!.pin);
  const artists = useArtists();
  const bad = notReady(s, m, p, today) || (a && made ? artistProblem(artists, a, made, o.channel, today) : "");
  return (
    <>
      {old.length ? <section className="returned" role="group" aria-label="A choice changed"><p>{old.map(stepTitle).join(", ")} changed since this was made. Look at the work again.</p>{canEdit ? <button type="button" className="button button-small" onClick={() => changeCreative((x) => stillFine(x, p.id))}>I checked it, it still fits</button> : null}</section> : null}
      <section className="panel" aria-label="Task">
        <header><h2>Task</h2><Link href={{ pathname: "/projects-tasks", query: { record: w.id } }}>Open the full task</Link></header>
        {canEdit && !mayChange(w) ? <p className="quiet">{NOT_YOURS}</p> : null}
        <fieldset className="plain" disabled={!canEdit || !mayChange(w)}>
          <InlineText label="Title" required value={w.title} onSave={(title) => updateWork(w.id, { title })} />
          <div className="record-fields"><SelectField label="Status" value={w.status} options={OPTIONS.status} onChange={(status) => updateWork(w.id, { status: status as Status })} /><SelectField label="Owner" value={w.ownerId ?? ""} empty="No owner" options={OPTIONS.people} onChange={(id) => updateWork(w.id, { ownerId: id || null })} /><DateField label="Due date" value={w.due} onSave={(due) => updateWork(w.id, { due })} /></div>
        </fieldset>
      </section>
      <div className="two-columns">
        <section className="panel" aria-label="Brief">
          <header><h2>Brief</h2>{canEdit ? <button type="button" className="text-button" onClick={() => setEditing(true)}>Edit</button> : null}</header>
          <p className="quiet">{[o.title, o.channel, o.size, o.format].filter(Boolean).join(" · ")}</p>
          <h3>Goal</h3><p>{p.objective || "Not written yet."}</p>
          <h3>For whom</h3><p>{p.audience || "Not written yet."}</p>
          <h3>Words on it</h3><p>{p.copy || "Not written yet."}</p>
          {p.design ? <><h3>Working design</h3><Embed url={p.design} name={embedOf(p.design)?.name || w.title} size="small" /></> : null}
          <BriefExtras d={d} p={p} />
          <p className="inline-actions wrap"><FileLink link={figma[o.templateId] ?? ""}>Open the company template</FileLink></p>
        </section>
        <section className="panel" aria-label="Result">
          <h2>Result</h2>
          {a ? <><Thumb v={a.versions.find((v) => v.n === p.result!.pin)} kind={a.kind} /><p><Link href={assetHref(a.id)}><b>{a.name}</b></Link>, version {p.result!.pin}</p></> : null}
          <p className={bad ? "loss" : undefined}>{bad || "Ready to use."}</p>
          {a && made ? <ArtistUseList asset={a} version={made} today={today} /> : null}
          {canEdit ? <div className="inline-actions wrap">{a && latest(a).n > p.result!.pin! ? <button type="button" className="button button-small button-primary" onClick={() => changeCreative((x) => handIn(x, m, p.id, a.id))}>Take version {latest(a).n}</button> : null}<button type="button" className="button button-small" onClick={() => setPicking(true)}>{a ? "Choose another file" : "Hand in a file"}</button></div> : null}
          {a ? <p className="quiet">Notes and the review are on the file, next to the exact version.</p> : null}
        </section>
      </div>
      {editing ? <FormModal title="Brief" initial={p} onClose={() => setEditing(false)} onSave={({ id, objective, audience, copy, design, refs, lessons }) => changeCreative((x) => savePiece(x, { id, objective, audience, copy, design, refs, lessons }))}>{(r, set) => <><Area label="Goal" value={r.objective} onChange={(objective) => set({ objective })} /><Area label="For whom" value={r.audience} onChange={(audience) => set({ audience })} /><Area label="Words on it" rows={4} value={r.copy} onChange={(copy) => set({ copy })} /><TextField label="Link to the working design" placeholder="https://" value={r.design} onChange={(design) => set({ design })} /><BriefChoices d={d} scope={p.scope} refs={r.refs ?? []} lessons={r.lessons ?? []} onChange={set} /><p>Work in a copy of the company template. The template itself never changes from here.</p></>}</FormModal> : null}
      {picking ? <PickFile title="Hand in a file" scope={p.scope} whole pin={false} channel={o.channel} saveLabel="Hand in" onPick={(r) => changeCreative((x) => handIn(x, m, p.id, r.assetId))} onClose={() => setPicking(false)} /> : null}
    </>
  );
}
