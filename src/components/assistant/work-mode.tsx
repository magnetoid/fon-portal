"use client";

import Link from "next/link";
import { useState } from "react";
import { assetById } from "@/data/media";
import { useMedia } from "@/data/media-store";
import { roomsFor } from "@/data/shared";
import { roomLabel } from "@/data/shared-chat";
import { getEpisodes } from "@/data/setup-store";
import { sendMessage, useShared } from "@/data/shared-store";
import { blocksOf, bringBack, changedSince, handoffText, keepRevision, pageChanges, type Picked, type WorkDraft } from "@/data/work-mode";
import { removeWorkDraft, saveWorkDraft, useWorkDrafts, writeDraft } from "@/data/work-mode-store";
import type { ScopeOption } from "@/data/work";
import { PickFile } from "../media/parts";
import { FormModal } from "../settings/form-modal";
import { FileChip } from "../shared/file-chip";
import { When } from "../shared/activity";
import { toast } from "../toast";
import { useWorkspace } from "../workspace";
import { SelectField, TextField } from "../work/fields";

export const newDraft = (scope: string, from = ""): WorkDraft => ({ id: crypto.randomUUID(), title: from ? "New edition" : "", scope, from, at: new Date().toISOString(), brief: "", decisions: [], files: [], revisions: [], page: null });

export function WorkMode({ openId, onOpen, scope, scopes }: { openId: string; onOpen: (id: string) => void; scope: string; scopes: ScopeOption[] }) {
  const drafts = useWorkDrafts().filter((d) => scopes.some((s) => s.id === d.scope));
  const draft = drafts.find((d) => d.id === openId);
  if (draft) return <Draft key={draft.id} d={draft} scopes={scopes} onBack={() => onOpen("")} />;
  return (
    <div className="assistant-talk">
      <div className="assistant-start">
        <b>Prepare something over time</b>
        <p>A draft keeps the brief, the files and the decisions together. Only you see it until you write it to a page or hand it over.</p>
        <button type="button" className="button button-small button-primary" onClick={() => { const d = newDraft(scope); saveWorkDraft(d); onOpen(d.id); }}>New draft</button>
      </div>
      {drafts.length ? <ul className="rows" aria-label="Your drafts">{drafts.map((d) => <li key={d.id}><div><button type="button" className="text-button" onClick={() => onOpen(d.id)}><b>{d.title || "Untitled draft"}</b></button><small>{scopes.find((s) => s.id === d.scope)?.label} · {d.revisions.length ? `revision ${d.revisions.at(-1)!.n}` : "no revision yet"} · <When at={d.revisions.at(-1)?.at ?? d.at} /></small></div></li>)}</ul> : null}
    </div>
  );
}

