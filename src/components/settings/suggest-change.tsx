"use client";

import { mayRead } from "@/data/settings";
import { SOURCES } from "@/data/knowledge-review";
import { addSuggestion } from "@/data/knowledge-review-store";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { useWorkspace } from "../workspace";
import { SelectField, TextField } from "../work/fields";
import { FormModal } from "./form-modal";

/** Sends a wording to the review list. `from` is filled when it starts from a message; otherwise the person says where it was heard. */
export function SuggestChange({ text = "", scope = "company", from, onClose }: { text?: string; scope?: string; from?: { kind: string; label: string; href: string }; onClose: () => void }) {
  const { knowledge } = useSettings();
  const { roleId } = useWorkspace();
  const scopes = useScopes();
  const open = knowledge.filter((k) => mayRead(k, roleId === "full" ? "admin" : "staff"));
  return (
    <FormModal title="Suggest a change to company knowledge" saveLabel="Send for review" onClose={onClose}
      initial={{ recordId: "", title: "", text, scope, kind: from?.kind ?? "meeting", label: from?.label ?? "" }}
      onSave={(r) => addSuggestion(knowledge, { recordId: r.recordId, scope: r.scope, title: r.title, text: r.text, source: from ?? { kind: r.kind, label: r.label, href: "" } })}>
      {(r, set) => {
        const now = open.find((k) => k.id === r.recordId);
        return (
          <>
            <SelectField label="What does it change?" value={r.recordId} empty="Nothing yet, it is a new fact" options={open.map((k) => ({ id: k.id, label: k.title }))} onChange={(recordId) => set({ recordId })} />
            {now ? <p className="stacked"><b>It says now:</b> {now.text}</p> : <div className="record-fields two stacked"><TextField label="Title or question" value={r.title} onChange={(title) => set({ title })} /><SelectField label="Belongs to" value={r.scope} options={scopes} onChange={(x) => set({ scope: x })} /></div>}
            <label className="field stacked"><span>New wording</span><textarea rows={4} value={r.text} onChange={(e) => set({ text: e.target.value })} /></label>
            {from ? <p className="quiet stacked">From: {from.label}</p> : <div className="record-fields two stacked"><SelectField label="Heard in" value={r.kind} options={SOURCES} onChange={(kind) => set({ kind })} /><TextField label="Which one, and when" value={r.label} onChange={(label) => set({ label })} /></div>}
            <p className="quiet stacked">An administrator reads it first. Until then nothing changes.</p>
          </>
        );
      }}
    </FormModal>
  );
}
