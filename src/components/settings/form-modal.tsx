"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "../toast";
import { Modal } from "../work/modal";

/** Edits a copy of a record. `onSave` returns a message to show, or nothing when it saved. */
export function FormModal<T extends object>({ title, initial, saveLabel = "Save", onSave, onClose, children }: {
  title: string; initial: T; saveLabel?: string; onSave: (record: T) => string | void; onClose: () => void;
  children: (record: T, set: (change: Partial<T>) => void) => ReactNode;
}) {
  const [record, setRecord] = useState(initial);
  const [error, setError] = useState("");
  const changed = JSON.stringify(record) !== JSON.stringify(initial);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A form that opened this one must not be sent with it.
    event.stopPropagation();
    const problem = onSave(record);
    if (problem) setError(problem);
    else { event.currentTarget.closest("dialog")?.close(); toast("Saved"); }
  }
  return (
    <Modal label={title} onClose={onClose} mayClose={() => !changed || window.confirm("Discard your changes?")}>
      <form className="record" onSubmit={submit} noValidate>
        <h1 className="form-title">{title}</h1>
        {children(record, (change) => setRecord({ ...record, ...change }))}
        {error ? <p role="alert" className="field-error">{error}</p> : null}
        <div className="form-actions"><button className="button button-primary">{saveLabel}</button></div>
      </form>
    </Modal>
  );
}
