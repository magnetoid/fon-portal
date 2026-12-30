"use client";

import { useState, type FormEvent } from "react";
import { conflictOf, inForce, isPublic, KNOWLEDGE_ACCESS, KNOWLEDGE_KINDS, KNOWLEDGE_RIGHTS, lookUp, releaseRecord, type Answer, type Audience, type Knowledge } from "@/data/settings";
import { mayRun } from "@/data/me";
import { saveRecord, useSettings } from "@/data/settings-store";
import { formatDate, scopeLabel, type Scope } from "@/data/work";
import { useToday } from "@/data/work-store";
import { useScopes } from "@/data/setup-store";
import { DateField, SelectField, TextField } from "../work/fields";
import { draftFrom } from "@/data/knowledge-review";
import { FormModal } from "./form-modal";
import { KnowledgeReview } from "./knowledge-review";

const newRecord = (scope: Scope): Knowledge => ({ id: crypto.randomUUID(), scope, access: "staff", rights: "internal", owner: "", source: "", reviewBy: null, title: "", text: "", version: 0, released: null, kind: "", from: null, until: null, replaces: "" });

export function KnowledgeView() {
  const { knowledge } = useSettings();
  const scopes = useScopes();
  const own = scopes.filter((s) => mayRun(s.id));
  const today = useToday();
  const [editing, setEditing] = useState<Knowledge | null>(null);
  const [kind, setKind] = useState("");
  function save(k: Knowledge): string | void {
    if (!k.title.trim() || !k.text.trim()) return "Enter a title and the wording.";
    if (!k.owner.trim() || !k.source.trim()) return "Enter an owner and a source, so the fact can be traced.";
    if (k.from && k.until && k.until < k.from) return "The last day is before the first one.";
    const old = knowledge.find((o) => o.id === k.id);
    const sameText = old?.title === k.title && old.text === k.text;
    saveRecord("knowledge", { ...k, version: sameText ? k.version : k.version + 1 });
  }
  return (
    <>
      <KnowledgeReview />
      <section className="panel">
        <header>
          <div><h2>Company knowledge</h2><p>The facts that staff, the assistant and visitors may be given. Do not enter confidential information.</p></div>
          {own.length ? <button type="button" className="button button-primary" onClick={() => setEditing(newRecord(own.some((s) => s.id === "company") ? "company" : own[0].id))}>New record</button> : null}
        </header>
        <div className="view-options"><SelectField label="Kind" value={kind} empty="All" options={KNOWLEDGE_KINDS} onChange={setKind} /></div>
        <ul className="rows">
          {knowledge.filter((k) => !kind || k.kind === kind).map((k) => {
            const draft = k.released?.version !== k.version;
            const other = conflictOf(knowledge, k, today);
            const doubt = other ? `“${other.title}” from ${other.owner} says something else. Visitors get neither, and a person answers.` : k.released && !inForce(knowledge, k, today) ? (k.from && k.from > today ? `Used from ${formatDate(k.from, today)}.` : k.until && k.until < today ? "Its last day has passed. It is no longer used." : "Replaced by a newer record. It is no longer used.") : k.reviewBy && today && k.reviewBy < today ? `Should have been checked by ${formatDate(k.reviewBy, today)}.` : "";
            return (
              <li key={k.id}>
                <div><b>{k.title}</b><small>{k.kind ? `${k.kind} · ` : ""}{scopeLabel(scopes, k.scope)} · {k.owner} · version {k.version}{k.released && draft ? ` · version ${k.released.version} is still in use` : ""}</small>{doubt ? <small className="loss">{doubt}</small> : null}{k.past?.length ? <details><summary>Earlier versions</summary>{k.past.toReversed().map((r) => <p key={r.version}>Version {r.version}: {r.text} {mayRun(k.scope) ? <button type="button" className="text-button" aria-label={`Use version ${r.version} of ${k.title} again`} onClick={() => { if (!draft || window.confirm("This replaces the draft that is not released yet. Go on?")) saveRecord("knowledge", draftFrom(k, r.version)); }}>Use again</button> : null}</p>)}</details> : null}</div>
                <span className="badge">{isPublic(k) ? "Public" : k.released ? "Staff only" : "Draft"}</span>
                {draft && mayRun(k.scope) ? <button type="button" className="button button-small" aria-label={`Release ${k.title}`} onClick={() => saveRecord("knowledge", releaseRecord(k))}>Release</button> : null}
                {mayRun(k.scope) ? <button type="button" className="button button-small" aria-label={`Edit ${k.title}`} onClick={() => setEditing(k)}>Edit</button> : null}
              </li>
            );
          })}
        </ul>
        {editing ? (
          <FormModal title={editing.title || "New record"} initial={editing} saveLabel="Save draft" onClose={() => setEditing(null)} onSave={save}>
            {(k, set) => (
              <>
                <TextField label="Title or question" value={k.title} onChange={(title) => set({ title })} />
                <label className="field stacked"><span>Approved wording, in English</span><textarea rows={5} value={k.text} onChange={(e) => set({ text: e.target.value })} /></label>
                <div className="record-fields stacked">
                  <SelectField label="Belongs to" value={k.scope} options={own} onChange={(scope) => set({ scope })} />
                  <SelectField label="Who may see it" value={k.access} options={KNOWLEDGE_ACCESS} onChange={(access) => set({ access })} />
                  <SelectField label="Use rights" value={k.rights} options={KNOWLEDGE_RIGHTS} onChange={(rights) => set({ rights })} />
                  <TextField label="Owner" value={k.owner} onChange={(owner) => set({ owner })} />
                  <TextField label="Source" value={k.source} onChange={(source) => set({ source })} />
                  <DateField label="Review by" value={k.reviewBy} onSave={(reviewBy) => set({ reviewBy })} />
                  <SelectField label="Kind" value={k.kind ?? ""} empty="Not set" options={KNOWLEDGE_KINDS} onChange={(kind) => set({ kind })} />
                  <DateField label="First day it counts" value={k.from ?? null} onSave={(from) => set({ from })} />
                  <DateField label="Last day it counts" value={k.until ?? null} onSave={(until) => set({ until })} />
                  <SelectField label="Replaces" value={k.replaces ?? ""} empty="Nothing" options={knowledge.filter((x) => x.id !== k.id).map((x) => ({ id: x.id, label: `${x.title}, ${scopeLabel(scopes, x.scope)}` }))} onChange={(replaces) => set({ replaces })} />
                </div>
                <p className="quiet stacked">Visitors see a record only when it is released, set to Public and cleared for public use.</p>
              </>
            )}
          </FormModal>
        ) : null}
      </section>
      <Lookup records={knowledge} />
    </>
  );
}

