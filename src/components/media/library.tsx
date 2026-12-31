"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { sortAssets, SORTS } from "@/data/media-many";
import { addAsset, emptyFile, findAssets, folderPath, isFavourite, latest, NO_FILTER, removeSearch, saveFolder, saveSearch, STATE, toggleFavourite, type AssetInput, type FileInput, type Filter, type Kind, type Media } from "@/data/media";
import { plainName } from "@/data/files";
import type { Uploaded } from "@/data/upload";
import { changeMedia } from "@/data/media-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, scopeLabel } from "@/data/work";
import { FormModal } from "../settings/form-modal";
import { FileField } from "../work/file-field";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { Area } from "../artists/parts";
import { AssetRecord } from "./asset";
import { FileTable, FolderTree, ManyFiles } from "./many";
import { AssetBadge, assetHref, CHANNEL_OPTIONS, kindOptions, MediaPage, Thumb, UseFields, useMediaData } from "./parts";

const STATES = [...Object.entries(STATE).map(([id, [label]]) => ({ id, label })), { id: "ending", label: "Permission ends within 30 days" }];
export const folderOptions = (m: Media) => m.folders.map((f) => ({ id: f.id, label: folderPath(m, f.id) })).sort((a, b) => a.label.localeCompare(b.label));

export function LibraryScreen() {
  const d = useMediaData();
  const { m, today } = d;
  const scopes = useScopes();
  const router = useRouter();
  const asked = useSearchParams().get("asset");
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [favourites, setFavourites] = useState(false);
  const [doing, setDoing] = useState<"" | "file" | "folder" | "search">("");
  const [layout, setLayout] = useState<"pictures" | "list">("pictures");
  const [ticked, setTicked] = useState<string[]>([]);
  const close = () => setDoing("");
  const places = scopes.filter((x) => d.may(x.id, "edit"));
  const shown = m.assets.find((a) => a.id === asked && d.may(a.scope, "read"));
  const pool = d.assets.filter((a) => !favourites || isFavourite(m, CURRENT_PERSON_ID, a.id));
  const found = sortAssets(findAssets(m, pool, filter, today), filter.sort ?? "");
  // Only what is on the screen can be chosen, so nothing hidden changes with the rest.
  const chosen = found.filter((a) => ticked.includes(a.id)).map((a) => a.id);
  const tick = (id: string) => setTicked(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const credits = [...new Set(d.assets.map((a) => a.credit).filter(Boolean))].sort();
  const star = (a: (typeof found)[number]) => { const on = isFavourite(m, CURRENT_PERSON_ID, a.id); return <button type="button" className="text-button" aria-pressed={on} aria-label={`${on ? "Remove" : "Add"} ${a.name} ${on ? "from" : "to"} favourites`} onClick={() => changeMedia((s) => toggleFavourite(s, CURRENT_PERSON_ID, a.id))}>{on ? "★" : "☆"}</button>; };
  const searches = m.searches.filter((x) => x.personId === CURRENT_PERSON_ID);
  const change = (c: Partial<Filter>) => setFilter({ ...filter, ...c });
  if (asked) return (
    <MediaPage title={shown?.name ?? "File not available"} action={<Link href="/media-library" className="button">All files</Link>}>
      {shown ? <AssetRecord key={shown.id} a={shown} d={d} /> : <p className="empty">It may have been removed, or your role cannot open it here.</p>}
    </MediaPage>
  );
  return (
    <MediaPage title="Media Library" note="One record for each file, with all its versions, notes and permissions."
      action={places.length ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setDoing("file")}>Add a file</button><button type="button" className="button" onClick={() => setDoing("folder")}>Add a folder</button></div> : undefined}>
      <div className="view-tabs" role="group" aria-label="Show"><button type="button" aria-pressed={!favourites} onClick={() => setFavourites(false)}>All files</button><button type="button" aria-pressed={favourites} onClick={() => setFavourites(true)}>Favourites</button></div>
      <div className="view-options">
        <TextField label="Search files" type="search" value={filter.query} onChange={(query) => change({ query })} />
        <SelectField label="Kind" value={filter.kind} empty="All" options={kindOptions} onChange={(kind) => change({ kind })} />
        <SelectField label="State" value={filter.state} empty="All" options={STATES} onChange={(state) => change({ state })} />
        <SelectField label="Sort by" value={filter.sort ?? ""} options={SORTS} onChange={(sort) => change({ sort })} />
        <button type="button" className="text-button" onClick={() => setDoing("search")}>Save this search</button>
        <div className="view-tabs push" role="group" aria-label="Layout"><button type="button" aria-pressed={layout === "pictures"} onClick={() => setLayout("pictures")}>Pictures</button><button type="button" aria-pressed={layout === "list"} onClick={() => setLayout("list")}>List</button></div>
      </div>
      <details className="finance-more more-filters"><summary>More filters{[filter.scope, filter.ownerId, filter.channel, filter.credit].filter(Boolean).length ? `, ${[filter.scope, filter.ownerId, filter.channel, filter.credit].filter(Boolean).length} in use` : ""}</summary>
        <div className="view-options">
          <SelectField label="Belongs to" value={filter.scope} empty="All" options={scopes.filter((x) => d.assets.some((a) => a.scope === x.id))} onChange={(scope) => change({ scope })} />
          <SelectField label="Owner" value={filter.ownerId ?? ""} empty="All" options={OPTIONS.people} onChange={(ownerId) => change({ ownerId })} />
          <SelectField label="May be used today for" value={filter.channel ?? ""} empty="Any use" options={CHANNEL_OPTIONS} onChange={(channel) => change({ channel })} />
          <SelectField label="Made by" value={filter.credit ?? ""} empty="Anybody" options={credits.map((c) => ({ id: c, label: c }))} onChange={(credit) => change({ credit })} />
          <button type="button" className="text-button" onClick={() => setFilter(NO_FILTER)}>Clear all filters</button>
        </div>
      </details>
      {searches.length ? <p className="inline-actions wrap">{searches.map((x) => <span key={x.id}><button type="button" className="button button-small" onClick={() => setFilter(x.filter)}>{x.name}</button> <button type="button" className="text-button" aria-label={`Remove the search ${x.name}`} onClick={() => changeMedia((s) => removeSearch(s, x.id))}>Remove</button></span>)}</p> : null}
      <div className="library">
      <FolderTree m={m} assets={pool} value={filter.folderId} onChange={(folderId) => change({ folderId })} />
      <div>
      <ManyFiles d={d} found={found} chosen={chosen} setChosen={setTicked} />
      {found.length && layout === "list" ? <FileTable m={m} found={found} chosen={chosen} tick={tick} today={today} star={star} /> : found.length ? <ul className="gallery" aria-label="Files">{found.map((a) => (
          <li key={a.id} className="tile-file">
            <Thumb v={latest(a)} kind={a.kind} />
            <span className="tile-name"><input type="checkbox" aria-label={`Choose ${a.name}`} checked={chosen.includes(a.id)} onChange={() => tick(a.id)} /> <Link href={assetHref(a.id)}><b>{a.name}</b></Link></span>
            <small>Version {latest(a).n} · {scopeLabel(scopes, a.scope)}</small>
            <span className="inline-actions"><AssetBadge a={a} today={today} />{star(a)}</span>
          </li>
      ))}</ul> : <p className="empty">No files match.</p>}
      </div>
      </div>
      {doing === "file" ? <NewFile m={m} places={places} episodeId={d.episodeId} onClose={close} onDone={(id) => router.push(assetHref(id))} /> : null}
      {doing === "folder" ? <FormModal title="Add a folder" initial={{ id: "", name: "", parentId: "" }} onClose={close} onSave={(r) => changeMedia((s) => saveFolder(s, r))}>{(r, set) => <div className="record-fields two"><TextField label="Name" value={r.name} onChange={(name) => set({ name })} /><SelectField label="Inside" value={r.parentId} empty="Top level" options={folderOptions(m)} onChange={(parentId) => set({ parentId })} /></div>}</FormModal> : null}
      {doing === "search" ? <FormModal title="Save this search" initial={{ name: "" }} onClose={close} onSave={(r) => changeMedia((s) => saveSearch(s, CURRENT_PERSON_ID, r.name, filter))}>{(r, set) => <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />}</FormModal> : null}
    </MediaPage>
  );
}

