"use client";

import { useState } from "react";
import type { Access } from "@/data/portal";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { TextField } from "../work/fields";
import { Modal } from "../work/modal";

type Made = { purpose: "invitation" | "password"; until: string; key: string };
/** Makes a personal link. It shows once: the database keeps only a fingerprint of it, so nobody can look it up later. */
export function LinkDialog({ access, name, onClose }: { access: Access; name: string; onClose: () => void }) {
  const [made, setMade] = useState<Made | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = made ? `${location.origin}/welcome#${made.key}` : "";
  async function make() {
    setBusy(true);
    try {
      const r = await fetch("/api/portal/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access: access.id }) });
      const x = await r.json() as Made & { error?: string };
      setProblem(r.ok ? "" : x.error ?? "No link was made. Try again.");
      if (r.ok) setMade(x);
    } catch { setProblem("No link was made. Check your connection and try again."); }
    setBusy(false);
  }
  const copy = () => navigator.clipboard.writeText(link).then(() => setCopied(true), () => setProblem("Your browser did not copy it. Select the link and copy it yourself."));
  return (
    <Modal label={`Link for ${name}`} onClose={onClose}>
      <div className="record">
        <h1 className="form-title">Link for {name}</h1>
        {!made ? (
          <>
            <p>{access.activated ? "This link sets a new password. It works once, for one day. The old password ends when they use it." : "This link opens the invitation. It works once, and only together with their email address."} A link you made for them before stops working.</p>
            <Problem text={problem} />
            <div className="form-actions"><button type="button" className="button button-primary" disabled={busy} onClick={() => void make()}>{busy ? "One moment…" : "Make the link"}</button></div>
          </>
        ) : (
          <>
            <TextField label="Personal link" value={link} readOnly onChange={() => {}} />
            <p>Send it to {name} yourself. It works until <When at={made.until} />, and you will not see it again here.</p>
            <Problem text={problem} />
            <div className="form-actions"><button type="button" className="button button-primary" onClick={() => void copy()}>{copied ? "Copied" : "Copy the link"}</button></div>
          </>
        )}
      </div>
    </Modal>
  );
}
