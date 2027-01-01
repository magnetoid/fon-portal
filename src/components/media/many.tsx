"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { approved, COLLECTIONS, inside, kindLabel, latest, type Asset, type Media } from "@/data/media";
import { favouriteMany, filesCsv, folderTree, moveMany, shareMany, shelveMany, tagMany } from "@/data/media-many";
import { changeMedia } from "@/data/media-store";
import { downloadCsv } from "@/data/csv";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, personName, scopeLabel } from "@/data/work";
import { usageText } from "../artists/parts";
import { dateText, Problem } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";
import { folderOptions } from "./library";
import { PackageModal } from "./package";
import { AssetBadge, assetHref, CHANNEL_OPTIONS, packageOf, type useMediaData } from "./parts";

/** All folders with the number of files in and below each one. */
export function FolderTree({ m, assets, value, onChange }: { m: Media; assets: Asset[]; value: string; onChange: (id: string) => void }) {
  const [text, setText] = useState("");
  const tree = folderTree(m, text);
  const count = (id: string) => { const ids = inside(m, id); return assets.filter((a) => ids.includes(a.folderId)).length; };
  return (
    <aside aria-label="Folders">
      <TextField label="Filter folders" type="search" value={text} onChange={setText} />
      <ul className="folder-tree">
        <li><button type="button" aria-pressed={!value} onClick={() => onChange("")}>All folders <small>{assets.length}</small></button></li>
        {tree.map(({ folder, depth }) => <li key={folder.id} style={{ paddingLeft: depth * 14 }}><button type="button" aria-pressed={value === folder.id} onClick={() => onChange(folder.id)}>{folder.name} <small>{count(folder.id)}</small></button></li>)}
      </ul>
      {tree.length ? null : <p className="quiet">No folder has this name.</p>}
    </aside>
  );
}

