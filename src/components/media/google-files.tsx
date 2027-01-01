"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AUDIENCES, hasPreview, isGoogleLink, mimeLabel, type GoogleFile, type GooglePlace, type GooglePreview } from "@/data/connections";
import { SAMPLE_PLACES, samplePreview } from "@/data/google-sample";
import { isSignedIn, mayRun } from "@/data/me";
import { useScopes } from "@/data/setup-store";
import { scopeLabel } from "@/data/work";
import Link from "next/link";
import { When } from "../cases/parts";
import { Problem } from "../purchases/parts";
import { askPortal } from "../settings/google-access";
import { SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { useWorkspace } from "../workspace";
import { MediaPage } from "./parts";

const OLD = 10 * 60_000, FIRST = 50;

export function GoogleFiles() {
  const { episodeId, me } = useWorkspace(), on = isSignedIn(), scopes = useScopes();
  const [places, setPlaces] = useState<GooglePlace[] | null>(null), [problem, setProblem] = useState(""), [query, setQuery] = useState("");
  const [reading, setReading] = useState(""), [inside, setInside] = useState<GoogleFile | null>(null);
  const load = useCallback(async () => {
    const r = await askPortal<GooglePlace[]>("/api/google");
    setProblem("problem" in r ? r.problem : "");
    if ("data" in r) setPlaces(r.data);
    return "data" in r ? r.data : [];
  }, []);
  const read = useCallback(async (id: string, now: boolean) => {
    setReading(id);
    const r = await askPortal("/api/google/refresh", "POST", { id, now });
    await load();
    if ("problem" in r) setProblem(r.problem);
    setReading("");
  }, [load]);
  // The list shows at once, and what is older than ten minutes is read again behind it, one folder after the other.
  const started = useRef(false);
  useEffect(() => {
    if (!on || started.current) return;
    started.current = true;
    void load().then(async (all) => { for (const p of all) if (!p.triedAt || Date.now() - Date.parse(p.triedAt) > OLD) await read(p.id, false); });
  }, [on, load, read]);
  const mine = (on ? places ?? [] : SAMPLE_PLACES).filter((p) => episodeId === "all" || p.scope === "company" || p.scope === episodeId);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const keeper = on && !!me && mayRun("company");
  return (
    <MediaPage plain needs={undefined} title="Google files" note="Folders that FoN keeps in Google Drive. The files stay there, and here you find them next to the event.">
      <Problem text={problem} />
      {mine.length ? <div className="view-options"><TextField label="Search" type="search" value={query} onChange={setQuery} /></div> : null}
      {mine.map((p) => <Place key={p.id} p={p} where={scopeLabel(scopes, p.scope)} found={p.files.filter((f) => { const text = `${f.name} ${f.path}`.toLowerCase(); return words.every((w) => text.includes(w)); })} reading={reading === p.id} onRead={on ? () => void read(p.id, true) : undefined} onOpen={setInside} />)}
      {on && places && !mine.length ? <div className="notice"><p>No folder from Google shows here yet.</p>{keeper ? <Link href="/settings?view=integrations" className="button">Connect Google or show a folder</Link> : <p>Somebody with full access to the company can add one in Settings.</p>}</div> : null}
      {on ? null : <p className="sample-note">Invented files. Google can be connected once sign-in is on.</p>}
      {inside ? <Inside file={inside} onClose={() => setInside(null)} /> : null}
    </MediaPage>
  );
}

function Place({ p, where, found, reading, onRead, onOpen }: { p: GooglePlace; where: string; found: GoogleFile[]; reading: boolean; onRead?: () => void; onOpen: (f: GoogleFile) => void }) {
  const [all, setAll] = useState(false);
  return (
    <section className="panel" aria-label={p.name}>
      <header>
        <div><h2>{p.name}</h2><p>{where} · {AUDIENCES.find((a) => a.id === p.audience)!.label} · {p.listedAt ? <>read <When at={p.listedAt} /></> : "not read yet"}</p></div>
        <button type="button" className="button button-small" disabled={reading || !onRead} onClick={onRead}>{reading ? "Reading…" : "Read again"}</button>
      </header>
      <Problem text={p.problem} />
      {p.problem && p.files.length ? <p className="quiet">This is the list from the last time it worked.</p> : null}
      <ul className="rows google-list">
        {(all ? found : found.slice(0, FIRST)).map((f) => (
          <li key={f.id}>
            <div><b>{f.name}</b><small>{mimeLabel(f.mime)}{f.path ? ` · ${f.path}` : ""}{f.modified ? <> · changed <When at={f.modified} /></> : null}</small></div>
            {hasPreview(f.mime) ? <button type="button" className="button button-small" aria-label={`Look inside ${f.name}`} onClick={() => onOpen(f)}>Look inside</button> : null}
            {isGoogleLink(f.link) ? <a className="button button-small" href={f.link} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.name} in Google`}>Open in Google</a> : null}
          </li>
        ))}
      </ul>
      {found.length > FIRST && !all ? <button type="button" className="text-button" onClick={() => setAll(true)}>Show all {found.length}</button> : null}
      {found.length || !p.listedAt || p.problem ? null : <p className="empty">{p.files.length ? "No files match." : "This folder is empty."}</p>}
      {p.more ? <p className="quiet">This folder has more files than the portal shows. Show one of its folders instead.</p> : null}
    </section>
  );
}

function Inside({ file, onClose }: { file: GoogleFile; onClose: () => void }) {
  const [sheet, setSheet] = useState(""), [shown, setShown] = useState<GooglePreview | null>(null), [problem, setProblem] = useState("");
  useEffect(() => {
    let here = true;
    if (!isSignedIn()) setShown(samplePreview(file.id));
    else void askPortal<GooglePreview>(`/api/google/file?${new URLSearchParams({ id: file.id, sheet })}`).then((r) => {
      if (!here) return;
      setProblem("problem" in r ? r.problem : "");
      if ("data" in r) setShown(r.data);
    });
    return () => { here = false; };
  }, [file.id, sheet]);
  const rows = shown?.kind === "rows" ? shown : null;
  return (
    <Modal label={file.name} onClose={onClose}>
      <div className="record">
        <h1 className="form-title">{file.name}</h1>
        <Problem text={problem} />
        {!shown && !problem ? <p className="quiet">Asking Google…</p> : null}
        {shown?.kind === "text" ? <div className="google-text">{shown.text || "This document is empty."}</div> : null}
        {rows ? <>
          {rows.sheets.length > 1 ? <SelectField label="Sheet" value={rows.sheet} options={rows.sheets.map((s) => ({ id: s, label: s }))} onChange={setSheet} /> : null}
          {rows.rows.length ? <div className="table-scroll stacked" tabIndex={0} role="region" aria-label={rows.sheet}><table className="work-table entry"><thead><tr>{rows.rows[0].map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead><tbody>{rows.rows.slice(1).map((r, i) => <tr key={i}>{rows.rows[0].map((_, j) => <td key={j}>{r[j] ?? ""}</td>)}</tr>)}</tbody></table></div> : <p className="empty">This sheet is empty.</p>}
        </> : null}
        {shown?.kind === "none" ? <p className="empty">There is nothing to show here. Open it in Google.</p> : null}
        {shown && shown.kind !== "none" && shown.cut ? <p className="quiet stacked">This is only the beginning.</p> : null}
        {isGoogleLink(file.link) ? <div className="form-actions"><a className="button button-primary" href={file.link} target="_blank" rel="noopener noreferrer">Open in Google</a></div> : null}
      </div>
    </Modal>
  );
}
