"use client";

import { CATEGORIES, DELIVERABLES, forScale, SCALES } from "@/data/catalogue";
import { HOLDERS, STREAMS, type Holder, type StreamId } from "@/data/plan";
import { FORMATS, FUNCTIONS_OF_AN_EVENT, type Episode } from "@/data/setup";
import { changeEpisode, useSetup } from "@/data/setup-store";
import { Select } from "../select";
import { useWorkspace } from "../workspace";
import { DateField, NumberField, OPTIONS, SelectField, TextField } from "../work/fields";

/** The active episode being edited: the one in the top bar, or the first real one. */
export function useEpisode() {
  const { episodes } = useSetup();
  const { episodeId, setEpisodeId } = useWorkspace();
  const active = episodes.filter((e) => e.status === "active");
  const episode = active.find((e) => e.id === episodeId) ?? active.find((e) => !e.illustrative) ?? active[0];
  return { episode, active, choose: setEpisodeId, save: (change: Partial<Episode>) => changeEpisode(episode.id, change) };
}

type Part = { episode: Episode; set: (change: Partial<Episode>) => void };
const holders = HOLDERS.map((h) => ({ id: h, label: h }));

export function DetailFields({ episode: e, set }: Part) {
  return (
    <div className="record-fields">
      <TextField label="Working name" value={e.name} onChange={(name) => set({ name })} />
      <TextField label="Permanent ID" placeholder="S2/E04" readOnly={e.status === "active"} value={e.code} onChange={(code) => set({ code: code.toUpperCase().trim() })} />
      <SelectField label="Format" value={e.formatId} empty="Not chosen" options={FORMATS} onChange={(formatId) => set({ formatId })} />
      <SelectField label="Owner" value={e.ownerId} empty="Not chosen" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
      <TextField label="Venue" placeholder="Not confirmed" value={e.venue} onChange={(venue) => set({ venue })} />
      <TextField label="City" placeholder="Not confirmed" value={e.city} onChange={(city) => set({ city })} />
      <DateField label="Event date (only when confirmed)" value={e.date} onSave={(date) => set({ date })} />
      <NumberField label="Capacity" min={0} placeholder="Not confirmed" value={e.capacity} onChange={(capacity) => set({ capacity })} />
      <TextField label="Time zone" value={e.timeZone} onChange={(timeZone) => set({ timeZone })} />
    </div>
  );
}

export function HolderFields({ episode: e, set }: Part) {
  const open = FUNCTIONS_OF_AN_EVENT.filter((fn) => !e.holders[fn]);
  return (
    <>
      <div className="holders">
        {FUNCTIONS_OF_AN_EVENT.map((fn) => (
          <SelectField key={fn} label={fn} value={e.holders[fn] ?? ""} empty="Not agreed" options={holders} onChange={(v) => set({ holders: { ...e.holders, [fn]: v as Holder } })} />
        ))}
      </div>
      {open.length ? (
        <p className="quiet stacked">
          {open.length} not agreed yet.{" "}
          <button type="button" className="text-button" onClick={() => set({ holders: { ...e.holders, ...Object.fromEntries(open.map((fn) => [fn, "Out of scope" as Holder])) } })}>Set these to out of scope</button>
        </p>
      ) : null}
    </>
  );
}

export function RightsTable({ episode: e, set }: Part) {
  const change = (id: StreamId, patch: Partial<Episode["plan"]["streams"][StreamId]>) =>
    set({ plan: { ...e.plan, streams: { ...e.plan.streams, [id]: { ...e.plan.streams[id], ...patch } } } });
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Revenue rights">
      <table className="work-table entry">
        <thead><tr><th scope="col">Income</th><th scope="col">Who holds it</th><th scope="col">FoN&apos;s share (%)</th><th scope="col">Paid, days after the event</th></tr></thead>
        <tbody>
          {STREAMS.map((s) => {
            const r = e.plan.streams[s.id];
            return (
              <tr key={s.id}>
                <th scope="row">{s.label}</th>
                <td><Select aria-label={`${s.label}: holder`} value={r.holder} onChange={(ev) => change(s.id, { holder: ev.target.value as Holder })}><option value="">Not agreed</option>{HOLDERS.map((h) => <option key={h}>{h}</option>)}</Select></td>
                <td><input type="number" min={0} max={100} aria-label={`${s.label}: FoN's share`} placeholder={r.holder === "FoN" ? "100" : "0"} value={r.share ?? ""} onChange={(ev) => change(s.id, { share: ev.target.value === "" ? null : Math.min(100, Math.max(0, Number(ev.target.value))) })} /></td>
                <td><input type="number" aria-label={`${s.label}: paid after`} placeholder="Not agreed" value={r.payDay ?? ""} onChange={(ev) => change(s.id, { payDay: ev.target.value === "" ? null : Number(ev.target.value) })} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function WorkPicker({ episode: e, set }: Part) {
  const chosen = new Set(e.scope);
  const toggle = (ids: string[], on: boolean) => set({ scope: DELIVERABLES.map((d) => d.id).filter((id) => (ids.includes(id) ? on : chosen.has(id))) });
  return (
    <>
      <div className="picker-start">
        <span>Start with</span>
        {SCALES.map((s) => <button key={s.id} type="button" className="button button-small" onClick={() => set({ scope: forScale(s.id) })}>{s.label}</button>)}
        <button type="button" className="button button-small" disabled={!e.scope.length} onClick={() => set({ scope: [] })}>Nothing</button>
        <b role="status">{e.scope.length} of {DELIVERABLES.length} chosen</b>
      </div>
      <div className="picker">
        {CATEGORIES.map((c) => {
          const items = DELIVERABLES.filter((d) => d.category === c);
          const count = items.filter((d) => chosen.has(d.id)).length;
          return (
            <details key={c.id}>
              <summary><b>{c.name}</b> <span>{count}/{items.length}</span></summary>
              <label className="check"><input type="checkbox" checked={count === items.length} onChange={(ev) => toggle(items.map((d) => d.id), ev.target.checked)} /> <b>All of these</b></label>
              {items.map((d) => <label key={d.id} className="check"><input type="checkbox" checked={chosen.has(d.id)} onChange={(ev) => toggle([d.id], ev.target.checked)} /> {d.name}</label>)}
            </details>
          );
        })}
      </div>
    </>
  );
}
