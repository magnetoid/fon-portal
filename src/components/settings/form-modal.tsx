"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "../toast";
import { Modal } from "../work/modal";

/** Edits a copy of a record. `onSave` returns a message to show, or nothing when it saved, now or later. */
export function FormModal<T extends object>({ title, initial, saveLabel = "Save", onSave, onClose, children }: {
  title: string; initial: T; saveLabel?: string; onSave: (record: T) => string | void | Promise<string | void>; onClose: () => void;
  children: (record: T, set: (change: Partial<T>) => void) => ReactNode;
}) {
  const [record, setRecord] = useState(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const changed = JSON.stringify(record) !== JSON.stringify(initial);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // A form that opened this one must not be sent with it.
    event.stopPropagation();
    if (busy) return;
    const dialog = event.currentTarget.closest("dialog");
    const finish = (problem: string | void) => { if (problem) setError(problem); else { dialog?.close(); toast("Saved"); } };
    const answer = onSave(record);
    if (!(answer instanceof Promise)) return finish(answer);
    setBusy(true);
    void answer.catch(() => "Nothing was saved. Try again.").then((problem) => { setBusy(false); finish(problem); });
  }
  return (
    <Modal label={title} onClose={onClose} mayClose={() => !changed || window.confirm("Discard your changes?")}>
      <form className="record" onSubmit={submit} noValidate>
        <h1 className="form-title">{title}</h1>
        {children(record, (change) => setRecord((now) => ({ ...now, ...change })))}
        {error ? <p role="alert" className="field-error">{error}</p> : null}
        <div className="form-actions"><button className="button button-primary" disabled={busy}>{saveLabel}</button></div>
      </form>
    </Modal>
  );
}
