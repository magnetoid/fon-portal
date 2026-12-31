"use client";

import { useState, type ReactNode } from "react";
import { Problem } from "./purchases/parts";
import { TextField } from "./work/fields";
import { Modal } from "./work/modal";

/** Makes an address with a secret. It shows once: the database keeps only a fingerprint of it, so nobody can look it up later. */
export function LinkOnce<T extends { key: string }>({ title, label, intro, ask, page, after, onClose }: { title: string; label: string; intro: ReactNode; /** Where it is made, and from what. */ ask: [url: string, body: object]; /** The page it opens. */ page: string; after: (made: T) => ReactNode; onClose: () => void }) {
  const [made, setMade] = useState<T | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = made ? `${location.origin}${page}#${made.key}` : "";
  async function make() {
    setBusy(true);
    try {
      const r = await fetch(ask[0], { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ask[1]) });
      const x = await r.json() as T & { error?: string };
      setProblem(r.ok ? "" : x.error ?? "No link was made. Try again.");
      if (r.ok) setMade(x);
    } catch { setProblem("No link was made. Check your connection and try again."); }
    setBusy(false);
  }
  const copy = () => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setProblem("Your browser did not copy it. Select the link and copy it yourself."));
  return (
    <Modal label={title} onClose={onClose}>
      <div className="record">
        <h1 className="form-title">{title}</h1>
        {!made ? (
          <>
            <p>{intro}</p>
            <Problem text={problem} />
            <div className="form-actions"><button type="button" className="button button-primary" disabled={busy} onClick={() => void make()}>{busy ? "One moment…" : "Make the link"}</button></div>
          </>
        ) : (
          <>
            <TextField label={label} value={link} readOnly onChange={() => {}} />
            <p>{after(made)}</p>
            <Problem text={problem} />
            <div className="form-actions"><button type="button" className="button button-primary" onClick={() => void copy()}>{copied ? "Copied" : "Copy the link"}</button></div>
          </>
        )}
      </div>
    </Modal>
  );
}
