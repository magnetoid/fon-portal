"use client";

import Link from "next/link";
import { useState } from "react";
import { guideFile, guidesOf, issueGuide } from "@/data/creative";
import { changeCreative } from "@/data/creative-store";
import { downloadCsv, downloadFile, toCsv } from "@/data/csv";
import { problemWith, assetById } from "@/data/media";
import type { Page } from "@/data/shared";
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
                {canShare ? <span className="inline-actions wrap"><button type="button" className="button button-small" onClick={() => downloadFile(`${g.title} ${g.n}`, "html", "text/html", guideFile(g, d.episode!.name))}>Download the guide</button>{g.files.length ? <button type="button" className="text-button" onClick={() => downloadCsv(`${g.title} ${g.n} files`, toCsv([["File", "Version", "File name", "Address"], ...g.files.map((f) => [f.name, f.n, f.filename, f.link])]))}>List of files (CSV)</button> : null}</span> : null}</li>
            ))}</ul> : null}
            {canShare ? <p><button type="button" className="button button-small button-primary" onClick={() => setIssuing(p)}>Issue {list.length ? `version ${list[0].n + 1}` : "the guide"}</button></p> : null}
          </section>
        );
      })}
      {pages.length ? null : <p className="empty">Write a page in <Link href="/pages">Pages &amp; guides</Link>, give it this episode and the module Creative &amp; Content, and it shows here.</p>}
      {issuing ? <FormModal title={`Issue ${issuing.title}`} saveLabel="Issue" initial={{ note: "" }} onClose={() => setIssuing(null)} onSave={(r) => changeCreative((x, act) => issueGuide(x, m, issuing, r.note, today, act))}>{(r, set) => <><p>The text and the exact versions of the files are kept as they are now. Comments and the history of the page are not part of the guide.</p><TextField label="What is new" value={r.note} onChange={(note) => set({ note })} /></>}</FormModal> : null}
    </CreativePage>
  );
}
