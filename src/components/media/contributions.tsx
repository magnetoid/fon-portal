"use client";

import Link from "next/link";
import { useState } from "react";
import { acceptFile, closeIntake, declineFile, filesOf, intakeView, kindLabel, KINDS, saveIntake, submitFiles, type Intake, type IntakeInput, type Kind, type SentFile } from "@/data/media";
import { changeMedia } from "@/data/media-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { DueText, When } from "../cases/parts";
import { Badge } from "../production/parts";
import { dateText, FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField, TextField } from "../work/fields";
import { folderOptions } from "./library";
import { assetHref, CHANNEL_OPTIONS, Checks, kindOptions, MediaPage, useMediaData } from "./parts";

const SENT = { waiting: ["Waiting", "review"], accepted: ["In the library", "done"], declined: ["Not accepted", "blocked"] } as const;

export function ContributionsScreen() {
  const d = useMediaData();
  const { m } = d;
  const scopes = useScopes();
  const places = scopes.filter((x) => d.may(x.id, "edit"));
  const [editing, setEditing] = useState<Intake | "new" | null>(null);
  const [seen, setSeen] = useState("");
  const [answering, setAnswering] = useState<null | { x: Intake; f: SentFile; accept: boolean }>(null);
  const list = m.intakes.filter((x) => d.may(x.scope, "read") && inEpisode(x, d.episodeId)).toReversed();
  const start: IntakeInput = editing && editing !== "new" ? editing : { scope: places.find((x) => x.id === d.episodeId)?.id ?? places.find((x) => x.id !== "company")?.id ?? "", title: "", wanted: "", party: "", kinds: ["image"], channels: [], until: null, due: null, ownerId: "creative-lead" };
  return (
    <MediaPage title="Contributions" note="Ask photographers and partners for files, and keep a receipt for everything that comes in." action={places.length ? <button type="button" className="button button-primary" onClick={() => setEditing("new")}>Ask for files</button> : undefined}>
      {list.map((x) => (
        <section key={x.id} className="panel" aria-label={x.title}>
          <header><div><h2>{x.title}</h2><p>{x.code} · {x.party} · {scopeLabel(scopes, x.scope)} · {personName(x.ownerId)} · <DueText due={x.due} /></p></div><Badge colour={x.closed ? "" : "done"}>{x.closed ? "Closed" : "Open"}</Badge></header>
          <p>{x.wanted}</p>
          <p className="quiet">For {x.channels.join(", ")}{x.until ? `, until ${dateText(x.until)}` : ""}.</p>
          {x.receipts.map((r) => (
            <div key={r.code}>
              <h3>{r.code} · {r.credit}, <When at={r.at} /></h3>
              <ul className="rows">{r.files.map((f) => (
                <li key={f.id}>
                  <div>{f.assetId && f.state === "accepted" ? <Link href={assetHref(f.assetId)}><b>{f.name}</b></Link> : <b>{f.name}</b>}<small>{kindLabel(f.kind)}{f.replaces ? ` · replaces ${filesOf(x).find((y) => y.id === f.replaces)?.name}` : ""}{f.note ? ` · ${f.note}` : ""}</small></div>
                  <span className="inline-actions wrap"><FileLink link={f.link} />{f.state === "waiting" && d.may(x.scope, "edit") ? <><button type="button" className="button button-small" onClick={() => setAnswering({ x, f, accept: true })}>Accept</button><button type="button" className="text-button" onClick={() => setAnswering({ x, f, accept: false })}>Decline</button></> : <Badge colour={SENT[f.state][1]}>{SENT[f.state][0]}</Badge>}</span>
                </li>
              ))}</ul>
            </div>
          ))}
          {x.receipts.length ? null : <p className="quiet">Nothing came in yet.</p>}
          <div className="inline-actions wrap"><button type="button" className="button button-small" aria-expanded={seen === x.id} onClick={() => setSeen(seen === x.id ? "" : x.id)}>What they see</button>{d.may(x.scope, "edit") ? <><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit</button><button type="button" className="text-button" onClick={() => changeMedia((s) => closeIntake(s, x.id, !x.closed))}>{x.closed ? "Open again" : "Close"}</button></> : null}</div>
          {seen === x.id ? <Contributor x={x} canEdit={d.may(x.scope, "edit")} /> : null}
        </section>
      ))}
      {list.length ? null : <p className="empty">No requests yet.</p>}
      {editing ? (
        <FormModal title={editing === "new" ? "Ask for files" : `Edit ${editing.title}`} initial={start} onClose={() => setEditing(null)} onSave={(r) => changeMedia((s, act) => saveIntake(s, editing === "new" ? "" : editing.id, r, act))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <TextField label="Title" value={r.title} onChange={(title) => set({ title })} />
                <TextField label="Who sends the files" value={r.party} onChange={(party) => set({ party })} />
                {editing === "new" ? <SelectField label="Episode" value={r.scope} options={places} onChange={(scope) => set({ scope })} /> : null}
                <DateField label="We need them by" value={r.due} onSave={(due) => set({ due })} />
                <SelectField label="Who looks at them" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
                <DateField label="We may use them until" value={r.until} onSave={(until) => set({ until })} />
              </div>
              <Area label="What we need" value={r.wanted} onChange={(wanted) => set({ wanted })} />
              <Checks label="Kinds of files" options={KINDS} value={r.kinds} onChange={(kinds) => set({ kinds: kinds as Kind[] })} />
              <Checks label="Where we will use them" options={CHANNEL_OPTIONS} value={r.channels} onChange={(channels) => set({ channels })} />
            </>
          )}
        </FormModal>
      ) : null}
      {answering ? (
        <FormModal title={answering.accept ? `Accept ${answering.f.name}` : `Decline ${answering.f.name}`} saveLabel={answering.accept ? "Accept" : "Decline"} initial={{ folderId: "", reviewerId: "", note: "" }} onClose={() => setAnswering(null)} onSave={(r) => changeMedia((s, act) => (answering.accept ? acceptFile(s, answering.x.id, answering.f.id, r.folderId, r.reviewerId, act) : declineFile(s, answering.x.id, answering.f.id, r.note)))}>
          {(r, set) => (answering.accept ? <><p>It goes into the library and waits there for a review. Its permission comes from this request.</p><div className="record-fields two"><SelectField label="Folder" value={r.folderId} empty="No folder" options={folderOptions(m)} onChange={(folderId) => set({ folderId })} /><SelectField label="Who reviews it" value={r.reviewerId} empty="Choose" options={OPTIONS.people} onChange={(reviewerId) => set({ reviewerId })} /></div></> : <Area label="What is wrong. They will read this" value={r.note} onChange={(note) => set({ note })} />)}
        </FormModal>
      ) : null}
    </MediaPage>
  );
}

