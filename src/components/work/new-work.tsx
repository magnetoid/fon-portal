"use client";

import { useState, type FormEvent } from "react";
import { type Department, type NewWork, type Priority, type Status, type WorkType } from "@/data/work";
import { addWork } from "@/data/work-store";
import { useScopes } from "@/data/setup-store";
import { useWorkspace } from "../workspace";
import { DateField, OPTIONS, SelectField } from "./fields";
import { Modal } from "./modal";

/** The form for a new project or task. It starts in the episode picked in the top bar. */
export function NewWorkForm({ type, status = "backlog", scope, onClose }: { type: WorkType; status?: Status; scope?: string; onClose: () => void }) {
  const { episodeId } = useWorkspace();
  const scopes = useScopes();
  const [work, setWork] = useState<NewWork>({
    type, title: "", status, priority: "Normal", department: "Creative", ownerId: null, due: null, brief: "",
    scope: scope ?? scopes.find((s) => s.id === episodeId)?.id ?? scopes[0]?.id ?? "company",
  });
  const [actions, setActions] = useState("");
  const [error, setError] = useState("");
  const set = (change: Partial<NewWork>) => setWork({ ...work, ...change });
  const hasText = !!(work.title.trim() || work.brief?.trim() || actions.trim());

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = work.title.trim();
    if (!title) {
      setError("Enter a title.");
      event.currentTarget.querySelector("input")?.focus();
      return;
    }
    addWork({ ...work, title, brief: work.brief?.trim() }, actions.split("\n").map((l) => l.trim()).filter(Boolean));
    event.currentTarget.closest("dialog")?.close();
  }

  return (
    <Modal label={`New ${type}`} onClose={onClose} mayClose={() => !hasText || window.confirm(`Discard this ${type}?`)}>
      <form className="record" onSubmit={submit} noValidate>
        <div className="record-title">
          <input autoFocus aria-label="Title" aria-invalid={!!error} placeholder={type === "project" ? "Project title" : "Task title"} value={work.title} onChange={(e) => set({ title: e.target.value })} />
          {error && !work.title.trim() ? <p role="alert" className="field-error">{error}</p> : null}
        </div>
        <div className="record-fields">
          <SelectField label="Status" value={work.status!} options={OPTIONS.status} onChange={(v) => set({ status: v as Status })} />
          <SelectField label="Owner" value={work.ownerId ?? ""} options={OPTIONS.people} empty="No owner" onChange={(v) => set({ ownerId: v || null })} />
          <SelectField label="Priority" value={work.priority!} options={OPTIONS.priority} onChange={(v) => set({ priority: v as Priority })} />
          <DateField label="Due date" value={work.due!} onSave={(due) => set({ due })} />
          <SelectField label="Department" value={work.department!} options={OPTIONS.department} onChange={(v) => set({ department: v as Department })} />
          <SelectField label="Episode" value={work.scope!} options={scopes} onChange={(scope) => set({ scope })} />
        </div>
        <label className="record-section">
          <h2>Brief</h2>
          <textarea rows={3} value={work.brief} onChange={(e) => set({ brief: e.target.value })} />
        </label>
        {type === "project" ? (
          <label className="record-section">
            <h2>Action items</h2>
            <textarea rows={3} placeholder="One task per line…" value={actions} onChange={(e) => setActions(e.target.value)} />
          </label>
        ) : null}
        <div className="form-actions">
          <button className="button button-primary">Save {type}</button>
        </div>
      </form>
    </Modal>
  );
}
