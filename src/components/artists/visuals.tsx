"use client";

import Link from "next/link";
import { useState } from "react";
import { bookingById, cueState, hasSlot, lastRun, outputFor, passCue, runLabel, saveCue, saveOutput, slotText, type Cue, type CueState, type Output } from "@/data/artists";
import { changeArtists } from "@/data/artists-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, inEpisode, personName, scopeLabel } from "@/data/work";
import { When } from "../cases/parts";
import { FormModal } from "../settings/form-modal";
import { NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { FileField } from "../work/file-field";
import { useWorkspace } from "../workspace";
import { ArtistsPage, bookingHref, useArtistData } from "./parts";

const FN = "Visual production / LIVUALS";
const STATES: Record<CueState, [string, string]> = { "no-output": ["No screen details", ""], untested: ["Not tested", "review"], again: ["Test again", "blocked"], ready: ["Ready", "done"] };

export function VisualsScreen() {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const { s } = useArtistData();
  const [output, setOutput] = useState<Omit<Output, "id" | "version"> | null>(null);
  const [cue, setCue] = useState<(Omit<Cue, "id" | "fileVersion" | "check" | "runs"> & { id: string | null }) | null>(null);
  const [problem, setProblem] = useState("");
  const here = (scope: string) => inEpisode({ scope }, episodeId) && may(FN, scope, "read");
  const outputs = s.outputs.filter((o) => here(o.scope));
  const cues = s.cues.filter((q) => here(bookingById(s, q.bookingId).scope));
  const sets = s.bookings.filter((b) => !b.ended && hasSlot(b.slot) && here(b.scope) && may(FN, b.scope, "edit"));
  const mine = scopes.filter((x) => may(FN, x.id, "edit"));
  const first = mine.find((x) => x.id === episodeId) ?? mine.at(-1);
  // Stages come from the bookings, so a screen without details is easy to see.
  const missing = [...new Map(sets.filter((b) => !outputFor(s, b)).map((b) => [`${b.scope} ${b.slot.stage.trim().toLowerCase()}`, b])).values()];
  return (
    <ArtistsPage title={FN} note="What plays on the screens during each set, and whether it was tested." needs={FN} action={sets.length ? <button type="button" className="button button-primary" onClick={() => setCue({ id: null, bookingId: sets[0].id, title: "", link: "", operatorId: CURRENT_PERSON_ID, fallback: "", offset: null, timebase: "", format: "" })}>Add a cue</button> : undefined}>
      <div className="setup">
        <section className="panel" aria-label="Screens">
          <header><div><h2>Screens</h2><p>A change here asks for a new test of every cue on that stage.</p></div>{first ? <button type="button" className="button button-small" onClick={() => setOutput({ scope: first.id, stage: "", resolution: "", ratio: "", map: "" })}>Add a stage</button> : null}</header>
          <ul className="rows">
            {outputs.map((o) => <li key={o.id}><div><b>{o.stage}</b><small>{scopeLabel(scopes, o.scope)} · {o.resolution}{o.ratio ? ` · ${o.ratio}` : ""}{o.map ? ` · ${o.map}` : ""} · version {o.version}</small></div>{may(FN, o.scope, "edit") ? <button type="button" className="text-button" onClick={() => setOutput({ scope: o.scope, stage: o.stage, resolution: o.resolution, ratio: o.ratio, map: o.map })}>Edit {o.stage}</button> : null}</li>)}
            {missing.map((b) => <li key={b.id}><div><b>{b.slot.stage}</b><small>{scopeLabel(scopes, b.scope)} · No screen details yet</small></div><button type="button" className="text-button" onClick={() => setOutput({ scope: b.scope, stage: b.slot.stage, resolution: "", ratio: "", map: "" })}>Add details for {b.slot.stage}</button></li>)}
          </ul>
        </section>
        {problem ? <p role="alert" className="field-error">{problem}</p> : null}
        {cues.length ? (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Cues">
            <table className="work-table entry">
              <thead><tr>{["Track or cue", "Set", "If it fails", "Operator", "Test", ""].map((t, i) => <th key={i} scope="col">{t}</th>)}</tr></thead>
              <tbody>{cues.map((q) => {
                const b = bookingById(s, q.bookingId);
                const state = cueState(s, q);
                return (
                  <tr key={q.id}>
                    <th scope="row"><a href={q.link} target="_blank" rel="noopener noreferrer">{q.title}</a><small>{[q.offset != null ? `${q.offset} min into the set` : "", `File version ${q.fileVersion}`, q.format, q.timebase].filter(Boolean).join(" · ")}</small></th>
                    <td><Link href={bookingHref(b.id)}>{b.artist}</Link><small>{b.ended ? "This booking has ended" : slotText(b.slot)}</small></td>
                    <td>{q.fallback || "Nothing yet"}</td><td>{personName(q.operatorId)}</td>
                    <td><span className={`badge badge-${STATES[state][1]}`}>{STATES[state][0]}</span>{q.check ? <small>{personName(q.check.by)} <When at={q.check.at} /></small> : null}{lastRun(q) ? <small>{runLabel(lastRun(q)!)}, <When at={lastRun(q)!.at} />{lastRun(q)!.note ? `: ${lastRun(q)!.note}` : ""}</small> : null}</td>
                    <td>{may(FN, b.scope, "edit") && !b.ended ? <div className="row-actions">{state === "ready" ? null : <button type="button" className="text-button" onClick={() => setProblem(changeArtists((x, act) => passCue(x, q.id, act)))}>It played correctly</button>}<button type="button" className="text-button" onClick={() => setCue({ id: q.id, bookingId: q.bookingId, title: q.title, link: q.link, operatorId: q.operatorId, fallback: q.fallback })}>Edit</button></div> : null}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <p className="empty">No cues here. A cue belongs to a set, so book the artist first.</p>}
      </div>
      {output ? (
        <FormModal title={output.stage ? `Screens on ${output.stage}` : "Add a stage"} initial={output} onClose={() => setOutput(null)} onSave={(r) => changeArtists((x) => saveOutput(x, r))}>
          {(r, set) => (
            <div className="record-fields two">
              {output.stage ? null : <><SelectField label="Episode" value={r.scope} options={mine} onChange={(scope) => set({ scope })} /><TextField label="Stage" value={r.stage} onChange={(stage) => set({ stage })} /></>}
              <TextField label="Resolution" placeholder="3840 × 1080" value={r.resolution} onChange={(resolution) => set({ resolution })} />
              <TextField label="Aspect ratio" placeholder="32:9" value={r.ratio} onChange={(ratio) => set({ ratio })} />
              <TextField label="Screen layout" value={r.map} onChange={(map) => set({ map })} />
            </div>
          )}
        </FormModal>
      ) : null}
      {cue ? (
        <FormModal title={cue.id ? `Edit ${cue.title}` : "Add a cue"} initial={cue} onClose={() => setCue(null)} onSave={(r) => changeArtists((x) => saveCue(x, r))}>
          {(r, set) => (
            <>
              <div className="record-fields two">
                <TextField label="Track or cue" value={r.title} onChange={(title) => set({ title })} />
                {cue.id ? null : <SelectField label="Set" value={r.bookingId} options={sets.map((b) => ({ id: b.id, label: `${b.artist}, ${b.slot.stage}` }))} onChange={(bookingId) => set({ bookingId })} />}
                <FileField label="Link to the file" value={r.link} onChange={(link) => set({ link })} />
                <SelectField label="Operator" value={r.operatorId} options={OPTIONS.people} onChange={(operatorId) => set({ operatorId })} />
                <NumberField label="Starts, minutes into the set" min={0} value={r.offset ?? null} onChange={(offset) => set({ offset })} />
                <TextField label="File format" placeholder="HAP, 3840 × 1080" value={r.format ?? ""} onChange={(format) => set({ format })} />
                <TextField label="Timecode or clock it follows" placeholder="25 fps, from 01:00:00:00" value={r.timebase ?? ""} onChange={(timebase) => set({ timebase })} />
              </div>
              <div className="stacked"><TextField label="What plays if this file fails" value={r.fallback} onChange={(fallback) => set({ fallback })} /></div>
              {cue.id ? <p className="quiet stacked">A new link is a new file version and needs a new test.</p> : null}
            </>
          )}
        </FormModal>
      ) : null}
    </ArtistsPage>
  );
}
