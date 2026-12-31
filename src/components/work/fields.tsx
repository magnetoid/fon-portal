"use client";

import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { Select } from "../select";
import { AvatarOf } from "../people/photo";
import { PEOPLE, personName, PRIORITIES, STATUSES, DEPARTMENTS, statusLabel, type Priority, type Status } from "@/data/work";

type Option = { id: string; label: string };
export const OPTIONS = {
  status: STATUSES as readonly Option[],
  /** Read each time: colleagues are known only after sign-in. */
  get people(): Option[] { return PEOPLE.map((p) => ({ id: p.id, label: p.name })); },
  priority: PRIORITIES.map((p) => ({ id: p, label: p })),
  department: DEPARTMENTS.map((d) => ({ id: d, label: d })),
};

/** A labelled drop-down. `empty` adds a first choice with no value. */
export function SelectField({ label, value, options, empty, onChange }: {
  label: string; value: string; options: readonly Option[]; empty?: string; onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value)}>
        {empty ? <option value="">{empty}</option> : null}
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </Select>
    </label>
  );
}

/** The owner of a task. Somebody who was switched off still shows, so the task never looks free by mistake. */
export function OwnerField({ value, onChange, label = "Owner" }: { value: string | null; onChange: (ownerId: string | null) => void; label?: string }) {
  const people = OPTIONS.people;
  return <SelectField label={label} value={value ?? ""} empty="No owner" options={value && !people.some((p) => p.id === value) ? [{ id: value, label: personName(value) }, ...people] : people} onChange={(v) => onChange(v || null)} />;
}

/** A labelled one-line text, number or email box. */
export function TextField({ label, onChange, ...input }: { label: string; onChange: (value: string) => void } & Omit<ComponentProps<"input">, "onChange">) {
  return (
    <label className="field">
      <span>{label}</span>
      <input {...input} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** A labelled number box. Empty means "not known". */
export function NumberField({ label, value, onChange, ...input }: { label: string; value: number | null; onChange: (value: number | null) => void } & Omit<ComponentProps<"input">, "onChange" | "value">) {
  return <TextField label={label} type="number" value={value ?? ""} onChange={(v) => onChange(v === "" ? null : Number(v))} {...input} />;
}

/** Saves as soon as a whole date is picked or typed, and ignores half-typed years. */
export function DateField({ label, value, onSave }: { label: string; value: string | null; onSave: (value: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current && input.current !== document.activeElement) input.current.value = value ?? "";
  }, [value]);
  return (
    <label className="field">
      <span>{label}</span>
      <input
        ref={input}
        type="date"
        defaultValue={value ?? ""}
        onChange={(e) => {
          const next = e.target.value;
          if (!next || next >= "2000") onSave(next || null);
        }}
      />
    </label>
  );
}

/** Text edited in place. Enter (Ctrl/Cmd+Enter in long text) or leaving saves; Escape restores. */
export function InlineText({ label, value, onSave, multiline = false, required = false, placeholder }: {
  label: string; value: string; onSave: (value: string) => void; multiline?: boolean; required?: boolean; placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");

  function save() {
    if (draft === null) return;
    const next = draft.trim();
    if (required && !next) return setError("Enter a title.");
    if (next !== value) onSave(next);
    setDraft(null);
    setError("");
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && draft !== null) {
      // Keep Escape from also closing the record.
      event.preventDefault();
      event.stopPropagation();
      setDraft(null);
      setError("");
    } else if (event.key === "Enter" && (!multiline || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      save();
    }
  }
  const props = {
    "aria-label": label, "aria-invalid": !!error, placeholder, value: draft ?? value, onBlur: save, onKeyDown,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
  };
  return (
    <div className="inline-text">
      {multiline ? <textarea rows={3} {...props} /> : <input {...props} />}
      {error ? <p role="alert" className="field-error">{error}</p> : null}
    </div>
  );
}

export const StatusBadge = ({ status }: { status: Status }) => <span className={`badge badge-${status}`}>{statusLabel(status)}</span>;

export const PriorityMark = ({ priority }: { priority: Priority }) =>
  priority === "High" || priority === "Urgent" ? <span className={`priority priority-${priority.toLowerCase()}`}>{priority}</span> : null;

export function Person({ id }: { id: string | null }) {
  const name = personName(id);
  return (
    <span className="person">
      <AvatarOf id={id} name={name} />
      {name}
    </span>
  );
}
