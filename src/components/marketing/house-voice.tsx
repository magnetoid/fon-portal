"use client";

import { useState } from "react";
import { changePress, usePress } from "@/data/marketing-store";
import { approveVoice, removeVoice, saveVoice, voiceOf, type Voice } from "@/data/press";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { TextField } from "../work/fields";
import type { MarketingData } from "./parts";

/** Texts that sound like us, in English. Writers see the approved ones while they write. */
export function HouseVoice({ d }: { d: MarketingData }) {
  const list = voiceOf(usePress());
  const [editing, setEditing] = useState<Pick<Voice, "id" | "title" | "text" | "why"> | null>(null);
  return (
    <details className="panel stacked house-voice">
      <summary><b>House voice</b> <span className="quiet">{list.filter((x) => x.approved).length} approved {list.filter((x) => x.approved).length === 1 ? "example" : "examples"}</span></summary>
      <p>Short English texts that sound like us. Writers see the approved ones next to their own text.</p>
      {list.length ? <ul className="rows">{list.map((x) => (
        <li key={x.id}><div><b>{x.title}</b><p style={{ whiteSpace: "pre-wrap" }}>{x.text}</p>{x.why ? <small>Why it works: {x.why}</small> : null}<small>{x.approved ? <>Approved by {personName(x.approved.by)}, <When at={x.approved.at} /></> : <>Written by {personName(x.by)}, waits for approval</>}</small></div>
          <span className="inline-actions wrap">{d.canApprove && !x.approved ? <button type="button" className="button button-small" onClick={() => changePress((s, act) => approveVoice(s, x.id, act))}>Approve<span className="sr-only"> {x.title}</span></button> : null}{d.canEdit ? <><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit<span className="sr-only"> {x.title}</span></button><button type="button" className="text-button" onClick={() => window.confirm(`Remove the example ${x.title}?`) && changePress((s) => removeVoice(s, x.id))}>Remove<span className="sr-only"> {x.title}</span></button></> : null}</span></li>
      ))}</ul> : <p className="quiet">No example yet.</p>}
      {d.canEdit ? <button type="button" className="button button-small" onClick={() => setEditing({ id: "", title: "", text: "", why: "" })}>Add an example</button> : null}
      {editing ? <FormModal title={editing.id ? `Edit ${editing.title}` : "Add an example"} initial={{ id: editing.id, title: editing.title, text: editing.text, why: editing.why }} onClose={() => setEditing(null)} onSave={(r) => changePress((s, act) => saveVoice(s, r, act))}>{(r, set) => <><TextField label="Name of the example" placeholder="Opening of a release" value={r.title} onChange={(title) => set({ title })} /><Area label="Text in English" rows={6} value={r.text} onChange={(text) => set({ text })} /><Area label="Why it sounds like us" value={r.why} onChange={(why) => set({ why })} /></>}</FormModal> : null}
    </details>
  );
}
/** Beside the text while somebody writes. */
export function VoiceHelp() {
  const list = voiceOf(usePress()).filter((x) => x.approved);
  return list.length ? <details className="finance-more"><summary>How we sound</summary>{list.map((x) => <div key={x.id}><b>{x.title}</b><p style={{ whiteSpace: "pre-wrap" }}>{x.text}</p>{x.why ? <small>{x.why}</small> : null}</div>)}</details> : null;
}
