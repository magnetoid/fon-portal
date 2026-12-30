"use client";

import Link from "next/link";
import { useState } from "react";
import { addresses, draftProblem, sendProblem, type Mail } from "@/data/mail";
import { removeMail, saveMail, sendMail, useMail } from "@/data/mail-store";
import { assetById, problemWith } from "@/data/media";
import { useCases } from "@/data/cases-store";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, inEpisode, scopeLabel } from "@/data/work";
import { useWork } from "@/data/work-store";
import { PickFile, useMediaData } from "../media/parts";
import { FormModal } from "../settings/form-modal";
import { SuggestChange } from "../settings/suggest-change";
import { toast } from "../toast";
import { useWorkspace } from "../workspace";
import { SelectField, TextField } from "../work/fields";
import { When } from "./activity";
import { FileChip } from "./file-chip";

/** Cases and tasks an email can belong to, as far as this role may open them. */
function useSubjects() {
  const { roleId } = useWorkspace();
  const cases = useCases(roleId), work = useWork();
  return [
    ...cases.map((c) => ({ id: `case:${c.id}`, label: `${c.party}, ${c.code}`, scope: c.scope, href: `/cases?case=${c.id}` })),
    ...work.map((w) => ({ id: `work:${w.id}`, label: w.title, scope: w.scope, href: `/projects-tasks?record=${w.id}` })),
  ];
}

export function MailTab() {
  const { episodeId } = useWorkspace();
  const scopes = useScopes();
  const subjects = useSubjects();
  const [sent, setSent] = useState(false);
  const [editing, setEditing] = useState<Mail | null>(null);
  const mine = useMail().filter((m) => inEpisode(m, episodeId));
  const drafts = mine.filter((m) => !m.sent), gone = mine.filter((m) => m.sent);
  const list = sent ? gone : drafts;
  const scope = scopes.some((s) => s.id === episodeId) ? episodeId : "company";
  const choices = subjects.filter((x) => inEpisode(x, episodeId));
  const start = (): Mail => ({ id: crypto.randomUUID(), to: "", cc: "", subject: "", body: "", scope, about: "", assetIds: [], by: CURRENT_PERSON_ID, at: "", sent: null });
  return (
    <section className="panel" aria-label="Email">
      <header>
        <div><h2>Email</h2><p>For people outside. Staff notes stay in Chat and never go out with an email.</p></div>
        <button type="button" className="button button-primary" onClick={() => setEditing(start())}>New email</button>
      </header>
      <div className="view-tabs" role="group" aria-label="Show">
        <button type="button" aria-pressed={!sent} onClick={() => setSent(false)}>Drafts ({drafts.length})</button>
        <button type="button" aria-pressed={sent} onClick={() => setSent(true)}>Sent ({gone.length})</button>
      </div>
      <ul className="rows">{list.map((m) => <Item key={m.id} m={m} subject={subjects.find((x) => x.id === m.about)} onEdit={() => setEditing(m)} />)}</ul>
      {list.length ? null : <p className="empty">{sent ? "Nothing was sent yet." : "No drafts."}</p>}
      <p className="quiet">No mailbox is connected. Sending is only simulated, and answers cannot arrive yet.</p>
      {editing ? (
        <FormModal title={editing.at ? editing.subject || "Draft" : "New email"} saveLabel="Save draft" initial={editing} onClose={() => setEditing(null)} onSave={(m) => {
          const bad = draftProblem(m);
          if (bad) return bad;
          saveMail({ ...m, scope: subjects.find((x) => x.id === m.about)?.scope ?? m.scope, at: new Date().toISOString() });
          setSent(false);
        }}>
          {(m, set) => (
            <>
              <div className="record-fields two">
                <TextField label="To" value={m.to} onChange={(to) => set({ to })} />
                <TextField label="Copy to" value={m.cc} onChange={(cc) => set({ cc })} />
                <TextField label="Subject" value={m.subject} onChange={(subject) => set({ subject })} />
                <SelectField label="Belongs to" value={m.about} empty="No case or task" options={choices} onChange={(about) => set({ about })} />
              </div>
              <label className="field stacked"><span>Message</span><textarea rows={9} value={m.body} onChange={(e) => set({ body: e.target.value })} /></label>
              <p className="quiet stacked">Add files after you save the draft.</p>
            </>
          )}
        </FormModal>
      ) : null}
    </section>
  );
}

