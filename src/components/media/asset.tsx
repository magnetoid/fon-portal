"use client";

import { FileTextNote } from "../file-hits";
import Link from "next/link";
import { useRef, useState } from "react";
import { addNote, addVersion, allowAgain, approved, askReview, block, editAsset, emptyFile, folderPath, isPlayable, kindLabel, latest, readTime, relink, resolveNote, review, setUse, timeText, versionOf, type Asset, type FileInput } from "@/data/media";
import { useMarketing } from "@/data/marketing-store";
import { changeMedia } from "@/data/media-store";
import { usesOf } from "@/data/creative";
import { useCreative } from "@/data/creative-store";
import { useShared } from "@/data/shared-store";
import { useScopes } from "@/data/setup-store";
import { personName, scopeLabel } from "@/data/work";
import { useWork } from "@/data/work-store";
import { ArtistUseList } from "../artists/artist-use";
import { Area, usageText } from "../artists/parts";
import { When } from "../cases/parts";
import { FileLink, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { FileField } from "../work/file-field";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { AssetFields, FileFields } from "./library";
import { AssetBadge, bigPicture, Thumb, UseFields, type useMediaData } from "./parts";

type Data = ReturnType<typeof useMediaData>;
type Doing = "" | "edit" | "version" | "use" | "approve" | "changes" | "missing" | "withdrawn" | "relink" | "ask";

export function AssetRecord({ a, d }: { a: Asset; d: Data }) {
  const { m, today } = d;
  const scopes = useScopes();
  const [n, setN] = useState(latest(a).n);
  const [doing, setDoing] = useState<Doing>("");
  const [problem, setProblem] = useState("");
  const v = a.versions.find((x) => x.n === n) ?? latest(a);
  const last = v === latest(a);
  const canEdit = d.may(a.scope, "edit");
  const canApprove = d.may(a.scope, "approve");
  const good = approved(a);
  const close = () => setDoing("");
  const uses = usesOf(a.id, m, useCreative(), useShared().pages, useWork(), useMarketing().placements).filter((x) => d.may(x.scope, "read"));
  const { id: _id, versions: _versions, blocked, log, approvalIds: _approvals, ...input } = a;
  return (
    <>
      <section className="panel" aria-label="File">
        <header><div><h2>Version {v.n}{v.n === good?.n ? ", approved" : ""}</h2><p>{kindLabel(a.kind)} · {v.filename} · added by {personName(v.by)}, <When at={v.at} />{v.change ? ` · ${v.change}` : ""}</p></div><AssetBadge a={a} today={today} /></header>
        {blocked ? <p className="returned">{blocked.kind === "missing" ? "The original is not available" : "Withdrawn"}: {blocked.reason} {personName(blocked.by)}, <When at={blocked.at} />. Everything that uses it stays listed below.</p> : null}
        {good && last && good !== v && !blocked ? <p>Version {good.n} is approved and stays in use until this one is.</p> : null}
        <Viewer key={v.n} a={a} n={v.n} canEdit={canEdit} />
        {v.review ? <p>{v.review.answer === "approved" ? "Approved" : "Changes asked"} by {personName(v.review.by)}, <When at={v.review.at} />{v.review.note ? `: ${v.review.note}` : ""}</p> : v.reviewerId ? <p>{personName(v.reviewerId)} reviews this version.</p> : null}
        <p>{v.use.channels.length ? usageText(v.use) : "Nobody wrote yet where it may be used."}</p>
        <ArtistUseList asset={a} version={v} today={today} canEdit={canEdit} />
        <div className="inline-actions wrap">
          {last && !blocked && !v.review && canApprove ? <><button type="button" className="button button-small button-primary" onClick={() => setDoing("approve")}>Approve</button><button type="button" className="button button-small" onClick={() => setDoing("changes")}>Ask for changes</button></> : null}
          {last && canEdit ? <>
            {!v.review && !v.reviewerId && !blocked ? <button type="button" className="button button-small" onClick={() => setDoing("ask")}>Ask for a review</button> : null}
            {blocked?.kind !== "withdrawn" ? <button type="button" className="button button-small" onClick={() => setDoing("version")}>Add a new version</button> : null}
            <button type="button" className="text-button" onClick={() => setDoing("use")}>Change the permission</button>
            {blocked?.kind === "missing" ? <button type="button" className="text-button" onClick={() => setDoing("relink")}>Enter the new address</button> : null}
            {blocked ? null : <button type="button" className="text-button" onClick={() => setDoing("missing")}>The original is gone</button>}
          </> : null}
          {canApprove ? (blocked?.kind === "withdrawn" ? <button type="button" className="text-button" onClick={() => setProblem(changeMedia((s, act) => allowAgain(s, a.id, act)))}>Allow it again</button> : blocked ? null : <button type="button" className="text-button" onClick={() => setDoing("withdrawn")}>Withdraw from use</button>) : null}
          {blocked ? null : <FileLink link={v.link}>Open the original</FileLink>}
        </div>
        {a.kind === "document" && !blocked ? <FileTextNote link={v.link} /> : null}
        <Problem text={problem} />
      </section>
      <div className="two-columns">
        <section className="panel" aria-label="Details">
          <header><h2>Details</h2>{canEdit ? <button type="button" className="text-button" onClick={() => setDoing("edit")}>Edit</button> : null}</header>
          <p>{a.description || "No description."}</p>
          <p className="quiet">{scopeLabel(scopes, a.scope)} · {folderPath(m, a.folderId)} · {personName(a.ownerId)}{a.credit ? ` · made by ${a.credit}` : ""}{a.tags.length ? ` · ${a.tags.join(", ")}` : ""}</p>
          <h3>Versions</h3>
          <ul className="rows">{a.versions.toReversed().map((x) => <li key={x.n}><div><button type="button" className="text-button" aria-pressed={x === v} onClick={() => setN(x.n)}>Version {x.n}</button><small>{x.review ? (x.review.answer === "approved" ? "Approved" : "Changes asked") : x.reviewerId ? "Waiting for review" : "Draft"}{x.notes.length ? ` · ${x.notes.length} ${x.notes.length === 1 ? "note" : "notes"}` : ""}</small></div></li>)}</ul>
          <details className="finance-more"><summary>History</summary><ul className="rows">{log.toReversed().map((x, i) => <li key={i}><div><b>{x.text}</b><small>{personName(x.by)}, <When at={x.at} /></small></div></li>)}</ul></details>
        </section>
        <section className="panel" aria-label="Where it is used">
          <h2>Where it is used</h2>
          {uses.length ? <ul className="rows">{uses.map((x, i) => { const shown = versionOf(m, x.ref); return <li key={i}><div><Link href={x.href}><b>{x.title}</b></Link><small>{x.note} · {shown ? `version ${shown.n}` : "no approved version"}{x.out ? ", already out" : x.ref.pin ? ", kept" : ", follows the newest"}</small></div>{!x.out && x.ref.pin && good && good.n > x.ref.pin ? <span className="badge badge-review">Version {good.n} is approved</span> : null}</li>; })}</ul> : <p className="quiet">Nowhere yet. Put it on a shelf in the <Link href="/asset-library">Asset Library</Link>, or use it in a task or page.</p>}
        </section>
      </div>
      {doing === "edit" ? <FormModal title={`Edit ${a.name}`} initial={input} onClose={close} onSave={(r) => changeMedia((s, act) => editAsset(s, a.id, r, act))}>{(r, set) => <AssetFields m={m} places={scopes.filter((x) => d.may(x.id, "edit"))} r={r} set={set} />}</FormModal> : null}
      {doing === "version" ? <FormModal title={`New version of ${a.name}`} saveLabel="Add" initial={{ file: { ...emptyFile(), use: v.use, reviewerId: v.reviewerId } as FileInput }} onClose={close} onSave={(r) => { const bad = changeMedia((s, act) => addVersion(s, a.id, r.file, act)); if (!bad) setN(v.n + 1); return bad; }}>{(r, set) => <><p>Notes and approval stay with version {v.n}. The new file needs its own review.</p><FileFields change value={r.file} onChange={(file) => set({ file })} /></>}</FormModal> : null}
      {doing === "use" ? <FormModal title="Change the permission" initial={{ use: v.use }} onClose={close} onSave={(r) => changeMedia((s, act) => setUse(s, a.id, r.use, act))}>{(r, set) => <><p>A wider use needs a new review.</p><UseFields value={r.use} onChange={(use) => set({ use })} /></>}</FormModal> : null}
      {doing === "approve" || doing === "changes" ? <FormModal title={doing === "approve" ? `Approve version ${v.n}` : `Ask for changes in version ${v.n}`} saveLabel={doing === "approve" ? "Approve" : "Send back"} initial={{ note: "" }} onClose={close} onSave={(r) => changeMedia((s, act) => review(s, a.id, v.n, doing === "approve" ? "approved" : "changes", r.note, act))}>{(r, set) => <><p>{doing === "approve" ? `For ${v.use.channels.join(", ") || "no use yet"}. Every place that follows the newest version shows this one from now on.` : "The owner sees this in My Work."}</p><Area label={doing === "approve" ? "Note, if you want" : "What has to change"} value={r.note} onChange={(note) => set({ note })} /></>}</FormModal> : null}
      {doing === "missing" || doing === "withdrawn" ? <FormModal title={doing === "missing" ? "The original is gone" : "Withdraw from use"} initial={{ reason: "" }} onClose={close} onSave={(r) => changeMedia((s, act) => block(s, a.id, doing, r.reason, act))}>{(r, set) => <><p>{doing === "missing" ? "The record and its history stay. You can enter a new address later." : "New uses and shared links stop at once. Copies that somebody already has cannot be taken back."}</p><Area label="Why" value={r.reason} onChange={(reason) => set({ reason })} /></>}</FormModal> : null}
      {doing === "relink" ? <FormModal title="New address" initial={{ link: "", preview: "", reviewerId: "" }} onClose={close} onSave={(r) => changeMedia((s, act) => relink(s, a.id, r.link, r.reviewerId, act, r.preview))}>{(r, set) => <div className="record-fields two"><FileField label="Link to the original" value={r.link} onChange={(link) => set({ link, preview: "" })} onFile={(x) => set({ link: x.link, preview: x.preview })} /><SelectField label="Who checks that it is the same file" value={r.reviewerId} empty="Choose" options={OPTIONS.people} onChange={(reviewerId) => set({ reviewerId })} /></div>}</FormModal> : null}
      {doing === "ask" ? <FormModal title="Ask for a review" saveLabel="Ask" initial={{ reviewerId: "" }} onClose={close} onSave={(r) => changeMedia((s) => askReview(s, a.id, r.reviewerId))}>{(r, set) => <SelectField label="Who reviews it" value={r.reviewerId} empty="Choose" options={OPTIONS.people} onChange={(reviewerId) => set({ reviewerId })} />}</FormModal> : null}
    </>
  );
}

/** The file with the notes for this version. In sound and video a note can hold its time. */
function Viewer({ a, n, canEdit }: { a: Asset; n: number; canEdit: boolean }) {
  const v = a.versions.find((x) => x.n === n)!;
  const player = useRef<HTMLVideoElement>(null);
  const [text, setText] = useState("");
  const [time, setTime] = useState("");
  const [problem, setProblem] = useState("");
  const timed = a.kind === "video" || a.kind === "audio";
  const plays = timed && isPlayable(v) && !a.blocked;
  return (
    <div className="viewer">
      <div>{plays ? <video ref={player} src={v.link} poster={v.preview || undefined} controls preload="none" aria-label={a.name} /> : <Thumb v={v} kind={a.kind} src={bigPicture(v)} />}</div>
      <div>
        <h3>Notes on version {n}</h3>
        {v.notes.length ? <ul className="rows">{v.notes.map((x) => <li key={x.id}><div>{x.time !== null ? <button type="button" className="text-button" disabled={!plays} onClick={() => { if (player.current) player.current.currentTime = x.time!; }}>{timeText(x.time)}</button> : null}<b>{x.text}</b><small>{personName(x.by)}, <When at={x.at} /></small></div>{canEdit ? <label className="check"><input type="checkbox" checked={x.resolved} onChange={() => changeMedia((s) => resolveNote(s, a.id, n, x.id))} /> Resolved</label> : <span className="quiet">{x.resolved ? "Resolved" : "Open"}</span>}</li>)}</ul> : <p className="quiet">None yet.</p>}
        {canEdit ? (
          <form className="entry-row" onSubmit={(e) => {
            e.preventDefault();
            const at = timed ? readTime(time) : null;
            const bad = at === undefined ? "Write the time as 1:05." : changeMedia((s, act) => addNote(s, a.id, n, text, at, act));
            setProblem(bad);
            if (!bad) { setText(""); setTime(""); }
          }}>
            <TextField label="Note" value={text} onChange={setText} />
            {timed ? <TextField label="Time, like 1:05" value={time} onFocus={() => !time && player.current?.currentTime && setTime(timeText(player.current.currentTime))} onChange={setTime} /> : null}
            <button className="button button-small">Add</button>
          </form>
        ) : null}
        <Problem text={problem} />
      </div>
    </div>
  );
}
