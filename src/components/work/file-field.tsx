"use client";

import { useRef, useState } from "react";
import { ACCEPT, fileNameOf } from "@/data/files";
import { uploadWithPicture, upload, type Uploaded } from "@/data/upload";
import { TextField } from "./fields";

/** Chooses a file and hands over its address. It shows how far the upload is and says what went wrong. With `onFile` it also makes a small picture. */
export function UploadButton({ onLink, onFile, label = "Upload a file", linkKey = "" }: { onLink?: (link: string) => void; onFile?: (file: Uploaded) => void; label?: string; linkKey?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [part, setPart] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  async function send(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    setProblem("");
    setPart(0);
    if (onFile) {
      const r = await uploadWithPicture(file, setPart, linkKey);
      if ("link" in r) { onFile(r); onLink?.(r.link); } else setProblem(r.problem);
    } else {
      const r = await upload(file, setPart, 1000, linkKey);
      if ("link" in r) onLink?.(r.link); else setProblem(r.problem);
    }
    setPart(null);
  }
  return (
    <span className="upload">
      <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={label} accept={ACCEPT} onChange={(e) => void send(e.target.files?.[0])} />
      <button type="button" className="button button-small" disabled={part !== null} onClick={() => input.current?.click()}>{part === null ? label : `Uploading, ${Math.floor(part * 100)}%`}</button>
      {part === null ? null : <progress aria-label="Upload" value={part} max={1} />}
      {problem ? <span role="alert" className="field-error">{problem}</span> : null}
    </span>
  );
}

/** A link to a file: pasted, or made by uploading one. `onFile` gets an uploaded file with its name, its kind and a small picture, instead of `onChange`. */
export function FileField({ label, value, onChange, onFile, linkKey, uploadLabel = "Upload a file" }: { label: string; value: string; onChange: (link: string) => void; onFile?: (file: Uploaded) => void; linkKey?: string; uploadLabel?: string }) {
  const name = fileNameOf(value), latest = useRef({ onChange, onFile });
  // Other fields may be filled in while a file is on its way.
  latest.current = { onChange, onFile };
  return (
    <div className="file-field">
      {name ? <div className="field"><span>{label}</span><span className="inline-actions wrap"><a href={value} target="_blank" rel="noopener noreferrer">{name}</a><button type="button" className="text-button" aria-label={`Take off ${name}`} onClick={() => onChange("")}>Take off</button></span></div>
        : <TextField label={label} type="url" placeholder="https://" value={value} onChange={onChange} />}
      <UploadButton label={name ? "Upload another file" : uploadLabel} linkKey={linkKey} onLink={onFile ? undefined : (link) => latest.current.onChange(link)} onFile={onFile && ((file) => latest.current.onFile!(file))} />
    </div>
  );
}
