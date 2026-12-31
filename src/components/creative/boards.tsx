"use client";

import Link from "next/link";
import { useState } from "react";
import { decisionFor } from "@/data/creative";
import { assetById, kindLabel, MOODBOARD, moveOnShelf, putOnShelf, REFERENCE, shelfOf, takeOffShelf, versionOf, type Media, type ShelfItem } from "@/data/media";
import { changeMedia } from "@/data/media-store";
import { addWork } from "@/data/work-store";
import { Area } from "../artists/parts";
import { assetHref, PickFile, RefLine, Thumb } from "../media/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, OPTIONS, SelectField } from "../work/fields";
import { recordHref } from "../work/work-record";
import { CreativePage, useCreativeData } from "./parts";

function Pictures({ m, items, today, canEdit, move = false }: { m: Media; items: ShelfItem[]; today: string; canEdit: boolean; move?: boolean }) {
  const [noting, setNoting] = useState<ShelfItem | null>(null);
  return <><ul className="gallery">{items.map((x) => { const a = assetById(m, x.assetId)!; return (
    <li key={x.id} className="tile-file"><Thumb v={versionOf(m, x) ?? a.versions.at(-1)} kind={a.kind} /><Link href={assetHref(a.id)}><b>{a.name}</b></Link><small>{kindLabel(a.kind)}{a.credit ? ` · ${a.credit}` : ""}</small>{x.note ? <p>{x.note}</p> : null}<RefLine m={m} r={x} channel="" today={today} />
      {canEdit ? <span className="inline-actions">{move ? <><button type="button" className="text-button" aria-label={`Move ${a.name} earlier`} onClick={() => changeMedia((s) => moveOnShelf(s, x.id, -1))}>←</button><button type="button" className="text-button" aria-label={`Move ${a.name} later`} onClick={() => changeMedia((s) => moveOnShelf(s, x.id, 1))}>→</button></> : null}<button type="button" className="text-button" aria-label={`${x.note ? "Edit the note" : "Add a note"} for ${a.name}`} onClick={() => setNoting(x)}>{x.note ? "Edit the note" : "Add a note"}</button><button type="button" className="text-button" onClick={() => changeMedia((s) => takeOffShelf(s, x.id))}>Take away</button></span> : null}
    </li>); })}</ul>
    {noting ? <FormModal title={`Note for ${assetById(m, noting.assetId)!.name}`} initial={{ note: noting.note }} onClose={() => setNoting(null)} onSave={(r) => changeMedia((s) => putOnShelf(s, { ...noting, note: r.note }))}>{(r, set) => <Area label="What to take from this picture, and what not" value={r.note} onChange={(note) => set({ note })} />}</FormModal> : null}</>;
}

export function ReferencesScreen() {
  const d = useCreativeData("Reference bank");
  const { m, scope, today } = d;
  const [adding, setAdding] = useState(false);
  const of = (x: string) => shelfOf(m, x).filter((y) => y.collection === REFERENCE);
  return (
    <CreativePage d={d} title="Reference bank" note="Permanent brand material stays apart from what was made for one episode." action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setAdding(true)}>Add a reference</button> : undefined}>
      <section className="panel" aria-label="Permanent brand references"><h2>Permanent brand references</h2><p>The same for every episode. Do not redraw them.</p>{of("company").length ? <Pictures m={m} items={of("company")} today={today} canEdit={false} /> : <p className="quiet">None yet.</p>}</section>
      <section className="panel" aria-label="References for this episode"><h2>For {d.episode?.name}</h2>{of(scope).length ? <Pictures m={m} items={of(scope)} today={today} canEdit={d.canEdit} /> : <p className="quiet">None yet.</p>}</section>
      {adding ? <PickFile title="Add a reference" scope={scope} whole onPick={(r) => changeMedia((s) => putOnShelf(s, { ...r, scope, collection: REFERENCE, channel: "", note: "" }))} onClose={() => setAdding(false)} /> : null}
    </CreativePage>
  );
}

export function MoodboardScreen() {
  const d = useCreativeData("Moodboard");
  const { s, m, scope, today } = d;
  const [adding, setAdding] = useState(false);
  const [handing, setHanding] = useState(false);
  const [made, setMade] = useState("");
  const look = decisionFor(s, scope, "look");
  const items = shelfOf(m, scope).filter((x) => x.collection === MOODBOARD);
  return (
    <CreativePage d={d} title="Moodboard" note="The chosen look and the pictures that explain it to an illustrator." action={d.canEdit ? <div className="inline-actions wrap"><button type="button" className="button button-primary" onClick={() => setAdding(true)}>Pin a picture</button>{look ? <button type="button" className="button" onClick={() => setHanding(true)}>Hand over to a designer</button> : null}</div> : undefined}>
      <section className="panel" aria-label="Chosen look"><h2>{look ? look.title : "No look chosen yet"}</h2><p>{look ? look.text : <>Compare the ideas in <Link href={`/episode-dna?episode=${scope}`}>Episode DNA</Link> and choose one.</>}</p></section>
      {made ? <p role="status" className="save-bar"><b>Task made.</b><Link href={{ pathname: "/projects-tasks", ...recordHref(made) }}>Open the task</Link></p> : null}
      <section className="panel" aria-label="Pinned pictures"><h2>Pinned pictures</h2>{items.length ? <Pictures m={m} items={items} today={today} canEdit={d.canEdit} move /> : <p className="quiet">None yet.</p>}</section>
      {adding ? <PickFile title="Pin a picture" scope={scope} whole onPick={(r) => changeMedia((x) => putOnShelf(x, { ...r, scope, collection: MOODBOARD, channel: "", note: "" }))} onClose={() => setAdding(false)} /> : null}
      {handing ? (
        <FormModal title="Hand over to a designer" saveLabel="Make the task" initial={{ ownerId: "", due: null as string | null, text: `${look!.title}. ${look!.text}` }} onClose={() => setHanding(false)} onSave={(r) => {
          if (!r.ownerId) return "Choose who does it.";
          if (!r.text.trim()) return "Write the brief.";
          const id = addWork({ type: "task", title: `Final artwork: ${look!.title}`, scope, department: "Creative", ownerId: r.ownerId, due: r.due, brief: r.text.trim() });
          // The pinned pictures go with the task as they are now, so the designer sees what was agreed.
          changeMedia((x) => ({ ...x, taskFiles: [...x.taskFiles, ...[...new Map(items.map((i) => [i.assetId, i])).values()].map((i, n) => ({ id: `u${Math.max(0, ...x.taskFiles.map((f) => Number(f.id.slice(1)))) + n + 1}`, scope, workId: id, assetId: i.assetId, pin: versionOf(m, i)?.n ?? null }))] }));
          setMade(id);
        }}>
          {(r, set) => <><p>This makes a task with the pinned pictures. Nothing is sent outside the portal.</p><div className="record-fields two"><SelectField label="Who does it" value={r.ownerId} empty="Choose" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} /><DateField label="Due date" value={r.due} onSave={(due) => set({ due })} /></div><Area label="Brief" rows={5} value={r.text} onChange={(text) => set({ text })} /></>}
        </FormModal>
      ) : null}
    </CreativePage>
  );
}
