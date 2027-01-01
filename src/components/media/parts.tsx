"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { fileNameOf } from "@/data/files";
import { isSignedIn } from "@/data/me";
import { isImage, assetById, CHANNELS, kindLabel, KINDS, newer, NO_FILTER, findAssets, previewOf, problemWith, shelfOf, STATE, stateOf, versionOf, type Asset, type Kind, type Media, type Ref, type Version } from "@/data/media";
import type { Use } from "@/data/artists";
import { resetMedia, useMedia } from "@/data/media-store";
import { isSharedId } from "@/data/numbering";
import { useAccess } from "@/data/settings-store";
import { useToday } from "@/data/work-store";
import { ModulePage } from "../module-page";
import { FormModal } from "../settings/form-modal";
import { DateField, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";

export const MEDIA = "Media Library";
export const SHELF = "Asset Library";
const LINKS: [string, string, string?][] = [["Library", "/media-library", MEDIA], ["Google files", "/google-files"], ["Shared links", "/shared-files", MEDIA], ["Contributions", "/contributions", MEDIA], ["Asset Library", "/asset-library", SHELF]];

export function MediaPage({ plain, ...props }: { /** Without the note about samples. */ plain?: boolean; title: string; note?: string; needs?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage needs={MEDIA} {...props} module="Media" links={LINKS} onReset={resetMedia} resetLabel="Reset files"
      sample={plain ? "" : isSignedIn() ? "What you add is shared with colleagues who may see it. The samples are in this browser only, and they step aside where somebody added a real file. No email is sent." : "Sample files with invented names, saved in this browser only. No drive is connected and nothing is uploaded or sent."}
      resetQuestion="Remove your changes to files, shelves, links and contributions and bring back the samples?" />
  );
}
export function useMediaData() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const m = useMedia();
  const mine = m.assets.filter((a) => may(MEDIA, a.scope, "read"));
  return { m, may: (scope: string, right: Parameters<typeof may>[2]) => may(MEDIA, scope, right), today: useToday(), episodeId,
    /** The chosen episode together with what the company shares. */
    assets: mine.filter((a) => episodeId === "all" || a.scope === "company" || a.scope === episodeId) };
}
export const assetHref = (id: string) => `/media-library?asset=${id}`;
export const CHANNEL_OPTIONS = CHANNELS.map((c) => ({ id: c, label: c }));

export function AssetBadge({ a, today }: { a: Asset; today: string }) {
  const [label, colour] = STATE[stateOf(a, today)];
  return <span className={`badge badge-${colour}`}>{label}</span>;
}
/** An uploaded picture in full size where there is room for it. Everything else keeps its small picture. */
export const bigPicture = (v: Version) => (fileNameOf(v.link) && isImage(v.link) ? v.link : previewOf(v));
/** The picture, or the kind of the file when there is none to show. A picture can fail before the page is ready, so it is also checked on arrival. */
export function Thumb({ v, kind, src = previewOf(v) }: { v?: Version; kind: Kind; src?: string }) {
  const [failed, setFailed] = useState("");
  return src && failed !== src ? <img ref={(img) => { if (img?.complete && !img.naturalWidth && img.currentSrc) setFailed(src); }} className="thumb" src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(src)} /> : <span className="thumb thumb-none" aria-hidden="true">{kindLabel(kind)}</span>;
}
/** The address of a package with these versions, each once. Nothing where nobody signs in. */
export const packageOf = (refs: Ref[]) => (isSignedIn() && refs.length ? `/api/package?files=${[...new Set(refs.filter((r) => isSharedId(r.assetId)).map((r) => `${r.assetId}.${r.pin}`))].join(",")}` : "");
export function Checks({ label, options, value, onChange }: { label: string; options: readonly { id: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return <fieldset className="plain checks"><legend>{label}</legend>{options.map((o) => <label key={o.id} className="check"><input type="checkbox" checked={value.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))} /> {o.label}</label>)}</fieldset>;
}
export function UseFields({ value, onChange }: { value: Use; onChange: (u: Use) => void }) {
  return (
    <>
      <Checks label="Where it may be used" options={CHANNEL_OPTIONS} value={value.channels} onChange={(channels) => onChange({ ...value, channels })} />
      <div className="record-fields">
        <TextField label="Territory" value={value.territory} onChange={(territory) => onChange({ ...value, territory })} />
        <DateField label="From" value={value.from} onSave={(from) => onChange({ ...value, from })} />
        <DateField label="Until" value={value.until} onSave={(until) => onChange({ ...value, until })} />
      </div>
    </>
  );
}

