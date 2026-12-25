"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { checkEpisode, DEALS, holdersFor, newEpisode, stillOpen, type Episode } from "@/data/setup";
import { removeSetup, saveSetup, useSetup } from "@/data/setup-store";
import { useWorkspace } from "../workspace";
import { DetailFields, HolderFields, RightsTable, WorkPicker } from "./episode-parts";

const STEPS = ["Deal and details", "Responsibilities and rights", "Work scope", "Review and create"];

export function NewEpisode() {
  const { episodes } = useSetup();
  const { setEpisodeId } = useWorkspace();
  const router = useRouter();
  const asked = useSearchParams().get("draft");
  const [blank, setBlank] = useState(() => newEpisode(crypto.randomUUID()));
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [freshStart, setFreshStart] = useState(false);
  const drafts = episodes.filter((e) => e.status === "draft");
  // The draft in the address, else the one started here, else the last one saved.
  const draft = drafts.find((e) => e.id === blank.id) ?? (freshStart ? blank : drafts.find((e) => e.id === asked) ?? drafts.at(-1) ?? blank);
  const saved = drafts.includes(draft);
  const set = (change: Partial<Episode>) => { setError(""); saveSetup("episodes", { ...draft, ...change }); };

  function chooseDeal(dealId: string) {
    const edited = JSON.stringify(draft.holders) !== JSON.stringify(holdersFor(draft.dealId));
    if (edited && !window.confirm("This deal replaces the responsibilities you chose. Continue?")) return;
    set({ dealId, holders: holdersFor(dealId) });
  }
  function startBlank() {
    setBlank(newEpisode(crypto.randomUUID()));
    setFreshStart(true);
    setStep(0);
    setError("");
  }
  function create() {
    const problem = checkEpisode(draft, episodes);
    if (problem) return setError(problem);
    saveSetup("episodes", { ...draft, name: draft.name.trim(), status: "active" });
    setEpisodeId(draft.id);
    router.push(draft.scope.length ? "/setup?view=tasks" : "/setup?view=scope");
  }
  const open = stillOpen(draft);

  return (
    <section className="panel wizard">
      <header>
        <p className="quiet">{saved ? "Draft saved in this browser. It does not change any other episode." : "A draft is saved as soon as you enter something."}</p>
        <div className="inline-actions">
          {saved ? <button type="button" className="text-button" onClick={() => { if (window.confirm(`Delete the draft “${draft.name || "Unnamed episode"}”?`)) { removeSetup("episodes", draft.id); startBlank(); } }}>Delete draft</button> : null}
          <button type="button" className="button button-small" disabled={!saved} onClick={startBlank}>New blank draft</button>
        </div>
      </header>
      {draft.copiedFrom ? <p className="stacked">This draft follows the setup of {draft.copiedFrom}. Nothing in it is agreed yet.</p> : null}
      <ol className="steps">
        {STEPS.map((label, i) => <li key={label}><button type="button" aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}><i>{i + 1}</i> {label}</button></li>)}
      </ol>
      <h2>{STEPS[step]}</h2>
      {step === 0 ? (
        <>
          <fieldset className="deals">
            <legend>Who runs production and entry?</legend>
            {DEALS.map((d) => <label key={d.id}><input type="radio" name="deal" checked={draft.dealId === d.id} onChange={() => chooseDeal(d.id)} /> {d.label}</label>)}
          </fieldset>
          <DetailFields key={draft.id} episode={draft} set={set} />
        </>
      ) : step === 1 ? (
        <>
          <HolderFields episode={draft} set={set} />
          <h3>Revenue rights</h3>
          <RightsTable episode={draft} set={set} />
        </>
      ) : step === 2 ? <WorkPicker episode={draft} set={set} /> : (
        <>
          <dl className="summary">
            <div><dt>Name</dt><dd>{draft.name || "Missing"}</dd></div>
            <div><dt>Permanent ID</dt><dd>{draft.code || "Missing"}</dd></div>
            <div><dt>Deal</dt><dd>{DEALS.find((d) => d.id === draft.dealId)?.label ?? "Not agreed"}</dd></div>
            <div><dt>Work chosen</dt><dd>{draft.scope.length}</dd></div>
          </dl>
          {open.length ? <><h3>Still open</h3><p>You can create the episode now and confirm these later.</p><ul className="chips">{open.map((o) => <li key={o} className="chip">{o}</li>)}</ul></> : <p>Everything is filled in.</p>}
        </>
      )}
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      <div className="form-actions">
        {step ? <button type="button" className="button" onClick={() => setStep(step - 1)}>Back</button> : null}
        {step < 3 ? <button type="button" className="button button-primary" onClick={() => setStep(step + 1)}>Continue</button> : <button type="button" className="button button-primary" onClick={create}>Create episode</button>}
      </div>
    </section>
  );
}