export function FileTable({ m, found, chosen, tick, today, star }: { m: Media; found: Asset[]; chosen: string[]; tick: (id: string) => void; today: string; star: (a: Asset) => ReactNode }) {
  const scopes = useScopes();
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Files">
      <table className="work-table">
        <thead><tr>{["Choose", "Name", "Kind", "State", "Folder", "Owner", "Where it may be used", "Changed", "Favourite"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{found.map((a) => { const v = latest(a); return (
          <tr key={a.id}><td><input type="checkbox" aria-label={`Choose ${a.name}`} checked={chosen.includes(a.id)} onChange={() => tick(a.id)} /></td><th scope="row"><Link href={assetHref(a.id)}>{a.name}</Link><small>Version {v.n} · {scopeLabel(scopes, a.scope)}</small></th><td>{kindLabel(a.kind)}</td><td><AssetBadge a={a} today={today} /></td><td>{m.folders.find((f) => f.id === a.folderId)?.name ?? "–"}</td><td>{personName(a.ownerId)}</td><td>{v.use.channels.length ? usageText(v.use) : "–"}</td><td>{dateText(v.at.slice(0, 10))}</td><td>{star(a)}</td></tr>); })}</tbody>
      </table>
    </div>
  );
}

type Doing = "" | "package" | "move" | "words" | "shelf" | "share";
/** One change for all chosen files. When one of them cannot follow, nothing changes and the answer names it. */
export function ManyFiles({ d, found, chosen, setChosen }: { d: ReturnType<typeof useMediaData>; found: Asset[]; chosen: string[]; setChosen: (ids: string[]) => void }) {
  const { m, today } = d;
  const scopes = useScopes();
  const [doing, setDoing] = useState<Doing>("");
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");
  if (!found.length) return null;
  const files = found.filter((a) => chosen.includes(a.id));
  const n = files.length, count = `${n} ${n === 1 ? "file" : "files"}`;
  const edits = files.every((a) => d.may(a.scope, "edit"));
  const shelves = scopes.filter((x) => x.id !== "company" && d.may(x.id, "edit"));
  const shares = scopes.filter((x) => d.may(x.id, "share"));
  // Files of one episode go to that episode. Company files may go anywhere.
  const own = files.find((a) => a.scope !== "company")?.scope ?? d.episodeId;
  const first = (list: { id: string }[]) => list.find((x) => x.id === own)?.id ?? "";
  const close = () => setDoing("");
  const finish = (bad: string, text: string) => { setProblem(""); setDone(bad ? "" : text); return bad; };
  const open = (x: Doing) => { setProblem(""); setDone(""); setDoing(x); };
  return (
    <>
      <div className="many" role="group" aria-label="Chosen files">
        <label className="check"><input type="checkbox" checked={n === found.length} onChange={(e) => setChosen(e.target.checked ? found.map((a) => a.id) : [])} /> Choose all {found.length}</label>
        {n ? <>
          <b>{count} chosen</b>
          {edits ? <><button type="button" className="button button-small" onClick={() => open("move")}>Move to a folder</button><button type="button" className="button button-small" onClick={() => open("words")}>Add words</button></> : null}
          {shelves.length ? <button type="button" className="button button-small" onClick={() => open("shelf")}>Put on a shelf</button> : null}
          {shares.length ? <button type="button" className="button button-small" onClick={() => open("share")}>Share</button> : null}
          <button type="button" className="button button-small" onClick={() => { const bad = finish(changeMedia((s) => favouriteMany(s, chosen, CURRENT_PERSON_ID)), `${count} in your favourites.`); setProblem(bad); }}>Add to favourites</button>
          <button type="button" className="button button-small" onClick={() => open("package")}>Download the files</button>
          <button type="button" className="button button-small" onClick={() => downloadCsv("Media Library files", filesCsv(m, chosen, today))}>Download the list</button>
          <button type="button" className="text-button" onClick={() => setChosen([])}>Choose none</button>
        </> : null}
      </div>
      <Problem text={problem} />
      {done ? <p role="status" className="save-bar"><b>{done}</b></p> : null}
      {doing === "package" ? <PackageModal title={count} items={files} from={packageOf(files.map((a) => ({ assetId: a.id, pin: (approved(a) ?? latest(a)).n })))} onClose={close} /> : null}
      {doing === "move" ? <FormModal title={`Move ${count}`} saveLabel="Move" initial={{ folderId: "" }} onClose={close} onSave={(r) => finish(changeMedia((s, act) => moveMany(s, chosen, r.folderId, act)), `${count} moved.`)}>{(r, set) => <SelectField label="To the folder" value={r.folderId} empty="No folder" options={folderOptions(m)} onChange={(folderId) => set({ folderId })} />}</FormModal> : null}
      {doing === "words" ? <FormModal title={`Add words to ${count}`} saveLabel="Add" initial={{ words: "" }} onClose={close} onSave={(r) => finish(changeMedia((s, act) => tagMany(s, chosen, r.words, act)), `Words added to ${count}.`)}>{(r, set) => <TextField label="Words to find them by, with commas" value={r.words} onChange={(words) => set({ words })} />}</FormModal> : null}
      {doing === "shelf" ? <FormModal title={`Put ${count} on a shelf`} saveLabel="Put there" initial={{ scope: first(shelves), collection: COLLECTIONS[0], channel: "" }} onClose={close} onSave={(r) => (r.scope ? finish(changeMedia((s) => shelveMany(s, chosen, r)), `${count} on the shelf.`) : "Choose the episode.")}>{(r, set) => <div className="record-fields two"><SelectField label="Episode" value={r.scope} empty="Choose" options={shelves} onChange={(scope) => set({ scope })} /><SelectField label="Collection" value={r.collection} options={COLLECTIONS.map((c) => ({ id: c, label: c }))} onChange={(collection) => set({ collection })} /><SelectField label="Used for" value={r.channel} empty="Not decided" options={CHANNEL_OPTIONS} onChange={(channel) => set({ channel })} /></div>}</FormModal> : null}
      {doing === "share" ? <FormModal title={`Share ${count}`} saveLabel="Make the link" initial={{ scope: first(shares), title: "", audience: "", channel: "", download: false, until: null as string | null }} onClose={close} onSave={(r) => finish(changeMedia((s, act) => shareMany(s, chosen, r, today, act)), "Link made. You find it in Shared links.")}>{(r, set) => (
        <>
          <p>{files.map((a) => a.name).join(", ")}</p>
          <div className="record-fields two"><TextField label="Title they see" value={r.title} onChange={(title) => set({ title })} /><TextField label="For whom" value={r.audience} onChange={(audience) => set({ audience })} /><SelectField label="Episode" value={r.scope} empty="Choose" options={shares} onChange={(scope) => set({ scope })} /><SelectField label="What they need the files for" value={r.channel} empty="Choose" options={CHANNEL_OPTIONS} onChange={(channel) => set({ channel })} /><DateField label="Last day" value={r.until} onSave={(until) => set({ until })} /></div>
          <label className="check"><input type="checkbox" checked={r.download} onChange={(e) => set({ download: e.target.checked })} /> They may download the originals</label>
        </>
      )}</FormModal> : null}
    </>
  );
}
