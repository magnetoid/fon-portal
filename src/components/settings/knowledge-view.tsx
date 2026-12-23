"use client";

import { useState, type FormEvent } from "react";
import { isPublic, KNOWLEDGE_ACCESS, KNOWLEDGE_RIGHTS, lookUp, type Answer, type Knowledge } from "@/data/settings";
import { saveRecord, useSettings } from "@/data/settings-store";
import { scopeLabel, type Scope } from "@/data/work";
import { useScopes } from "@/data/setup-store";
import { DateField, SelectField, TextField } from "../work/fields";
import { FormModal } from "./form-modal";

const newRecord = (): Knowledge => ({ id: crypto.randomUUID(), scope: "company", access: "staff", rights: "internal", owner: "", source: "", reviewBy: null, title: "", text: "", version: 0, released: null });

export function KnowledgeView() {
  const { knowledge } = useSettings();
  const scopes = useScopes();
  const [editing, setEditing] = useState<Knowledge | null>(null);
  function save(k: Knowledge): string | void {
    if (!k.title.trim() || !k.text.trim()) return "Enter a title and the wording.";
    if (!k.owner.trim() || !k.source.trim()) return "Enter an owner and a source, so the fact can be traced.";
    const old = knowledge.find((o) => o.id === k.id);
    const sameText = old?.title === k.title && old.text === k.text;
    saveRecord("knowledge", { ...k, version: sameText ? k.version : k.version + 1 });
  }
  return (
    <>
      <section className="panel">
        <header>
          <div><h2>Company knowledge</h2><p>The facts that staff, the assistant and visitors may be given. Do not enter confidential information.</p></div>
          <button type="button" className="button button-primary" onClick={() => setEditing(newRecord())}>New record</button>
        </header>
        <ul className="rows">
          {knowledge.map((k) => {
            const draft = k.released?.version !== k.version;
            return (
              <li key={k.id}>
                <div><b>{k.title}</b><small>{scopeLabel(scopes, k.scope)} · {k.owner} · version {k.version}{k.released && draft ? ` · version ${k.released.version} is still in use` : ""}</small></div>
                <span className="badge">{isPublic(k) ? "Public" : k.released ? "Staff only" : "Draft"}</span>
                {draft ? <button type="button" className="button button-small" aria-label={`Release ${k.title}`} onClick={() => saveRecord("knowledge", { ...k, released: { title: k.title, text: k.text, version: k.version } })}>Release</button> : null}
                <button type="button" className="button button-small" aria-label={`Edit ${k.title}`} onClick={() => setEditing(k)}>Edit</button>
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
                  <SelectField label="Belongs to" value={k.scope} options={scopes} onChange={(scope) => set({ scope })} />
                  <SelectField label="Who may see it" value={k.access} options={KNOWLEDGE_ACCESS} onChange={(access) => set({ access })} />
                  <SelectField label="Use rights" value={k.rights} options={KNOWLEDGE_RIGHTS} onChange={(rights) => set({ rights })} />
                  <TextField label="Owner" value={k.owner} onChange={(owner) => set({ owner })} />
                  <TextField label="Source" value={k.source} onChange={(source) => set({ source })} />
                  <DateField label="Review by" value={k.reviewBy} onSave={(reviewBy) => set({ reviewBy })} />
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
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState<Scope>("s2-e03");
  const [audience, setAudience] = useState<"staff" | "public">("public");
  const [answers, setAnswers] = useState<Answer[] | null>(null);
  function ask(event: FormEvent) {
    event.preventDefault();
    setAnswers(lookUp(records, question, scope, audience));
  }
  return (
    <section className="panel">
      <h2>Try a question</h2>
      <p>Finds matching records by their words. The AI that writes answers comes later.</p>
      <form className="view-options" onSubmit={ask}>
        <TextField label="Question" value={question} onChange={(q) => { setQuestion(q); setAnswers(null); }} />
        <SelectField label="Episode" value={scope} options={scopes} onChange={(v) => { setScope(v); setAnswers(null); }} />
        <SelectField label="Ask as" value={audience} options={[{ id: "public", label: "Visitor" }, { id: "staff", label: "Staff" }]} onChange={(v) => { setAudience(v as "staff" | "public"); setAnswers(null); }} />
        <button className="button" disabled={!question.trim()}>Look up</button>
      </form>
      <div role="status">
        {answers?.length === 0 ? <p>No released fact answers this. It would go to a person.</p> : null}
        {answers?.map((a) => <p key={a.id} className="answer">{a.text} <small>{a.title}, version {a.version}{a.draft ? ", draft" : ""} · source: {a.source}</small></p>)}
      </div>
    </section>
  );
}
