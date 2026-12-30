"use client";

import Link from "next/link";
import { useState } from "react";
import { decline, isOpen, isWaiting, postpone, type Suggestion } from "@/data/knowledge-review";
import { actNow, approveSuggestion, decide, useSuggestions } from "@/data/knowledge-review-store";
import { mayRun } from "@/data/me";
import { isPublic } from "@/data/settings";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { formatDate, personName, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { When } from "../shared/activity";
import { DateField, TextField } from "../work/fields";
import { FormModal } from "./form-modal";
import { SuggestChange } from "./suggest-change";

/** What people suggested, beside what the record says today. */
export function KnowledgeReview() {
  const all = useSuggestions();
  const today = useToday();
  const [adding, setAdding] = useState(false);
  const waiting = all.filter((s) => isWaiting(s, today));
  const later = all.filter((s) => isOpen(s) && !waiting.includes(s));
  const done = all.filter((s) => !isOpen(s));
  return (
    <section className="panel" aria-label="Changes to review">
      <header>
        <div><h2>Changes to review</h2><p>{waiting.length ? `${waiting.length} waiting for a decision.` : "Nothing is waiting."} Suggestions come from Chat, email and meetings.</p></div>
        <button type="button" className="button" onClick={() => setAdding(true)}>Suggest a change</button>
      </header>
      {waiting.length ? <ul className="rows">{waiting.map((s) => <Item key={s.id} s={s} />)}</ul> : null}
      {later.length ? <details className="finance-more"><summary>Postponed ({later.length})</summary><ul className="rows">{later.map((s) => <Item key={s.id} s={s} />)}</ul></details> : null}
      {done.length ? <details className="finance-more"><summary>Decided ({done.length})</summary><ul className="rows">{done.map((s) => <Item key={s.id} s={s} />)}</ul></details> : null}
      {adding ? <SuggestChange onClose={() => setAdding(false)} /> : null}
    </section>
  );
}

function Item({ s }: { s: Suggestion }) {
  const { knowledge } = useSettings();
  const scopes = useScopes();
  const today = useToday();
  const [form, setForm] = useState<"" | "approve" | "reject" | "later">("");
  const record = knowledge.find((k) => k.id === s.recordId);
  const open = isOpen(s);
  const before = open ? record?.text ?? "" : s.was;
  const moved = open && !!record && record.version !== s.version;
  const close = () => setForm("");
  return (
    <li aria-label={s.title}>
      <div>
        <b>{s.title}</b>
        <small>{scopeLabel(scopes, s.scope)} · {s.source.href ? <Link href={s.source.href}>{s.source.label}</Link> : s.source.label} · suggested by {personName(s.by)}, <When at={s.at} /></small>
        <dl className="terms"><div><dt>{open ? "Now" : "Before"}</dt><dd>{before || "Not written down yet"}</dd></div><div className="changed"><dt>{s.state === "approved" ? "Approved" : "Suggested"}</dt><dd>{s.text}</dd></div></dl>
        {moved ? <small className="loss">The record changed after this was suggested. Compare again.</small> : null}
        {open && record && isPublic(record) ? <small className="loss">Visitors see this record. Approving changes what they are told.</small> : null}
        {s.state === "later" && s.until ? <small>Postponed until {formatDate(s.until, today)}.</small> : null}
        {s.decided ? <small>{s.state === "approved" ? "Approved" : `Rejected: ${s.reason}`} · {personName(s.decided.by)}, <When at={s.decided.at} /></small> : null}
        {open && mayRun(s.scope) ? <div className="inline-actions wrap stacked"><button type="button" className="button button-small button-primary" onClick={() => setForm("approve")}>Approve or edit</button><button type="button" className="button button-small" onClick={() => setForm("later")}>Decide later</button><button type="button" className="text-button" onClick={() => setForm("reject")}>Reject</button></div> : null}
      </div>
      {form === "approve" ? (
        <FormModal title={`Approve: ${s.title}`} saveLabel="Approve" initial={{ text: s.text, owner: "" }} onClose={close} onSave={(r) => approveSuggestion(knowledge, s, r.text, r.owner)}>
          {(r, set) => (
            <>
              <p><b>It says now:</b> {before || "Not written down yet"}</p>
              <label className="field stacked"><span>Approved wording</span><textarea rows={5} value={r.text} onChange={(e) => set({ text: e.target.value })} /></label>
              {record ? null : <div className="stacked"><TextField label="Owner" value={r.owner} onChange={(owner) => set({ owner })} /></div>}
              <p className="quiet stacked">It is released at once{record ? ", and the wording before it stays under earlier versions" : " for staff"}.</p>
            </>
          )}
        </FormModal>
      ) : form === "reject" ? (
        <FormModal title={`Reject: ${s.title}`} saveLabel="Reject" initial={{ reason: "" }} onClose={close} onSave={(r) => decide(decline(s, r.reason, actNow()))}>{(r, set) => <TextField label="Why" value={r.reason} onChange={(reason) => set({ reason })} />}</FormModal>
      ) : form === "later" ? (
        <FormModal title={`Decide later: ${s.title}`} saveLabel="Postpone" initial={{ until: null as string | null }} onClose={close} onSave={(r) => decide(postpone(s, r.until, today))}>{(r, set) => <DateField label="Bring it back on" value={r.until} onSave={(until) => set({ until })} />}</FormModal>
      ) : null}
    </li>
  );
}
