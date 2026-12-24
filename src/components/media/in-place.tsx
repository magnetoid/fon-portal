"use client";

import Link from "next/link";
import { useState } from "react";
import { addToTask, assetById, filesOfTask, newer, pinTaskFile, removeTaskFile, versionOf } from "@/data/media";
import { changeMedia, useMedia } from "@/data/media-store";
import type { Block } from "@/data/shared";
import type { WorkItem } from "@/data/work";
import { useToday } from "@/data/work-store";
import { TextField } from "../work/fields";
import { assetHref, PickFile, PinField, RefLine, Thumb } from "./parts";

/** Files from the library on a task. */
export function TaskFiles({ item }: { item: WorkItem }) {
  const m = useMedia();
  const today = useToday();
  const [picking, setPicking] = useState(false);
  const files = filesOfTask(m, item.id);
  return (
    <section className="record-section" aria-label="Files from the library">
      <h2>Files from the library</h2>
      {files.length ? <ul className="rows">{files.map((x) => { const next = newer(m, x); return <li key={x.id}><div><Link href={assetHref(x.assetId)}><b>{assetById(m, x.assetId)?.name ?? "File"}</b></Link><RefLine m={m} r={x} channel="" today={today} /></div><span className="inline-actions wrap">{next ? <button type="button" className="button button-small" onClick={() => changeMedia((s) => pinTaskFile(s, x.id, next))}>Take version {next}</button> : null}<button type="button" className="text-button" onClick={() => changeMedia((s) => removeTaskFile(s, x.id))}>Remove</button></span></li>; })}</ul> : null}
      <button type="button" className="button button-small" onClick={() => setPicking(true)}>Use a file</button>
      {picking ? <PickFile title="Use a file" scope={item.scope} onPick={(r) => changeMedia((s) => addToTask(s, { ...r, scope: item.scope, workId: item.id }))} onClose={() => setPicking(false)} /> : null}
    </section>
  );
}

/** A picture or link on a page that points at the library. */
export function LibraryBlock({ block: b, onChange }: { block: Block; onChange: (patch: Partial<Block>) => void }) {
  const m = useMedia();
  const today = useToday();
  const a = assetById(m, b.assetId!);
  const r = { assetId: b.assetId!, pin: b.pin ?? null };
  return (
    <div className="linked-block library-block">
      {a ? <Thumb v={versionOf(m, r)} kind={a.kind} /> : null}
      <p>{a ? <Link href={assetHref(a.id)}><b>{a.name}</b></Link> : <b>This file is not in the library.</b>}<RefLine m={m} r={r} channel="" today={today} /></p>
      <div className="entry-row"><TextField label="Caption" value={b.text} onChange={(text) => onChange({ text })} />{a ? <PinField m={m} r={r} onChange={(pin) => onChange({ pin })} /> : null}<button type="button" className="text-button" onClick={() => onChange({ assetId: undefined, pin: undefined })}>Take the file out</button></div>
    </div>
  );
}
export function PickForPage({ scope, image, onChange }: { scope: string; image: boolean; onChange: (patch: Partial<Block>) => void }) {
  const [picking, setPicking] = useState(false);
  return <><button type="button" className="text-button" onClick={() => setPicking(true)}>Choose from the library</button>{picking ? <PickFile title="Use a file on this page" scope={scope} kinds={image ? ["image", "design"] : undefined} onPick={(r) => onChange({ assetId: r.assetId, pin: r.pin, url: "" })} onClose={() => setPicking(false)} /> : null}</>;
}
