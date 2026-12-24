"use client";

import Link from "next/link";
import { useState } from "react";
import { compareLessons, saveLesson, verifyLesson, type Lesson, type LessonInput } from "@/data/creative";
import { changeCreative } from "@/data/creative-store";
import { assetById } from "@/data/media";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { MoneyTable } from "../finance/parts";
import { assetHref, CHANNEL_OPTIONS, PickFile } from "../media/parts";
import { dateText } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { DateField, NumberField, SelectField, TextField } from "../work/fields";
import { useWorkspace } from "../workspace";
import { CreativePage, useCreativeData } from "./parts";

const FN = "Creative learning";
export function LearningScreen() {
  const d = useCreativeData(FN);
  const { s, m } = d;
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const [editing, setEditing] = useState<LessonInput | null>(null);
  const [picking, setPicking] = useState(false);
  const [checking, setChecking] = useState<Lesson | null>(null);
  // Lessons are compared across episodes, so this screen follows the top bar and asks for no single one.
  const readable = s.lessons.filter((x) => may(FN, x.scope, "read"));
  const list = readable.filter((x) => inEpisode(x, episodeId)).toReversed();
  return (
    <CreativePage d={{ ...d, picker: null }} title="Creative learning" note="What ran, where, and what it brought. Only like is compared with like." action={d.canEdit ? <button type="button" className="button button-primary" onClick={() => setPicking(true)}>Add a result</button> : undefined}>
      {list.length ? <section className="panel" aria-label="Results"><h2>Results</h2><MoneyTable label="Results" head={["What ran", "Saw it", "Results", "Share", "Days"]}>{list.map((x) => <tr key={x.id}><th scope="row">{x.title}<small>{x.channel}, {x.market}</small></th><td>{x.seen!.toLocaleString("en-GB")}</td><td>{x.results}</td><td>{((x.results! / x.seen!) * 100).toFixed(1)}%</td><td>{(Date.parse(x.to!) - Date.parse(x.from!)) / 864e5 + 1}</td></tr>)}</MoneyTable></section> : <p className="empty">No results yet.</p>}
      {list.map((x) => {
        const against = x.verified && s.lessons.find((y) => y.id === x.verified!.againstId);
        const a = assetById(m, x.assetId);
        return (
          <section key={x.id} className="panel" aria-label={x.title}>
            <header><div><h2>{x.title}</h2><p>{scopeLabel(scopes, x.scope)} · {dateText(x.from)} to {dateText(x.to)} · {x.audience} · goal: {x.objective}</p></div>{x.verified ? <span className="badge badge-done">Confirmed</span> : <span className="badge">Not confirmed</span>}</header>
            <p>We expected: {x.hypothesis}</p>
            {x.verified ? <p><b>{x.lesson}</b></p> : null}
            <p className="quiet">{a ? <Link href={assetHref(a.id)}>{a.name}</Link> : "File"}, version {x.pin}{x.verified && against ? <> · {compareLessons(x, against).text} {personName(x.verified.by)}, <When at={x.verified.at} /></> : ""}</p>
            {x.verified ? null : <div className="inline-actions wrap">{may(FN, x.scope, "approve") ? <button type="button" className="button button-small" onClick={() => setChecking(x)}>Compare and confirm</button> : null}{may(FN, x.scope, "edit") ? <button type="button" className="text-button" onClick={() => setEditing(x)}>Edit</button> : null}</div>}
          </section>
        );
      })}
      {picking ? <PickFile title="Which file ran?" saveLabel="Next" scope={d.scope} whole pin={false} onPick={(r) => setEditing({ id: "", scope: d.scope, title: "", assetId: r.assetId, channel: "", market: "", audience: "", objective: "", from: null, to: null, seen: null, results: null, hypothesis: "", lesson: "" })} onClose={() => setPicking(false)} /> : null}
      {editing ? (
        <FormModal title={editing.id ? `Edit ${editing.title}` : "Add a result"} initial={editing} onClose={() => setEditing(null)} onSave={(r) => changeCreative((y, act) => saveLesson(y, m, r, act))}>
          {(r, set) => (
            <>
              <p>{assetById(m, r.assetId)?.name} in {scopeLabel(scopes, r.scope)}. Enter the numbers from the report of the channel.</p>
              <div className="record-fields two">
                <TextField label="Title" value={r.title} onChange={(title) => set({ title })} />
                <SelectField label="Channel" value={r.channel} empty="Choose" options={CHANNEL_OPTIONS} onChange={(channel) => set({ channel })} />
                <TextField label="Market" value={r.market} onChange={(market) => set({ market })} />
                <TextField label="Audience" value={r.audience} onChange={(audience) => set({ audience })} />
                <TextField label="Goal, counted as a result" value={r.objective} onChange={(objective) => set({ objective })} />
                <DateField label="First day" value={r.from} onSave={(from) => set({ from })} />
                <DateField label="Last day" value={r.to} onSave={(to) => set({ to })} />
                <NumberField label="How many people saw it" min={1} value={r.seen} onChange={(seen) => set({ seen })} />
                <NumberField label="Results" min={0} value={r.results} onChange={(results) => set({ results })} />
              </div>
              <Area label="What we expected" value={r.hypothesis} onChange={(hypothesis) => set({ hypothesis })} />
            </>
          )}
        </FormModal>
      ) : null}
      {checking ? (
        <FormModal title={`Compare ${checking.title}`} saveLabel="Confirm" initial={{ againstId: "", lesson: "" }} onClose={() => setChecking(null)} onSave={(r) => changeCreative((y, act) => verifyLesson(y, checking.id, r.againstId, r.lesson, act))}>
          {(r, set) => { const other = s.lessons.find((y) => y.id === r.againstId); return <><SelectField label="With" value={r.againstId} empty="Choose" options={readable.filter((y) => y !== checking).map((y) => ({ id: y.id, label: `${y.title}, ${scopeLabel(scopes, y.scope)}` }))} onChange={(againstId) => set({ againstId })} />{other ? <p role="status">{compareLessons(checking, other).text}</p> : null}<Area label="What we learned" value={r.lesson} onChange={(lesson) => set({ lesson })} /></>; }}
        </FormModal>
      ) : null}
    </CreativePage>
  );
}
