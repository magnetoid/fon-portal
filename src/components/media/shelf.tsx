"use client";

import Link from "next/link";
import { useState } from "react";
import { assetById, CHANNELS, latest, COLLECTIONS, kindLabel, moveOnShelf, addToTask, putOnShelf, renameCollection, shelfOf, STATE, stateOf, takeOffShelf, versionOf, type ShelfItem } from "@/data/media";
import { changeMedia, useMedia } from "@/data/media-store";
import { useAccess } from "@/data/settings-store";
import { useToday, useWork } from "@/data/work-store";
import { useOneEpisode } from "../episode-choice";
import { FormModal } from "../settings/form-modal";
import { SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { PackageModal } from "./package";
import { AssetBadge, assetHref, CHANNEL_OPTIONS, kindOptions, MediaPage, packageOf, PickFile, PinField, RefLine, SHELF, Thumb, MEDIA } from "./parts";

export function ShelfScreen() {
  const e = useOneEpisode(SHELF);
  const m = useMedia();
  const today = useToday();
  const may = useAccess(useWorkspace().roleId);
  const canEdit = e.can("edit");
  const [filter, setFilter] = useState({ query: "", kind: "", channel: "", state: "" });
  const [adding, setAdding] = useState<null | { collection: string; channel: string }>(null);
  const [picking, setPicking] = useState<null | { collection: string; channel: string }>(null);
  const [editing, setEditing] = useState<ShelfItem | null>(null);
  const [renaming, setRenaming] = useState("");
  const [packing, setPacking] = useState(false);
  const [using, setUsing] = useState<ShelfItem | null>(null);
  const items = shelfOf(m, e.scope);
  const names = [...new Set(items.map((x) => x.collection))].sort((a, b) => (COLLECTIONS.indexOf(a) + 1 || 99) - (COLLECTIONS.indexOf(b) + 1 || 99));
  const shown = items.filter((x) => {
    const a = assetById(m, x.assetId)!;
    return `${a.name} ${x.note} ${x.collection}`.toLowerCase().includes(filter.query.trim().toLowerCase()) && (!filter.kind || a.kind === filter.kind) && (!filter.channel || x.channel === filter.channel) && (!filter.state || stateOf(a, today) === filter.state);
  });
  const work = useWork().filter((w) => w.scope === e.scope && w.status !== "done");
  const change = (c: Partial<typeof filter>) => setFilter({ ...filter, ...c });
  const options = [...new Set([...COLLECTIONS, ...names])].map((x) => ({ id: x, label: x }));
  return (
    <MediaPage title="Asset Library" needs={SHELF} note="The files this episode works with. Each one has a single original in the Media Library."
      action={<div className="page-actions">{canEdit ? <button type="button" className="button button-primary" onClick={() => setAdding({ collection: COLLECTIONS[0], channel: "" })}>Add to the shelf</button> : null}{shown.length ? <button type="button" className="button" onClick={() => setPacking(true)}>Download the files</button> : null}</div>}>
      {e.picker}
      {packing ? <PackageModal title={`${shown.length} ${shown.length === 1 ? "file" : "files"} of the shelf`} items={shown.map((x) => assetById(m, x.assetId)!)} from={packageOf(shown.map((x) => ({ assetId: x.assetId, pin: (versionOf(m, x) ?? latest(assetById(m, x.assetId)!)).n })))} onClose={() => setPacking(false)} /> : null}
      <div className="view-options">
        <TextField label="Search the shelf" type="search" value={filter.query} onChange={(query) => change({ query })} />
        <SelectField label="Kind" value={filter.kind} empty="All" options={kindOptions} onChange={(kind) => change({ kind })} />
        <SelectField label="Used for" value={filter.channel} empty="All" options={CHANNEL_OPTIONS} onChange={(channel) => change({ channel })} />
        <SelectField label="State" value={filter.state} empty="All" options={Object.entries(STATE).map(([id, [label]]) => ({ id, label }))} onChange={(state) => change({ state })} />
      </div>
      {names.map((name) => {
        const group = shown.filter((x) => x.collection === name);
        return group.length ? (
          <section key={name} className="panel" aria-label={name}>
            <header><h2>{name}</h2>{canEdit ? <button type="button" className="text-button" onClick={() => setRenaming(name)}>Rename</button> : null}</header>
            <ul className="gallery">{group.map((x) => {
              const a = assetById(m, x.assetId)!;
              return (
                <li key={x.id} className="tile-file">
                  <Thumb v={versionOf(m, x) ?? a.versions.at(-1)} kind={a.kind} />
                  {may(MEDIA, a.scope, "read") ? <Link href={assetHref(a.id)}><b>{a.name}</b></Link> : <b>{a.name}</b>}
                  <small>{kindLabel(a.kind)}{x.channel ? ` · for ${x.channel}` : ""}{x.note ? ` · ${x.note}` : ""}</small>
                  <RefLine m={m} r={x} channel={x.channel} today={today} />
                  <AssetBadge a={a} today={today} />
                  {canEdit ? <span className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => setUsing(x)}>Use in a task</button><button type="button" className="text-button" onClick={() => setEditing(x)}>Edit</button><button type="button" className="text-button" aria-label={`Move ${a.name} earlier`} onClick={() => changeMedia((s) => moveOnShelf(s, x.id, -1))}>←</button><button type="button" className="text-button" aria-label={`Move ${a.name} later`} onClick={() => changeMedia((s) => moveOnShelf(s, x.id, 1))}>→</button></span> : null}
                </li>
              );
            })}</ul>
          </section>
        ) : null;
      })}
      {shown.length ? null : <p className="empty">{items.length ? "Nothing matches." : "The shelf of this episode is empty."}</p>}

      {adding ? <FormModal title="Add to the shelf" saveLabel="Choose the file" initial={adding} onClose={() => setAdding(null)} onSave={(r) => { setPicking(r); }}>{(r, set) => <><p>First say what it is for. Then you see which files may be used that way.</p><div className="record-fields two"><SelectField label="Collection" value={r.collection} options={options} onChange={(collection) => set({ collection })} /><SelectField label="Used for" value={r.channel} empty="Only for our work" options={CHANNEL_OPTIONS} onChange={(channel) => set({ channel })} /></div></>}</FormModal> : null}
      {picking ? <PickWhole key={`${picking.collection} ${picking.channel}`} scope={e.scope} to={picking} onClose={() => setPicking(null)} /> : null}
      {editing ? (
        <FormModal title={assetById(m, editing.assetId)!.name} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeMedia((s) => putOnShelf(s, r))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <TextField label="Collection" value={r.collection} onChange={(collection) => set({ collection })} />
                <SelectField label="Used for" value={r.channel} empty="Only for our work" options={CHANNELS.map((c) => ({ id: c, label: c }))} onChange={(channel) => set({ channel })} />
                <PinField m={m} r={r} onChange={(pin) => set({ pin })} />
                <TextField label="Note" value={r.note} onChange={(note) => set({ note })} />
              </div>
              <p><button type="button" className="text-button" onClick={(ev) => { changeMedia((s) => takeOffShelf(s, r.id)); ev.currentTarget.closest("dialog")?.close(); }}>Take it off this shelf</button> The file stays in the library and on other shelves.</p>
            </>
          )}
        </FormModal>
      ) : null}
      {renaming ? <FormModal title={`Rename ${renaming}`} initial={{ name: renaming }} onClose={() => setRenaming("")} onSave={(r) => changeMedia((s) => renameCollection(s, e.scope, renaming, r.name))}>{(r, set) => <TextField label="Name of the collection" value={r.name} onChange={(name) => set({ name })} />}</FormModal> : null}
      {using ? (
        <FormModal title={`Use ${assetById(m, using.assetId)!.name}`} saveLabel="Add to the task" initial={{ workId: "", pin: using.pin }} onClose={() => setUsing(null)} onSave={(r) => changeMedia((s) => addToTask(s, { scope: e.scope, workId: r.workId, assetId: using.assetId, pin: r.pin }))}>
          {(r, set) => <><div className="record-fields two"><SelectField label="Task" value={r.workId} empty="Choose" options={work.map((w) => ({ id: w.id, label: w.title }))} onChange={(workId) => set({ workId })} /><PinField m={m} r={{ assetId: using.assetId, pin: r.pin }} onChange={(pin) => set({ pin })} /></div>{work.length ? null : <p>This episode has no open tasks.</p>}</>}
        </FormModal>
      ) : null}
    </MediaPage>
  );
}
const PickWhole = ({ scope, to, onClose }: { scope: string; to: { collection: string; channel: string }; onClose: () => void }) =>
  <PickFile title={`Add to ${to.collection}`} saveLabel="Add" scope={scope} channel={to.channel} whole onPick={(r) => changeMedia((s) => putOnShelf(s, { ...r, ...to, scope, note: "" }))} onClose={onClose} />;
