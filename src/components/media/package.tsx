"use client";

import { useEffect, useState } from "react";
import { KINDS } from "@/data/media";
import { sizeText, type Left, type PackItem, type Packed } from "@/data/package";
import { Problem } from "../purchases/parts";
import { Modal } from "../work/modal";
import { Checks } from "./parts";

type List = { files: Omit<Packed, "id">[]; left: Left[]; bytes: number; problem: string };
/** What a package would have in it, before it is downloaded. `from` is its address, and nothing where nobody signs in. */
export function PackageModal({ title, items, from, onClose }: { title: string; items: Pick<PackItem, "kind">[]; from: string; onClose: () => void }) {
  const here = KINDS.filter((k) => items.some((x) => x.kind === k.id));
  const [kinds, setKinds] = useState<string[]>(here.map((k) => k.id));
  const [list, setList] = useState<List | null>(null);
  const [problem, setProblem] = useState("");
  const url = `${from}${from.includes("?") ? "&" : "?"}kinds=${kinds.join(",")}`, none = !kinds.length;
  useEffect(() => {
    if (!from || none) return;
    const stop = new AbortController();
    setList(null); setProblem("");
    fetch(`${url}&list=1`, { signal: stop.signal }).then(async (r) => { const x = await r.json() as List & { error?: string }; if (r.ok) setList(x); else setProblem(x.error ?? "The list does not open right now."); })
      .catch(() => { if (!stop.signal.aborted) setProblem("The list does not open right now. Check your connection and try again."); });
    return () => stop.abort();
  }, [from, url, none]);
  const bad = problem || (none ? "" : list?.problem ?? "");
  return (
    <Modal label={`Download ${title}`} onClose={onClose}>
      <h2>Download {title}</h2>
      <p>One ZIP file with the originals and a list of them. Nothing is replaced by a small picture.</p>
      {here.length > 1 ? <Checks label="Which files" options={here.map((k) => ({ id: k.id, label: k.label }))} value={kinds} onChange={setKinds} /> : null}
      {from ? null : <p className="returned">Downloading together works where people sign in and upload files. The samples have no originals.</p>}
      {none ? <p className="quiet">Choose at least one kind.</p> : null}
      <Problem text={bad} />
      {from && !none && !list && !problem ? <p role="status">Looking at the files…</p> : null}
      {list && !none ? <>
        {list.files.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="In the package"><table className="work-table"><thead><tr><th scope="col">File</th><th scope="col">Version</th><th scope="col">File name</th><th scope="col">Size</th></tr></thead>
          <tbody>{list.files.map((f) => <tr key={f.path}><th scope="row">{f.name}{f.note ? <small>{f.note}</small> : null}</th><td>{f.n}</td><td>{f.path.replace("Files/", "")}</td><td>{sizeText(f.size)}<small>{f.size.toLocaleString("en-GB")} bytes</small></td></tr>)}</tbody></table></div> : null}
        {list.left.length ? <section aria-label="Not in the package"><h3>Not in the package</h3><ul className="warnings">{list.left.map((f, i) => <li key={i}>{f.name}, version {f.n}: {f.why}</li>)}</ul></section> : null}
        {!bad && list.files.length ? <p className="inline-actions"><a className="button button-primary" href={url} download>Download {list.files.length} {list.files.length === 1 ? "file" : "files"}, {sizeText(list.bytes)}</a></p> : null}
        {!bad && !list.files.length ? <p>There is no original to download.</p> : null}
      </> : null}
    </Modal>
  );
}
