"use client";

import { useRef, useState } from "react";
import { ACCEPT, fileNameOf, plainName } from "@/data/files";
import { isImage, isPlayable, type intakeView, type Kind, type SentInput, type shareView, type Version } from "@/data/media";
import { uploadWithPicture } from "@/data/upload";
import { When } from "../cases/parts";
import { dateText, Problem } from "../purchases/parts";
import { SelectField, TextField } from "../work/fields";
import { PackageModal } from "./package";
import { kindOptions, Thumb } from "./parts";

type Shared = Extract<ReturnType<typeof shareView>, { open: true }>;
/** The files of a link. Staff and the person outside get the same drawing, from the same `shareView`. */
export function ShareFiles({ seen }: { seen: Shared }) {
  const [packing, setPacking] = useState(false);
  // Only the page of the link itself has such an address. Staff who look at it have the library.
  const tag = seen.files.map((f) => /^\/shared\/files\/([0-9a-f]{16})\//.exec(f.link)?.[1]).find(Boolean);
  return seen.files.length ? (
    <>
    {tag && seen.files.length > 1 ? <p><button type="button" className="button button-primary" onClick={() => setPacking(true)}>Download all {seen.files.length} files</button></p> : null}
    {packing ? <PackageModal title={seen.title} items={seen.files} from={`/shared/files/${tag}/package`} onClose={() => setPacking(false)} /> : null}
    <ul className="gallery">{seen.files.map((f) => {
      const plays = !!f.link && (f.kind === "video" || f.kind === "audio") && isPlayable({ link: f.link } as Version);
      return (
        <li key={f.id} className="tile-file">
          {plays ? <video className="thumb" src={f.link} poster={f.preview || undefined} controls preload="none" aria-label={f.name} />
            : f.link && isImage(f.link) ? <a className="wide" href={f.link} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.name} in full size`}><Thumb kind={f.kind} src={f.preview} /></a> : <Thumb kind={f.kind} src={f.preview} />}
          <b>{f.name}</b><small>{f.filename}{f.credit ? ` · ${f.credit}` : ""}</small>
          {f.link ? <a href={f.link.startsWith("/") ? `${f.link}?save` : f.link} {...(f.link.startsWith("/") ? {} : { target: "_blank", rel: "noopener noreferrer" })}>Download<span className="sr-only"> {f.name}</span></a> : <small>{f.preview ? "Small picture. Ask FoN for the original." : "No picture of this file yet. Ask FoN."}</small>}
        </li>
      );
    })}</ul>
    </>
  ) : <p>No files right now.</p>;
}

type Request = ReturnType<typeof intakeView>;
type Row = SentInput["files"][number];
const blank = (kind: Kind): Row => ({ name: "", kind, link: "", replaces: "" });
/** A request for files, with receipts and a form. `linkKey` is the secret of the person outside. Staff look at it without one. */
export function RequestForm({ seen, linkKey = "", off = false, send }: { seen: Request; linkKey?: string; off?: boolean; send: (input: SentInput) => string | Promise<string> }) {
  const [credit, setCredit] = useState(seen.party);
  const [declared, setDeclared] = useState(false);
  const [files, setFiles] = useState<Row[]>([blank(seen.kinds[0])]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [coming, setComing] = useState<{ file: File; part: number; problem: string }[]>([]);
  const many = useRef<HTMLInputElement>(null);
  const earlier = seen.receipts.flatMap((r) => r.files).filter((f) => !f.replaced);
  const guess = (kind: Kind) => (seen.kinds.includes(kind) ? kind : seen.kinds[0]);
  const waits = coming.some((c) => !c.problem);
  /** One after the other. A file that failed stays in the list and can be tried again. */
  async function sendAll(list: File[]) {
    if (many.current) many.current.value = "";
    setComing((c) => [...c.filter((x) => !list.includes(x.file)), ...list.map((file) => ({ file, part: 0, problem: "" }))]);
    for (const file of list) {
      const change = (x: { part?: number; problem?: string }) => setComing((c) => c.map((y) => (y.file === file ? { ...y, ...x } : y)));
      const r = await uploadWithPicture(file, (part) => change({ part }), linkKey);
      if ("problem" in r) { change({ problem: r.problem }); continue; }
      setComing((c) => c.filter((y) => y.file !== file));
      setFiles((f) => [...f.filter((x) => x.name || x.link), { name: plainName(r.name), kind: guess(r.kind), link: r.link, preview: r.preview, replaces: "" }]);
    }
  }
  async function submit() {
    setBusy(true);
    const bad = await send({ credit, declared, files });
    setBusy(false);
    setProblem(bad);
    if (!bad) { setFiles([blank(seen.kinds[0])]); setDeclared(false); }
  }
  return (
    <>
      <p>{seen.wanted}</p>
      <p>FoN will use them for {seen.channels.join(", ")}{seen.until ? `, until ${dateText(seen.until)}` : ""}. Your contact is {seen.contact}.{seen.due ? ` Please send them by ${dateText(seen.due)}.` : ""}</p>
      {seen.receipts.map((r) => <div key={r.code}><p><b>Receipt {r.code}</b>, <When at={r.at} />. We received {r.files.length} {r.files.length === 1 ? "file" : "files"}:</p><ul className="plain-list">{r.files.map((f) => <li key={f.id}>{f.name}, {f.replaced ? "replaced by a newer file" : f.state === "waiting" ? "we are looking at it" : f.state === "accepted" ? "accepted" : `please send it again: ${f.note}`}</li>)}</ul></div>)}
      {seen.closed ? <p>This request is closed.</p> : (
        <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <fieldset className="plain" disabled={off || busy}>
            <TextField label="Name for the credit" value={credit} onChange={setCredit} />
            {linkKey ? <p><input ref={many} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Choose your files" accept={ACCEPT} onChange={(e) => void sendAll([...(e.target.files ?? [])])} /><button type="button" className="button button-primary" onClick={() => many.current?.click()}>Choose your files</button> <span className="quiet">Up to 200 MB each. For larger files, paste a link.</span></p> : null}
            {coming.length ? <ul className="rows" aria-label="On the way">{coming.map((c, i) => <li key={i}><div><b>{c.file.name}</b>{c.problem ? <small className="loss" role="alert">{c.problem}</small> : <progress aria-label={`Upload of ${c.file.name}`} value={c.part} max={1} />}</div>{c.problem ? <span className="inline-actions"><button type="button" className="button button-small" disabled={waits} onClick={() => void sendAll([c.file])}>Try again</button><button type="button" className="text-button" onClick={() => setComing(coming.filter((x) => x !== c))}>Leave it out</button></span> : null}</li>)}</ul> : null}
            {files.map((f, i) => {
              const change = (c: Partial<Row>) => setFiles((all) => all.map((x, n) => (n === i ? { ...x, ...c } : x)));
              return <div key={i} className="entry-row" role="group" aria-label={`File ${i + 1}`}><TextField label="Name of the file" value={f.name} onChange={(name) => change({ name })} /><SelectField label="Kind" value={f.kind} options={kindOptions.filter((k) => seen.kinds.includes(k.id))} onChange={(kind) => change({ kind: kind as Kind })} />{fileNameOf(f.link) ? <span className="field"><span>File</span><b>{fileNameOf(f.link)}</b></span> : <TextField label="Link" placeholder="https://" value={f.link} onChange={(link) => change({ link })} />}{earlier.length ? <SelectField label="Replaces" value={f.replaces} empty="Nothing, it is new" options={earlier.map((y) => ({ id: y.id, label: y.name }))} onChange={(replaces) => change({ replaces })} /> : null}{files.length > 1 ? <button type="button" className="text-button" onClick={() => setFiles(files.toSpliced(i, 1))}>Remove</button> : null}</div>;
            })}
            <p><button type="button" className="text-button" onClick={() => setFiles([...files, blank(seen.kinds[0])])}>Add another file{linkKey ? " with a link" : ""}</button></p>
            <label className="check"><input type="checkbox" checked={declared} onChange={(e) => setDeclared(e.target.checked)} /> I may give FoN these files for the uses above</label>
            <button className="button button-small button-primary" disabled={waits}>{busy ? "Sending…" : waits ? "Wait for the uploads" : "Send the files"}</button>
          </fieldset>
          <Problem text={problem} />
        </form>
      )}
    </>
  );
}