function Item({ m, subject, onEdit }: { m: Mail; subject?: { label: string; href: string }; onEdit: () => void }) {
  const { defaults } = useSettings();
  const scopes = useScopes();
  const media = useMediaData();
  const [picking, setPicking] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [problem, setProblem] = useState("");
  function send() {
    const bad = sendProblem(m, defaults.sender) || m.assetIds.map((id) => {
      const a = assetById(media.m, id);
      const why = !a ? "it no longer exists" : problemWith(media.m, { assetId: id, pin: null }, "", media.today);
      return why ? `${a?.name ?? "A file"} cannot go out: ${why}` : "";
    }).find(Boolean) || "";
    setProblem(bad);
    if (bad) return;
    const files = m.assetIds.map((id) => assetById(media.m, id)?.name).join(", ");
    if (!window.confirm(`Send this email?\n\nFrom: ${defaults.sender}\nTo: ${[...addresses(m.to), ...addresses(m.cc)].join(", ")}\nEpisode: ${scopeLabel(scopes, m.scope)}\nFiles: ${files || "none"}\n\nGmail is not connected, so this is only a simulation.`)) return;
    const no = sendMail(m, defaults.sender);
    setProblem(no);
    if (!no) toast("Simulated. Nothing was sent");
  }
  return (
    <li aria-label={m.subject || "No subject"}>
      <div>
        <b>{m.subject || "No subject"}</b>
        <small>To {addresses(m.to).join(", ") || "nobody yet"} · {scopeLabel(scopes, m.scope)}{m.about ? <> · {subject ? <Link href={subject.href}>{subject.label}</Link> : "a record you cannot open"}</> : null} · <When at={m.sent?.at ?? m.at} /></small>
        {m.assetIds.length ? <p className="inline-actions wrap">{m.assetIds.map((id) => <FileChip key={id} id={id} onRemove={m.sent ? undefined : () => saveMail({ ...m, assetIds: m.assetIds.filter((x) => x !== id) })} />)}</p> : null}
        <details className="finance-more"><summary>Message</summary><p className="feedback-text">{m.body || "Empty."}</p></details>
        {m.sent ? <small>From {m.sent.sender}. {m.sent.result}</small> : null}
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        <div className="inline-actions wrap stacked">
          {m.sent ? null : <><button type="button" className="button button-small" onClick={onEdit}>Edit</button><button type="button" className="button button-small" onClick={() => setPicking(true)}>Attach file</button><button type="button" className="button button-small button-primary" onClick={send}>Check and send</button><button type="button" className="text-button" onClick={() => window.confirm("Delete this draft?") && removeMail(m.id)}>Delete</button></>}
          <button type="button" className="text-button" onClick={() => setSuggesting(true)}>Suggest for company knowledge</button>
        </div>
      </div>
      {picking ? <PickFile title="Attach a file" scope={m.scope} saveLabel="Attach" pin={false} onPick={(r) => { if (!m.assetIds.includes(r.assetId)) saveMail({ ...m, assetIds: [...m.assetIds, r.assetId] }); }} onClose={() => setPicking(false)} /> : null}
      {suggesting ? <SuggestChange text={m.body} scope={m.scope} from={{ kind: "email", label: `Email “${m.subject || "No subject"}”`, href: "/chat?tab=email" }} onClose={() => setSuggesting(false)} /> : null}
    </li>
  );
}