function Lookup({ records }: { records: Knowledge[] }) {
  const scopes = useScopes();
  const today = useToday();
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState<Scope>("s2-e03");
  const [audience, setAudience] = useState<Audience>("public");
  const [answers, setAnswers] = useState<Answer[] | null>(null);
  function ask(event: FormEvent) {
    event.preventDefault();
    setAnswers(lookUp(records, question, scope, audience, today));
  }
  return (
    <section className="panel">
      <h2>Try a question</h2>
      <p>Finds matching records by their words. The AI that writes answers comes later.</p>
      <form className="view-options" onSubmit={ask}>
        <TextField label="Question" value={question} onChange={(q) => { setQuestion(q); setAnswers(null); }} />
        <SelectField label="Episode" value={scope} options={scopes} onChange={(v) => { setScope(v); setAnswers(null); }} />
        <SelectField label="Ask as" value={audience} options={[{ id: "public", label: "Visitor" }, { id: "staff", label: "Staff" }, { id: "admin", label: "Administrator" }]} onChange={(v) => { setAudience(v as Audience); setAnswers(null); }} />
        <button className="button" disabled={!question.trim()}>Look up</button>
      </form>
      <div role="status">
        {answers?.length === 0 ? <p>No released fact answers this. It would go to a person.</p> : null}
        {answers?.map((a) => <p key={a.id} className="answer">{a.text} <small>{a.title}, version {a.version}{a.draft ? ", draft" : ""} · source: {a.source}</small></p>)}
      </div>
    </section>
  );
}
