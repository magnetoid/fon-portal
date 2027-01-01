"use client";

import Link from "next/link";
import { useState } from "react";
import { guideFile, guidesOf, issueGuide } from "@/data/creative";
import { changeCreative } from "@/data/creative-store";
import { downloadCsv, downloadFile, toCsv } from "@/data/csv";
import { isSignedIn } from "@/data/me";
import { problemWith, assetById } from "@/data/media";
import { isSharedId } from "@/data/numbering";
import { kindOfFile } from "@/data/package";
import type { Page } from "@/data/shared";
import type { Guide } from "@/data/creative";
import { Modal } from "../work/modal";
import { PrintButton } from "../print-button";
import { PackageModal } from "../media/package";
import { GuideLinks } from "./guide-links";
import { GuideText } from "./guide-text";
import { useShared } from "@/data/shared-store";
import { personName } from "@/data/work";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { TextField } from "../work/fields";
import { CreativePage, useCreativeData } from "./parts";

export function GuidesScreen() {
  const d = useCreativeData("Hosted guide");
  const { s, m, scope, today } = d;
  const [issuing, setIssuing] = useState<Page | null>(null);
  const [packing, setPacking] = useState<Guide | null>(null);
  const [reading, setReading] = useState<Guide | null>(null);
  const pages = useShared().pages.filter((p) => p.scope === scope && (p.module === "Creative & Content" || guidesOf(s, p.id).length));
  const canShare = d.can("share");
  return (
    <CreativePage d={d} title="Hosted guide" note="Issue a page as a guide. An issued version never changes, even when the page or its files do." action={<Link href="/pages" className="button">Pages &amp; guides</Link>}>
      {pages.map((p) => {
        const list = guidesOf(s, p.id).toReversed();
        const wrong = p.blocks.flatMap((b) => { const why = b.assetId ? problemWith(m, { assetId: b.assetId, pin: b.pin ?? null }, "", today) : ""; return why ? [`${assetById(m, b.assetId!)?.name ?? "A file"}: ${why}`] : []; });
        return (
          <section key={p.id} className="panel" aria-label={p.title}>
            <header><div><h2>{p.title}</h2><p>{list.length ? `Version ${list[0].n} is out.` : "Not issued yet."}</p></div><Link href={`/pages?page=${encodeURIComponent(p.id)}`}>Open the page</Link></header>
            {wrong.length ? <ul className="warnings">{wrong.map((x) => <li key={x}>{x}</li>)}</ul> : null}
            {list.length ? <ul className="rows">{list.map((g) => (
              <li key={g.id}><div><b>Version {g.n}</b>{g.note ? <p>{g.note}</p> : null}<small>{personName(g.by)}, <When at={g.at} /> · {g.files.length} {g.files.length === 1 ? "file" : "files"} · check number {g.print}</small></div>
                <button type="button" className="button button-small" onClick={() => setReading(g)}>Read or print<span className="sr-only"> version {g.n} of {g.title}</span></button>
                {canShare ? <span className="inline-actions wrap">{g.files.length ? <button type="button" className="button button-small" onClick={() => setPacking(g)}>Download the files<span className="sr-only"> of version {g.n} of {g.title}</span></button> : null}<button type="button" className="button button-small" onClick={() => downloadFile(`${g.title} ${g.n}`, "html", "text/html", guideFile(g, d.episode!.name))}>Download the guide</button>{g.files.length ? <button type="button" className="text-button" onClick={() => downloadCsv(`${g.title} ${g.n} files`, toCsv([["File", "Version", "File name", "Address"], ...g.files.map((f) => [f.name, f.n, f.filename, f.link])]))}>List of files (CSV)</button> : null}</span> : null}
                <GuideLinks g={g} d={d} newer={list[0].n > g.n ? { n: list[0].n, at: list[0].at } : null} /></li>
            ))}</ul> : null}
            {canShare ? <p><button type="button" className="button button-small button-primary" onClick={() => setIssuing(p)}>Issue {list.length ? `version ${list[0].n + 1}` : "the guide"}</button></p> : null}
          </section>
        );
      })}
      {pages.length ? null : <p className="empty">Write a page in <Link href="/pages">Pages &amp; guides</Link>, give it this episode and the module Creative &amp; Content, and it shows here.</p>}
      {packing ? <PackageModal title={`${packing.title}, version ${packing.n}`} items={packing.files.map((f) => ({ kind: kindOfFile(f) }))} from={isSignedIn() && !packing.files.some((f) => !isSharedId(f.assetId)) ? `/api/package?guide=${encodeURIComponent(packing.id)}` : ""} onClose={() => setPacking(null)} /> : null}
      {reading ? <GuideCopy g={reading} episode={d.episode!.name} onClose={() => setReading(null)} /> : null}
      {issuing ? <FormModal title={`Issue ${issuing.title}`} saveLabel="Issue" initial={{ note: "" }} onClose={() => setIssuing(null)} onSave={(r) => changeCreative((x, act) => issueGuide(x, m, issuing, r.note, today, act))}>{(r, set) => <><p>The text and the exact versions of the files are kept as they are now. Comments and the history of the page are not part of the guide.</p><TextField label="What is new" value={r.note} onChange={(note) => set({ note })} /></>}</FormModal> : null}
    </CreativePage>
  );
}

function GuideCopy({ g, episode, onClose }: { g: Guide; episode: string; onClose: () => void }) {
  return (
    <Modal label={`${g.title}, version ${g.n}`} onClose={onClose}>
      <p className="inline-actions"><PrintButton about={`${g.title}, version ${g.n}`} target="issued-guide" className="button button-primary" /></p>
      <GuideText g={g} episode={episode} id="issued-guide" />
    </Modal>
  );
}
