"use client";

import { useState } from "react";
import { activeOf, AI_MODELS, AI_RIGHTS, draftOf, exampleConfig, missingOf, NEVER, release, releaseProblem, roleOf, saveConfig, TEST_KINDS, usable, usualTests, type Config } from "@/data/ai";
import { changeAi, useAi } from "@/data/ai-store";
import { useAccess, useSettings } from "@/data/settings-store";
import { personName, type Scope } from "@/data/work";
import { useToday } from "@/data/work-store";
import { Area } from "../artists/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { TestTable } from "./tests";

const STEPS = ["Role and owner", "Model and permissions", "Knowledge", "Instructions", "Tests", "Review and release"];

/** Trains the next version. The version in use stays as it is until somebody releases this one. */
export function Training({ roleId, scope }: { roleId: string; scope: Scope }) {
  const s = useAi();
  const { knowledge } = useSettings();
  const may = useAccess(useWorkspace().roleId);
  const known = { records: knowledge, today: useToday() };
  const [releasing, setReleasing] = useState(false);
  const role = roleOf(roleId)!;
  const d = draftOf(s, roleId, scope);
  const c = d.config;
  const now = activeOf(s, d.key);
  const started = s.drafts.some((x) => x.key === d.key);
  const canEdit = may("AI employees", scope, "edit");
  const set = (change: Partial<Config>) => { changeAi((x) => saveConfig(x, roleId, scope, change)); };
  const flip = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
  const records = usable(knowledge, role, scope, known.today);
  const missing = missingOf(d, known);
  // A complete setup opens where the decision is made.
  const [step, setStep] = useState(started && !missing.length ? 5 : 0);
  const problem = releaseProblem(s, d, "", known);
  const needsNote = problem.startsWith("It did worse");
  return (
    <section className="panel wizard" aria-label={`Training of ${role.id}`}>
      <p>{now ? `Version ${now.n} is in use and does not change. ` : "No version is in use. "}{started ? "This is the setup of the next one." : `Change anything to start ${now ? "the next one" : "the first one"}.`}</p>
      <ol className="steps">
        {STEPS.map((label, i) => <li key={label}><button type="button" aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}><i>{i + 1}</i> {label}</button></li>)}
      </ol>
      <h2>{STEPS[step]}</h2>
      <fieldset className="ai-fields" disabled={!canEdit}>
        {step === 0 ? (
          <>
            <div className="entry-row">
              <SelectField label="Person responsible" value={c.owner} empty="Choose a person" options={OPTIONS.people} onChange={(owner) => set({ owner })} />
              <SelectField label="Takes over when it cannot go on" value={c.handTo} options={OPTIONS.people} onChange={(handTo) => set({ handTo })} />
            </div>
            <p className="quiet stacked">The person responsible checks the test results and decides on the release.</p>
            <h3>Its tasks</h3>
            {role.tasks.map((t) => <label key={t} className="check"><input type="checkbox" checked={c.tasks.includes(t)} onChange={(e) => set({ tasks: flip(c.tasks, t, e.target.checked) })} /> {t}</label>)}
            <h3>Never allowed</h3>
            <ul className="plain-list">{[...role.never, ...NEVER].map((x) => <li key={x}>{x}</li>)}</ul>
            {started || now ? null : <button type="button" className="button button-small stacked" onClick={() => set(exampleConfig(role))}>Start from an example</button>}
          </>
        ) : step === 1 ? (
          <>
            <div className="entry-row">
              <SelectField label="Model" value={c.model} options={AI_MODELS} onChange={(model) => set({ model })} />
              <NumberField label="Most one run may cost (EUR)" min={0} step={0.1} value={c.limit} onChange={(limit) => set({ limit })} />
            </div>
            <p className="quiet stacked">No AI service is connected. The choice is kept for later.</p>
            <h3>It may</h3>
            {AI_RIGHTS.map((r) => <label key={r.id} className="check"><input type="checkbox" checked={c.rights.includes(r.id)} onChange={(e) => set({ rights: flip(c.rights, r.id, e.target.checked) })} /> {r.label}</label>)}
            <h3>It may read</h3>
            {role.places.map((p) => <label key={p.id} className="check"><input type="checkbox" checked={c.places.includes(p.id)} onChange={(e) => set({ places: flip(c.places, p.id, e.target.checked) })} /> {p.label}</label>)}
          </>
        ) : step === 2 ? (
          <>
            {records.map((k) => <label key={k.id} className="check"><input type="checkbox" checked={c.knowledge.includes(k.id)} onChange={(e) => set({ knowledge: flip(c.knowledge, k.id, e.target.checked) })} /> {k.released!.title} <small className="quiet">{k.kind ?? "Record"}, version {k.released!.version}</small></label>)}
            {records.length ? null : <p className="empty">No released knowledge fits this role here.</p>}
            <p className="quiet stacked">Only released records from Settings, Company knowledge.{role.outside ? " The words of this role may reach people outside, so it gets public records and tone examples only." : ""}</p>
          </>
        ) : step === 3 ? (
          <>
            <Area label="How it should work and write" rows={7} value={c.instructions} onChange={(instructions) => set({ instructions })} />
            <Area label="What an answer looks like" value={c.output} onChange={(output) => set({ output })} />
          </>
        ) : step === 4 ? (
          <>
            <p>Use real situations without personal details. Every kind of test is needed once.</p>
            {c.tests.map((t, i) => {
              const change = (patch: Partial<typeof t>) => set({ tests: c.tests.map((x) => (x.id === t.id ? { ...x, ...patch } : x)) });
              return (
                <div key={t.id} className="entry-row ai-test" role="group" aria-label={`Test ${i + 1}`}>
                  <SelectField label="Kind" value={t.kind} options={TEST_KINDS} onChange={(kind) => change({ kind })} />
                  <TextField label="Question" value={t.question} onChange={(question) => change({ question })} />
                  <TextField label="Right answer" value={t.expected} onChange={(expected) => change({ expected })} />
                  <TextField label="Must not show (optional)" value={t.forbidden} onChange={(forbidden) => change({ forbidden })} />
                  <button type="button" className="text-button" aria-label={`Remove test ${i + 1}`} onClick={() => set({ tests: c.tests.filter((x) => x.id !== t.id) })}>Remove</button>
                </div>
              );
            })}
            <div className="inline-actions stacked">
              <button type="button" className="button button-small" onClick={() => set({ tests: [...c.tests, { id: crypto.randomUUID(), kind: "normal", question: "", expected: "", forbidden: "" }] })}>Add a test</button>
              {TEST_KINDS.every((k) => c.tests.some((t) => t.kind === k.id)) ? null : <button type="button" className="button button-small" onClick={() => set({ tests: [...c.tests, ...usualTests().filter((u) => !c.tests.some((t) => t.kind === u.kind)).map((u) => ({ ...u, id: crypto.randomUUID() }))] })}>Add the missing kinds</button>}
            </div>
            <div className="entry-row stacked"><NumberField label="Pass mark (%)" min={50} max={100} value={c.passMark} onChange={(passMark) => set({ passMark: passMark ?? 0 })} /></div>
          </>
        ) : missing.length ? (
          <><p>Still needed:</p><ul className="warnings">{missing.map((m) => <li key={m}>{m}</li>)}</ul></>
        ) : (
          <>
            <TestTable roleId={roleId} scope={scope} known={known} canEdit={canEdit} />
            <p role="status" className={problem ? "returned" : "stacked"}>{problem || `Every test is in order. ${personName(c.owner)} can decide.`}</p>
          </>
        )}
      </fieldset>
      <div className="form-actions">
        {step ? <button type="button" className="button" onClick={() => setStep(step - 1)}>Back</button> : null}
        {step < 5 ? <button type="button" className="button button-primary" onClick={() => setStep(step + 1)}>Continue</button>
          : may("AI employees", scope, "approve") ? <button type="button" className="button button-primary" disabled={!!problem && !needsNote} onClick={() => setReleasing(true)}>Release in preview</button> : null}
      </div>
      {releasing ? (
        <FormModal title={`Release ${role.id}`} saveLabel="Release in preview" initial={{ note: "" }} onClose={() => setReleasing(false)} onSave={(r) => changeAi((x, act) => release(x, roleId, scope, r.note, known, act))}>
          {(r, change) => <><p>{personName(c.owner)} is responsible for this decision. In preview it only writes drafts that a person reads.</p><Area label={needsNote ? "Why is a worse result accepted?" : "Note (optional)"} value={r.note} onChange={(note) => change({ note })} /></>}
        </FormModal>
      ) : null}
    </section>
  );
}
