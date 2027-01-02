"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref as ElementRef } from "react";
import { MODELS, type Turn } from "@/data/assistant";
import { addToDraft, draftOf, saveDraft, useAssistant } from "@/data/assistant-store";
import { assetById } from "@/data/media";
import { useMedia } from "@/data/media-store";
import { PickFile } from "../media/parts";
import { SelectField } from "../work/fields";

type Listener = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; abort: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onerror: (e: { error: string }) => void; onend: () => void };
const listenerOf = () => { const w = window as unknown as Record<string, (new () => Listener) | undefined>; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };

/** Speech becomes text in the message box. It is never sent by itself. */
function Dictate({ onText }: { onText: (text: string) => void }) {
  const [on, setOn] = useState(false);
  const [note, setNote] = useState("");
  const active = useRef<Listener | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  function toggle() {
    if (active.current) return active.current.stop();
    const Speech = listenerOf();
    if (!Speech) return setNote("This browser cannot turn speech into text. You can keep typing.");
    const listener = new Speech();
    listener.lang = navigator.language || "en-GB";
    listener.interimResults = false;
    listener.continuous = false;
    listener.onresult = (e) => { onText(Array.from(e.results, (r) => r[0].transcript).join(" ").trim()); setNote("Read the text before you send it."); };
    listener.onerror = (e) => setNote(e.error === "not-allowed" || e.error === "service-not-allowed" ? "The microphone is not allowed. You can keep typing." : "Nothing was heard. Try again, or type.");
    listener.onend = () => { active.current = null; setOn(false); };
    active.current = listener;
    setNote("Your browser may send the sound to its own speech service.");
    setOn(true);
    try { listener.start(); } catch { active.current = null; setOn(false); setNote("The microphone could not start. You can keep typing."); }
  }
  return <><button type="button" className="button button-small" aria-pressed={on} onClick={toggle}>{on ? "Stop" : "Dictate"}</button><small role="status" className="ask-box-note">{note}</small></>;
}

/** One box for the message, files, the tool, the model, dictation and sending. What is typed stays until it is sent. */
export function Composer({ id, label, tools, tool = "", onTool = () => {}, model = "", onModel = () => {}, scope = "", attach = true, field, children, onSend, onStop }: {
  id: string; label: string; /** Without tools there is nothing to choose. */ tools?: readonly { id: string; label: string }[]; tool?: string; onTool?: (tool: string) => void; model?: string; onModel?: (model: string) => void;
  scope?: string; attach?: boolean; field?: ElementRef<HTMLTextAreaElement>; children?: ReactNode; onSend: (text: string, files: Turn["files"]) => string | Promise<string>; /** While an answer is made, this takes the place of sending. */ onStop?: () => void;
}) {
  const text = useAssistant().drafts[id] ?? "";
  const media = useMedia();
  const [files, setFiles] = useState<Turn["files"]>([]);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState("");
  const sending = useRef(false);
  async function submit() {
    if (sending.current) return;
    sending.current = true;
    const sent = onSend(draftOf(id), files), bad = typeof sent === "string" ? sent : await sent;
    sending.current = false;
    setProblem(bad);
    if (!bad) setFiles([]);
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); }
  }
  return (
    <form className="ask-box" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
      <label><span className="sr-only">{label}</span><textarea ref={field} rows={2} placeholder={label} value={text} onKeyDown={onKeyDown} onChange={(e) => { saveDraft(id, e.target.value); setProblem(""); }} /></label>
      {files.length ? <ul className="ask-box-files">{files.map((f) => <li key={f.assetId}>{f.name}<button type="button" className="text-button" aria-label={`Take off ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}>Take off</button></li>)}</ul> : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {tools ? (
        <div className="ask-box-row">
          <SelectField label="Tool" value={tool} options={tools} onChange={onTool} />
          <SelectField label="Model" value={model} options={MODELS} onChange={onModel} />
          {children}
        </div>
      ) : null}
      <div className="ask-box-row">
        <Dictate onText={(t) => { if (t) addToDraft(id, t); }} />
        {attach ? <button type="button" className="button button-small" onClick={() => setPicking(true)}>Attach</button> : null}
        {onStop ? <button key="stop" type="button" className="button button-primary button-small" onClick={onStop}>Stop</button> : <button key="send" className="button button-primary button-small">Send</button>}
      </div>
      {picking ? <PickFile title="Attach a file" scope={scope} saveLabel="Attach" pin={false} onPick={(r) => { const a = assetById(media, r.assetId); if (a && !files.some((f) => f.assetId === a.id)) setFiles([...files, { ...r, name: a.name }]); }} onClose={() => setPicking(false)} /> : null}
    </form>
  );
}
