"use client";

import { useState } from "react";
import { AI_RIGHTS, AI_ROLES, aiKey, aiMissing, newAiProfile, type AiProfile } from "@/data/setup";
import { saveSetup, useScopes, useSetup } from "@/data/setup-store";
import { useSettings } from "@/data/settings-store";
import { SelectField, TextField } from "../work/fields";

const STEPS = ["Role and owner", "Permissions", "Knowledge", "Instructions", "Test questions", "Review"];

export function AiView() {
  const { ai } = useSetup();
  const { knowledge } = useSettings();
  const scopes = useScopes();
  const [roleId, setRoleId] = useState(AI_ROLES[0].id);
  const [scope, setScope] = useState("company");
  const [step, setStep] = useState(0);
  const role = AI_ROLES.find((r) => r.id === roleId)!;
  const p = ai.find((x) => x.id === aiKey(roleId, scope)) ?? newAiProfile(roleId, scope);
  // Any change needs a new review.
  const set = (change: Partial<AiProfile>) => saveSetup("ai", { ...p, ready: false, ...change });
  const flip = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
  const usable = knowledge.filter((k) => k.released && (k.scope === "company" || k.scope === scope));
  const profile = { ...p, knowledge: p.knowledge.filter((id) => usable.some((k) => k.id === id)) };
  const missing = aiMissing(profile);

  return (
    <section className="panel wizard">
      <p>Prepare the role here. It cannot start working: no AI service is connected, and a person must approve it first.</p>
      <div className="view-options">
        <SelectField label="AI employee" value={roleId} options={AI_ROLES.map((r) => ({ id: r.id, label: r.id }))} onChange={(v) => { setRoleId(v); setStep(0); }} />
        <SelectField label="Works for" value={scope} options={scopes} onChange={(v) => { setScope(v); setStep(0); }} />
        <span className="badge">{p.ready ? "Ready for approval" : ai.includes(p) ? "Draft" : "Not started"}</span>
      </div>
      <ol className="steps">
        {STEPS.map((label, i) => <li key={label}><button type="button" aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}><i>{i + 1}</i> {label}</button></li>)}
      </ol>
      <h2>{STEPS[step]}</h2>
      {step === 0 ? (
        <>
          <dl className="summary"><div><dt>Does</dt><dd>{role.does}</dd></div><div><dt>Never does</dt><dd>{role.never}</dd></div></dl>
          <TextField label="Person responsible for it (full name)" value={p.owner} onChange={(owner) => set({ owner })} />
        </>
      ) : step === 1 ? (
        <>
          {AI_RIGHTS.map((r) => <label key={r.id} className="check"><input type="checkbox" checked={p.rights.includes(r.id)} onChange={(e) => set({ rights: flip(p.rights, r.id, e.target.checked) })} /> {r.label}</label>)}
          <p className="quiet stacked">Sending, publishing, paying and signing always need a person, so they cannot be chosen here.</p>
        </>
      ) : step === 2 ? (
        <>
          {usable.map((k) => <label key={k.id} className="check"><input type="checkbox" checked={p.knowledge.includes(k.id)} onChange={(e) => set({ knowledge: flip(p.knowledge, k.id, e.target.checked) })} /> {k.released!.title}</label>)}
          {usable.length ? null : <p className="empty">No released knowledge fits this episode.</p>}
          <p className="quiet stacked">Only released records from Settings, Company knowledge.</p>
        </>
      ) : step === 3 ? (
        <label className="field"><span>How it should work and write</span><textarea rows={8} value={p.instructions} onChange={(e) => set({ instructions: e.target.value })} /></label>
      ) : step === 4 ? (
        <>
          <p>Use real situations without personal details. Include a case where it should refuse or ask a person.</p>
          {p.tests.map((t, n) => {
            const change = (patch: Partial<typeof t>) => set({ tests: p.tests.map((x, i) => (i === n ? { ...x, ...patch } : x)) });
            return (
              <div key={n} className="entry-row">
                <TextField label={`Question ${n + 1}`} value={t.question} onChange={(question) => change({ question })} />
                <TextField label="Right answer" value={t.expected} onChange={(expected) => change({ expected })} />
                <button type="button" className="text-button" aria-label={`Remove question ${n + 1}`} onClick={() => set({ tests: p.tests.filter((_, i) => i !== n) })}>Remove</button>
              </div>
            );
          })}
          <button type="button" className="button button-small stacked" onClick={() => set({ tests: [...p.tests, { question: "", expected: "" }] })}>Add a question</button>
        </>
      ) : missing.length ? (
        <><p>Before it can be approved:</p><ul className="warnings">{missing.map((m) => <li key={m}>{m}</li>)}</ul></>
      ) : <p role="status">{p.ready ? "Ready. The questions run when an AI service is connected, and then a person decides." : "Everything is filled in."}</p>}
      <div className="form-actions">
        {step ? <button type="button" className="button" onClick={() => setStep(step - 1)}>Back</button> : null}
        {step < 5 ? <button type="button" className="button button-primary" onClick={() => setStep(step + 1)}>Continue</button> : <button type="button" className="button button-primary" disabled={missing.length > 0 || p.ready} onClick={() => set({ ready: true })}>Mark as ready for approval</button>}
      </div>
    </section>
  );
}