function NewFile({ m, places, episodeId, onClose, onDone }: { m: Media; places: { id: string; label: string }[]; episodeId: string; onClose: () => void; onDone: (id: string) => void }) {
  const initial: AssetInput & { file: FileInput } = { name: "", kind: "image", folderId: "", scope: places.find((x) => x.id === episodeId)?.id ?? "", ownerId: CURRENT_PERSON_ID, credit: "", description: "", tags: [], file: emptyFile() };
  return (
    <FormModal title="Add a file" initial={initial} onClose={onClose} onSave={({ file, ...input }) => {
      let id = "";
      const problem = changeMedia((s, act) => { const next = addAsset(s, input, file, act); if (typeof next !== "string") id = next.assets.at(-1)!.id; return next; });
      if (id) onDone(id);
      return problem;
    }}>
      {(r, set) => (
        <>
          <p>Upload the original, or paste the link of a file that stays somewhere else. The portal keeps its versions and who may use it.</p>
          <FileFields value={r.file} onChange={(file) => set({ file })} onFile={(x) => set({ name: r.name.trim() || plainName(x.name), kind: x.kind })} />
          <AssetFields m={m} places={places} r={r} set={set} />
        </>
      )}
    </FormModal>
  );
}

export function AssetFields({ m, places, r, set }: { m: Media; places: { id: string; label: string }[]; r: AssetInput; set: (c: Partial<AssetInput>) => void }) {
  return (
    <>
      <div className="record-fields two">
        <TextField label="Name" value={r.name} onChange={(name) => set({ name })} />
        <SelectField label="Kind" value={r.kind} options={kindOptions} onChange={(kind) => set({ kind: kind as Kind })} />
        <SelectField label="Belongs to" value={r.scope} empty="Choose" options={places} onChange={(scope) => set({ scope })} />
        <SelectField label="Folder" value={r.folderId} empty="No folder" options={folderOptions(m)} onChange={(folderId) => set({ folderId })} />
        <SelectField label="Owner" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
        <TextField label="Made by (credit)" value={r.credit} onChange={(credit) => set({ credit })} />
        <TextField label="Words to find it by, with commas" value={r.tags.join(",")} onChange={(t) => set({ tags: t ? t.split(",").map((x) => x.trimStart()) : [] })} />
      </div>
      <Area label="What it shows" value={r.description} onChange={(description) => set({ description })} />
    </>
  );
}
/** `onFile` hears of an uploaded file, for its name and kind. */
export function FileFields({ value, onChange, onFile, change = false }: { value: FileInput; onChange: (f: FileInput) => void; onFile?: (x: Uploaded) => void; change?: boolean }) {
  const set = (c: Partial<FileInput>) => onChange({ ...value, ...c });
  return (
    <>
      <h3>{change ? "The new file" : "The file"}</h3>
      <div className="record-fields two">
        <FileField label="Link to the original" value={value.link} onChange={(link) => set({ link, preview: "", filename: "" })} onFile={(x) => { set({ link: x.link, preview: x.preview, filename: x.name }); onFile?.(x); }} />
        {value.link ? <SmallPicture value={value.preview ?? ""} onChange={(preview) => set({ preview })} /> : null}
        <SelectField label="Who reviews it" value={value.reviewerId} empty="Nobody yet, keep as a draft" options={OPTIONS.people} onChange={(reviewerId) => set({ reviewerId })} />
        {change ? <TextField label="What changed" value={value.change} onChange={(text) => set({ change: text })} /> : null}
      </div>
      <UseFields value={value.use} onChange={(use) => set({ use })} />
    </>
  );
}
/** What people see in lists, and all that somebody sees who may not download. */
export function SmallPicture({ value, onChange }: { value: string; onChange: (link: string) => void }) {
  return (
    <div className="file-field">
      <FileField label="Small picture" value={value} onChange={onChange} onFile={(x) => onChange(x.preview || x.link)} uploadLabel="Upload a picture" />
      {value ? <Thumb kind="image" src={value} /> : <small className="quiet">There is no small picture yet. People who may not download see only the name.</small>}
    </div>
  );
}
