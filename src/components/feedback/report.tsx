"use client";

import { useEffect, useRef, useState } from "react";
import { feedbackProblem, KINDS, type Context, type FeedbackKind } from "@/data/feedback";
import { addFeedback } from "@/data/feedback-store";
import { isSignedIn } from "@/data/me";
import { fileProblem, TYPES } from "@/data/photo";
import { toast } from "../toast";
import { SelectField } from "../work/fields";
import { Modal } from "../work/modal";
import { canCapture, readPicture, takePicture } from "./capture";

export function usePictureAddress(blob: Blob | null | undefined) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) return setUrl("");
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

/** `first` is the picture that was taken before this form covered the screen. */
export function Report({ context, first, onClose }: { context: Context; first: Blob | null; onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind>("problem");
  const [text, setText] = useState("");
  const [picture, setPicture] = useState(first);
  const [problem, setProblem] = useState("");
  const [away, setAway] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const url = usePictureAddress(picture);

  async function again() {
    setAway(true); // The form leaves the screen, so it is not in the picture.
    const next = await takePicture();
    setAway(false);
    if (next) { setPicture(next); setProblem(""); } else setProblem("No picture was taken. You can choose one from your computer.");
  }
  async function choose(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    const no = fileProblem(file);
    const next = no ? null : await readPicture(file);
    setProblem(next ? "" : no || "This picture could not be opened.");
    if (next) setPicture(next);
  }
  async function save() {
    const no = feedbackProblem(text);
    setProblem(no);
    if (no || busy) return;
    setBusy(true);
    const kept = await addFeedback({ id: crypto.randomUUID(), at: new Date().toISOString(), kind, text: text.trim(), done: false, context }, picture);
    toast(kept ? "Feedback saved" : "Feedback saved, but the picture did not fit");
    onClose();
  }

  if (away) return null;
  return (
    <Modal label="Feedback" onClose={onClose} mayClose={() => !text.trim() || window.confirm("Discard your feedback?")}>
      <form className="record" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h1 className="form-title">Give feedback</h1>
        <SelectField label="About" value={kind} options={KINDS} onChange={(v) => setKind(v as FeedbackKind)} />
        <label className="field"><span>{kind === "problem" ? "What happened, and what did you expect?" : "What would help?"}</span><textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <h3>Picture of the screen</h3>
        {url ? <img className="feedback-picture" src={url} alt="The picture that is saved with your feedback" /> : <p className="quiet">No picture.</p>}
        <div className="inline-actions wrap stacked">
          {canCapture() ? <button type="button" className="button button-small" onClick={() => void again()}>{picture ? "Take it again" : "Take a picture"}</button> : null}
          <button type="button" className="button button-small" onClick={() => input.current?.click()}>Choose a picture</button>
          {picture ? <button type="button" className="text-button" onClick={() => setPicture(null)}>Remove picture</button> : null}
        </div>
        <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label="Picture file" accept={TYPES.join(",")} onChange={(e) => void choose(e.target.files?.[0])} />
        <details className="finance-more stacked"><summary>What is saved with it</summary><ContextView c={context} /></details>
        <p className="quiet stacked">{isSignedIn() ? "You, administrators and people with full access to the company can see it." : "Saved in this browser only."} Remove the picture if it shows something private.</p>
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <div className="form-actions"><button className="button button-primary" disabled={busy}>Save feedback</button></div>
      </form>
    </Modal>
  );
}

export function ContextView({ c }: { c: Context }) {
  const facts = [["Page", `${c.title} · ${c.path}`], ["Open window", c.dialog], ["Episode", c.episode], ["Role", c.role], ["Person", c.person], ["Browser", c.browser], ["Window", c.screen], ["Time zone", c.zone]].filter(([, v]) => v);
  return (
    <div className="feedback-context">
      <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <h4>Errors</h4>
      {c.errors.length ? <ul>{c.errors.map((e, i) => <li key={i}><code>{e.text}</code></li>)}</ul> : <p className="quiet">No errors were noticed.</p>}
      <h4>Last steps</h4>
      {c.steps.length ? <ul>{c.steps.map((s, i) => <li key={i}>{s.text}</li>)}</ul> : <p className="quiet">None.</p>}
    </div>
  );
}