/** Which version a place shows, and what is wrong with it. */
export function RefLine({ m, r, channel, today }: { m: Media; r: Ref; channel: string; today: string }) {
  const v = versionOf(m, r);
  const bad = problemWith(m, r, channel, today);
  const next = newer(m, r);
  return <><small>{v ? `Version ${v.n}, ${r.pin ? "kept" : "follows the newest approved"}` : "No approved version"}{next ? ` · version ${next} is approved now` : ""}</small>{bad ? <small className="loss">{bad}</small> : null}</>;
}
/** Follow the newest approved version, or keep one. */
export function PinField({ m, r, onChange }: { m: Media; r: Ref; onChange: (pin: number | null) => void }) {
  const a = assetById(m, r.assetId);
  if (!a) return null;
  return <SelectField label="Version" value={String(r.pin ?? "")} empty="Newest approved" options={a.versions.toReversed().map((v) => ({ id: String(v.n), label: `Keep version ${v.n}` }))} onChange={(n) => onChange(n ? Number(n) : null)} />;
}

/** Finds a file for one episode. The shelf of the episode comes first. */
export function PickFile({ title, scope, channel = "", kinds, saveLabel = "Use this file", pin = true, whole = false, onPick, onClose }: { title: string; scope: string; channel?: string; kinds?: Kind[]; saveLabel?: string; pin?: boolean; whole?: boolean; onPick: (r: Ref) => string | void; onClose: () => void }) {
  const { m, may, today } = useMediaData();
  const shelf = new Set(shelfOf(m, scope).map((x) => x.assetId));
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(whole || !shelf.size);
  const open = m.assets.filter((a) => (a.scope === "company" || a.scope === scope) && (!kinds || kinds.includes(a.kind)) && (shelf.has(a.id) ? may(a.scope, "read") || a.scope === "company" : may(a.scope, "read")) && (all || shelf.has(a.id)));
  const found = findAssets(m, open, { ...NO_FILTER, query }, today);
  return (
    <FormModal title={title} saveLabel={saveLabel} initial={{ assetId: "", pin: null as number | null }} onClose={onClose} onSave={(r) => (r.assetId ? onPick(r) : "Choose a file.")}>
      {(r, set) => (
        <>
          <div className="view-options">
            <TextField label="Search files" type="search" value={query} onChange={setQuery} />
            <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Whole library</label>
          </div>
          <fieldset className="plain gallery"><legend className="sr-only">File</legend>
            {found.map((a) => {
              const bad = problemWith(m, { assetId: a.id, pin: null }, channel, today);
              return <label key={a.id} className="tile-file"><Thumb v={versionOf(m, { assetId: a.id, pin: null }) ?? a.versions.at(-1)} kind={a.kind} /><span><input type="radio" name="file" checked={r.assetId === a.id} onChange={() => set({ assetId: a.id, pin: null })} /> <b>{a.name}</b></span><small className={bad ? "loss" : undefined}>{bad || kindLabel(a.kind)}</small></label>;
            })}
          </fieldset>
          {found.length ? null : <p className="quiet">No files match. Look in the whole library, or <Link href="/media-library">add a file</Link>.</p>}
          {pin && r.assetId ? <div className="record-fields two"><PinField m={m} r={r} onChange={(n) => set({ pin: n })} /></div> : null}
        </>
      )}
    </FormModal>
  );
}
export const kindOptions = KINDS.map((k) => ({ id: k.id, label: k.label }));
