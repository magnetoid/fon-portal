"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { addAsset, emptyFile, findAssets, folderPath, isFavourite, latest, NO_FILTER, removeSearch, saveFolder, saveSearch, STATE, toggleFavourite, type AssetInput, type FileInput, type Filter, type Kind, type Media } from "@/data/media";
import { changeMedia } from "@/data/media-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, scopeLabel } from "@/data/work";
import { FormModal } from "../settings/form-modal";
import { OPTIONS, SelectField, TextField } from "../work/fields";
import { Area } from "../artists/parts";
import { AssetRecord } from "./asset";
import { AssetBadge, assetHref, kindOptions, MediaPage, Thumb, UseFields, useMediaData } from "./parts";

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
  const close = () => setDoing("");
  const places = scopes.filter((x) => d.may(x.id, "edit"));
  const shown = m.assets.find((a) => a.id === asked && d.may(a.scope, "read"));
  const found = findAssets(m, d.assets.filter((a) => !favourites || isFavourite(m, CURRENT_PERSON_ID, a.id)), filter, today);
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
        <SelectField label="Folder" value={filter.folderId} empty="All" options={folderOptions(m)} onChange={(folderId) => change({ folderId })} />
        <SelectField label="State" value={filter.state} empty="All" options={STATES} onChange={(state) => change({ state })} />
        <button type="button" className="text-button" onClick={() => setDoing("search")}>Save this search</button>
      </div>
      {searches.length ? <p className="inline-actions wrap">{searches.map((x) => <span key={x.id}><button type="button" className="button button-small" onClick={() => setFilter(x.filter)}>{x.name}</button> <button type="button" className="text-button" aria-label={`Remove the search ${x.name}`} onClick={() => changeMedia((s) => removeSearch(s, x.id))}>Remove</button></span>)}</p> : null}
      {found.length ? <ul className="gallery" aria-label="Files">{found.map((a) => {
        const favourite = isFavourite(m, CURRENT_PERSON_ID, a.id);
        return (
          <li key={a.id} className="tile-file">
            <Thumb v={latest(a)} kind={a.kind} />
            <Link href={assetHref(a.id)}><b>{a.name}</b></Link>
            <small>Version {latest(a).n} · {scopeLabel(scopes, a.scope)}</small>
            <span className="inline-actions"><AssetBadge a={a} today={today} /><button type="button" className="text-button" aria-pressed={favourite} aria-label={`${favourite ? "Remove" : "Add"} ${a.name} ${favourite ? "from" : "to"} favourites`} onClick={() => changeMedia((s) => toggleFavourite(s, CURRENT_PERSON_ID, a.id))}>{favourite ? "★" : "☆"}</button></span>
          </li>
        );
      })}</ul> : <p className="empty">No files match.</p>}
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
          <p>The file stays where it is. The portal keeps its address, its versions and who may use it.</p>
          <AssetFields m={m} places={places} r={r} set={set} />
          <FileFields value={r.file} onChange={(file) => set({ file })} />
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
export function FileFields({ value, onChange, change = false }: { value: FileInput; onChange: (f: FileInput) => void; change?: boolean }) {
  const set = (c: Partial<FileInput>) => onChange({ ...value, ...c });
  return (
    <>
      <h3>{change ? "The new file" : "The file"}</h3>
      <div className="record-fields two">
        <TextField label="Link to the original" placeholder="https://" value={value.link} onChange={(link) => set({ link })} />
        <SelectField label="Who reviews it" value={value.reviewerId} empty="Nobody yet, keep as a draft" options={OPTIONS.people} onChange={(reviewerId) => set({ reviewerId })} />
        {change ? <TextField label="What changed" value={value.change} onChange={(text) => set({ change: text })} /> : null}
      </div>
      <UseFields value={value.use} onChange={(use) => set({ use })} />
    </>
  );
}
