"use client";

import { useState } from "react";
import { checkDefaults, type Defaults } from "@/data/settings";
import { updateSettings, useSettings } from "@/data/settings-store";
import { SelectField, TextField } from "../work/fields";

export function DefaultsView() {
  const { defaults } = useSettings();
  // The key starts the form again when the saved values change elsewhere.
  return <DefaultsForm key={JSON.stringify(defaults)} saved={defaults} />;
}

function DefaultsForm({ saved }: { saved: Defaults }) {
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState("");
  const set = (change: Partial<Defaults>) => setDraft({ ...draft, ...change });
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  return (
    <form
      className="panel"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const problem = checkDefaults(draft);
        setError(problem);
        if (!problem) updateSettings({ defaults: draft });
      }}
    >
      <h2>Identity and email defaults</h2>
      <p>Used by new lifecycle messages. Messages already in the outbox stay as they are.</p>
      <div className="record-fields">
        <TextField label="Organisation name" value={draft.organisation} onChange={(organisation) => set({ organisation })} />
        <TextField label="Time zone" value={draft.timeZone} onChange={(timeZone) => set({ timeZone })} />
        <SelectField label="Date and time format" value={draft.format} options={[{ id: "en-GB", label: "English (UK)" }, { id: "en-US", label: "English (US)" }]} onChange={(v) => set({ format: v as Defaults["format"] })} />
        <TextField label="Default delay (minutes)" type="number" min={0} value={Number.isNaN(draft.delay) ? "" : draft.delay} onChange={(v) => set({ delay: v === "" ? NaN : Number(v) })} />
        <TextField label="Default sender address" type="email" value={draft.sender} onChange={(sender) => set({ sender })} />
        <TextField label="Default reply-to address" type="email" value={draft.replyTo} onChange={(replyTo) => set({ replyTo })} />
      </div>
      <label className="check"><input type="checkbox" checked={draft.queue} onChange={(e) => set({ queue: e.target.checked })} /> Queue lifecycle emails in the local outbox</label>
      {error ? <p role="alert" className="field-error">{error}</p> : null}
      <div className="form-actions"><button className="button button-primary" disabled={!changed}>Save workspace defaults</button></div>
    </form>
  );
}
