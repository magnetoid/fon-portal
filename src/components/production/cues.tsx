"use client";

import { useState } from "react";
import { recordCue, runLabel, type CueRun } from "@/data/artists";
import { changeArtists } from "@/data/artists-store";
import { cuePack, lastRelease, timeText } from "@/data/production";
import { personName } from "@/data/work";
import { Area } from "../artists/parts";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { Badge, type ProductionData } from "./parts";

const FN = "Visual production / LIVUALS";

/** What plays on the screens tonight, at the released times, and what really happened. */
export function Cues({ d }: { d: ProductionData }) {
  const [form, setForm] = useState<{ id: string; title: string; what: CueRun["what"] } | null>(null);
  const [problem, setProblem] = useState("");
  const last = lastRelease(d.s, d.scope);
  if (!last || !d.may(FN, d.scope, "read")) return null;
  const list = cuePack(d.artists, last.items), can = d.may(FN, d.scope, "edit");
  const run = (id: string, what: CueRun["what"]) => setProblem(changeArtists((s, act) => recordCue(s, id, what, "", act)));
  return (
    <section className="panel" aria-label="Visual cues">
      <h2>Visual cues</h2>
      <p>At the times of version {last.n}. Write down what was released and what really played.</p>
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {list.length ? <ul className="rows">{list.map((q) => {
        const runs = d.artists.cues.find((x) => x.id === q.id)!.runs ?? [], now = runs.at(-1)?.what;
        return (
          <li key={q.id}>
            <div><b>{timeText({ start: q.at, end: q.at })} {q.title}</b><small>{q.artist}, {q.stage} · {personName(q.operatorId)} · file version {q.fileVersion}{q.note ? ` · ${q.note}` : ""}</small><small>If it fails: {q.fallback || "nothing yet"}</small>
              {runs.map((r, i) => <small key={i}><When at={r.at} /> {runLabel(r)}{r.fileVersion === q.fileVersion ? "" : ` (file version ${r.fileVersion})`}, {personName(r.by)}{r.note ? `: ${r.note}` : ""}</small>)}</div>
            {q.ready ? null : <Badge colour="blocked">Not tested</Badge>}
            {can ? <div className="row-actions">
              {now === "released" ? <button type="button" className="text-button" aria-label={`Played: ${q.title}`} onClick={() => run(q.id, "played")}>Played</button> : <button type="button" className="text-button" aria-label={`Release: ${q.title}`} onClick={() => run(q.id, "released")}>{now ? "Release again" : "Release"}</button>}
              {now === "fallback" ? null : <button type="button" className="text-button" aria-label={`Fallback: ${q.title}`} onClick={() => setForm({ id: q.id, title: q.title, what: "fallback" })}>Fallback played</button>}
              {now ? null : <button type="button" className="text-button" aria-label={`Not used: ${q.title}`} onClick={() => setForm({ id: q.id, title: q.title, what: "skipped" })}>Not used</button>}
            </div> : null}
          </li>
        );
      })}</ul> : <p className="empty">No cues in this timetable.</p>}
      {form ? (
        <FormModal title={form.title} saveLabel="Write it down" initial={{ note: "" }} onClose={() => setForm(null)} onSave={(r) => changeArtists((s, act) => recordCue(s, form.id, form.what, r.note, act))}>
          {(r, set) => <Area label={form.what === "fallback" ? "What went wrong with the file" : "Why it was not used"} value={r.note} onChange={(note) => set({ note })} />}
        </FormModal>
      ) : null}
    </section>
  );
}