const blank = () => ({ name: "", kind: "image" as Kind, link: "", replaces: "" });
/** Draws only what `intakeView` returns. The page outside must do the same. */
function Contributor({ x, canEdit }: { x: Intake; canEdit: boolean }) {
  const seen = intakeView(x);
  const [credit, setCredit] = useState(seen.party);
  const [declared, setDeclared] = useState(false);
  const [files, setFiles] = useState([blank()]);
  const [problem, setProblem] = useState("");
  const earlier = seen.receipts.flatMap((r) => r.files).filter((f) => !f.replaced);
  return (
    <div className="revision" role="group" aria-label={`What ${seen.party} sees`}>
      <p className="quiet">Preview for staff. Files you send here are recorded as sent by {seen.party}.</p>
      <h3>{seen.title}</h3>
      <p>{seen.wanted}</p>
      <p>FoN will use them for {seen.channels.join(", ")}{seen.until ? `, until ${dateText(seen.until)}` : ""}. Your contact is {seen.contact}.</p>
      {seen.receipts.map((r) => <div key={r.code}><p><b>Receipt {r.code}</b>, <When at={r.at} />. We received {r.files.length} {r.files.length === 1 ? "file" : "files"}:</p><ul className="plain-list">{r.files.map((f) => <li key={f.id}>{f.name}, {f.state === "waiting" ? "we are looking at it" : f.state === "accepted" ? "accepted" : `please send it again: ${f.note}`}</li>)}</ul></div>)}
      {seen.closed ? <p>This request is closed.</p> : (
        <form onSubmit={(e) => { e.preventDefault(); const bad = changeMedia((s, act) => submitFiles(s, x.id, { credit, declared, files }, act.at)); setProblem(bad); if (!bad) { setFiles([blank()]); setDeclared(false); } }}>
          <fieldset className="plain" disabled={!canEdit}>
            <TextField label="Name for the credit" value={credit} onChange={setCredit} />
            {files.map((f, i) => {
              const change = (c: Partial<typeof f>) => setFiles(files.with(i, { ...f, ...c }));
              return <div key={i} className="entry-row" role="group" aria-label={`File ${i + 1}`}><TextField label="Name of the file" value={f.name} onChange={(name) => change({ name })} /><SelectField label="Kind" value={f.kind} options={kindOptions.filter((k) => seen.kinds.includes(k.id))} onChange={(kind) => change({ kind: kind as Kind })} /><TextField label="Link" placeholder="https://" value={f.link} onChange={(link) => change({ link })} />{earlier.length ? <SelectField label="Replaces" value={f.replaces} empty="Nothing, it is new" options={earlier.map((y) => ({ id: y.id, label: y.name }))} onChange={(replaces) => change({ replaces })} /> : null}{files.length > 1 ? <button type="button" className="text-button" onClick={() => setFiles(files.toSpliced(i, 1))}>Remove</button> : null}</div>;
            })}
            <p><button type="button" className="text-button" onClick={() => setFiles([...files, blank()])}>Add another file</button></p>
            <label className="check"><input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} /> I may give FoN these files for the uses above</label>
            <button className="button button-small button-primary">Send the files</button>
          </fieldset>
          <Problem text={problem} />
        </form>
      )}
    </div>
  );
}