function Draft({ d, scopes, onBack }: { d: WorkDraft; scopes: ScopeOption[]; onBack: () => void }) {
  const { pages } = useShared();
  const media = useMedia();
  const [decision, setDecision] = useState("");
  const [step, setStep] = useState<"" | "file" | "write" | "handoff">("");
  const [problem, setProblem] = useState("");
  const page = pages.find((p) => p.id === d.page?.id);
  const set = (change: Partial<WorkDraft>) => { setProblem(""); saveWorkDraft({ ...d, ...change }); };
  const keep = () => { const next = keepRevision(d, new Date().toISOString()); if (typeof next === "string") return setProblem(next); saveWorkDraft(next); toast(`Revision ${next.revisions.at(-1)!.n} kept`); };
  const addDecision = () => { if (decision.trim()) { set({ decisions: [...d.decisions, decision.trim()] }); setDecision(""); } };
  const changes = pageChanges(page?.blocks ?? [], blocksOf(d));
  function write(asNew: boolean) {
    const bad = writeDraft(d, page, asNew);
    setProblem(bad);
    if (!bad) { setStep(""); toast("Page written"); }
  }
  return (
    <div className="assistant-talk work-draft">
      <button type="button" className="text-button" onClick={onBack}>All drafts</button>
      <TextField label="Title" value={d.title} onChange={(title) => set({ title })} />
      <SelectField label="Belongs to" value={d.scope} options={scopes} onChange={(scope) => set({ scope })} />
      {d.from ? <p className="quiet">Starts from {d.from}.</p> : null}
      <label className="field"><span>Brief</span><textarea rows={5} value={d.brief} onChange={(e) => set({ brief: e.target.value })} /></label>
      <section aria-label="Decisions"><h3>Decisions</h3>
        {d.decisions.length ? <ul className="ask-box-files">{d.decisions.map((x, i) => <li key={i}>{x}<button type="button" className="text-button" aria-label={`Remove ${x}`} onClick={() => set({ decisions: d.decisions.filter((_, n) => n !== i) })}>Remove</button></li>)}</ul> : null}
        <form className="add-decision" onSubmit={(e) => { e.preventDefault(); addDecision(); }}><input aria-label="New decision" placeholder="What was decided" value={decision} onChange={(e) => setDecision(e.target.value)} /><button className="button button-small">Add</button></form>
      </section>
      <section aria-label="Files"><h3>Files</h3>
        <p className="inline-actions wrap">{d.files.map((f) => <FileChip key={f.assetId} id={f.assetId} onRemove={() => set({ files: d.files.filter((x) => x !== f) })} />)}<button type="button" className="button button-small" onClick={() => setStep("file")}>Add a file</button></p>
      </section>
      {step === "write" ? (
        <section className="proposal" aria-label="Before it is written">
          <b>{page ? `Changes to “${page.title}”` : `New page in ${scopes.find((s) => s.id === d.scope)?.label}`}</b>
          {changes.removed.map((t, i) => <p key={`r${i}`} className="line-out"><span className="sr-only">Removed: </span>{t}</p>)}
          {changes.added.map((t, i) => <p key={`a${i}`} className="line-in"><span className="sr-only">Added: </span>{t}</p>)}
          {changes.added.length || changes.removed.length ? null : <p className="quiet">The page already says this.</p>}
          {page ? null : <p className="quiet">Everybody who may open pages of this episode will see it.</p>}
          <div className="inline-actions wrap"><button type="button" className="button button-small button-primary" onClick={() => write(false)}>Write it</button>{page ? <button type="button" className="button button-small" onClick={() => write(true)}>Write a new page</button> : null}<button type="button" className="text-button" onClick={() => setStep("")}>Cancel</button></div>
        </section>
      ) : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      <div className="inline-actions wrap">
        <button type="button" className="button button-small button-primary" onClick={keep}>Keep a revision</button>
        <button type="button" className="button button-small" onClick={() => { setProblem(""); setStep("write"); }}>Preview the page</button>
        <button type="button" className="button button-small" onClick={() => setStep("handoff")}>Hand over</button>
        <button type="button" className="text-button" onClick={() => { if (window.confirm("Delete this draft and its revisions? Pages you wrote stay.")) { removeWorkDraft(d.id); onBack(); } }}>Delete</button>
      </div>
      {page ? <p className="quiet">Written to <Link href={`/pages?page=${page.id}`}>{page.title}</Link>.</p> : null}
      {d.revisions.length ? <details className="finance-more"><summary>Revisions ({d.revisions.length}){changedSince(d) ? ", with changes since" : ""}</summary><ul className="rows">{d.revisions.toReversed().map((r) => <li key={r.n}><div><b>Revision {r.n}</b><small><When at={r.at} /> · {r.decisions.length} decisions · {r.files.length} files</small><small>{r.brief.slice(0, 140) || "No brief"}</small></div><button type="button" className="text-button" aria-label={`Bring back revision ${r.n}`} onClick={() => saveWorkDraft(bringBack(d, r.n, new Date().toISOString()))}>Bring back</button></li>)}</ul></details> : null}
      {step === "file" ? <PickFile title="Add a file" scope={d.scope} saveLabel="Add" pin={false} onPick={(r) => { const a = assetById(media, r.assetId); if (a && !d.files.some((f) => f.assetId === a.id)) set({ files: [...d.files, { ...r, name: a.name }] }); }} onClose={() => setStep("")} /> : null}
      {step === "handoff" ? <Handoff d={d} onClose={() => setStep("")} /> : null}
    </div>
  );
}

function Handoff({ d, onClose }: { d: WorkDraft; onClose: () => void }) {
  const { rooms } = useShared();
  const { episodeId } = useWorkspace();
  const swap = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  return (
    <FormModal title={`Hand over ${d.title || "draft"}`} saveLabel="Post in Chat" initial={{ room: "", note: "", brief: false, decisions: [] as number[], files: [] as string[] }} onClose={onClose} onSave={(r) => {
      if (!d.title.trim()) return "Give the draft a title first.";
      if (!rooms.some((x) => x.id === r.room)) return "Choose who gets it.";
      if (!r.brief && !r.decisions.length && !r.files.length) return "Pick what to hand over.";
      sendMessage(r.room, handoffText(d, r, r.note), null, `handoff-${d.id}`, undefined, r.files);
    }}>
      {(r, set) => (
        <>
          <SelectField label="Channel or person" value={r.room} empty="Choose" options={roomsFor(rooms, episodeId).map((x) => ({ id: x.id, label: roomLabel(x, getEpisodes()) + (x.members ? " (private)" : "") }))} onChange={(room) => set({ room })} />
          <fieldset className="checks stacked"><legend>What they get</legend>
            {d.brief.trim() ? <label className="check"><input type="checkbox" checked={r.brief} onChange={() => set({ brief: !r.brief })} /> Brief</label> : null}
            {d.decisions.map((x, i) => <label key={i} className="check"><input type="checkbox" checked={r.decisions.includes(i)} onChange={() => set({ decisions: swap(r.decisions, i) })} /> {x}</label>)}
            {d.files.map((f) => <label key={f.assetId} className="check"><input type="checkbox" checked={r.files.includes(f.assetId)} onChange={() => set({ files: swap(r.files, f.assetId) })} /> {f.name}</label>)}
          </fieldset>
          <div className="stacked"><TextField label="Note" value={r.note} onChange={(note) => set({ note })} /></div>
          <h3>They will read</h3>
          <p className="feedback-text">{handoffText(d, r satisfies Picked, r.note)}</p>
          <p className="quiet stacked">Your conversation with the assistant and the revisions stay with you.</p>
        </>
      )}
    </FormModal>
  );
}
