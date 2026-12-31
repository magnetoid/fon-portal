"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { workerOn } from "@/data/hiring";
import { acknowledge, changedRiders, checkedRider, conflictText, kindLabel, KINDS, lastRelease, planFor, release, releasesOf, removeBlock, saveBlock, savePlan, same, showDay, timeText, unreleased, waitingAcks, type Block, type Change, type Item, type SetPlan } from "@/data/production";
import { changeProduction } from "@/data/production-store";
import { useHiring } from "@/data/people-store";
import { ownerOr } from "@/data/me";
import { CURRENT_PERSON_ID, formatDate, personName } from "@/data/work";
import { bookingHref } from "../artists/parts";
import { caseHref, When } from "../cases/parts";
import { PrintButton } from "../print-button";
import { dateText } from "../purchases/parts";
import { FormModal } from "../settings/form-modal";
import { ReachPanel } from "../shared/reach";
import { NumberField, OPTIONS, SelectField, TextField } from "../work/fields";
import { Badge, ProductionPage, useProductionData, type ProductionData } from "./parts";
import { SaveRelease } from "./save-release";

export function ScheduleScreen() {
  const d = useProductionData("Stage scheduling");
  const { s, scope, canEdit } = d;
  const last = lastRelease(s, scope);
  // People who only read see what was released, not the plan in progress.
  const [view, setView] = useState<"working" | "released" | "versions">("working");
  const shown = canEdit ? view : view === "versions" ? "versions" : "released";
  const [day, setDay] = useState("");
  const [person, setPerson] = useState("");
  const [step, setStep] = useState("60");
  const [block, setBlock] = useState<Block | null>(null);
  const [plan, setPlan] = useState<SetPlan | null>(null);
  const [releasing, setReleasing] = useState(false);
  const all = shown === "working" ? d.items : last?.items ?? [];
  const days = [...new Set(all.map((x) => showDay(x.start)))].sort();
  // Start on the busiest day, which is the day of the show.
  const count = (x: string) => all.filter((i) => showDay(i.start) === x).length;
  const today = days.includes(day) ? day : days.toSorted((a, b) => count(b) - count(a))[0] ?? "";
  const items = all.filter((x) => showDay(x.start) === today && (!person || x.ownerId === person));
  const stages = [...new Set(d.items.map((x) => x.stage).filter(Boolean))];
  const changes = unreleased(s, d.items, scope);
  const open = (x: Item) => {
    if (x.bookingId) return setPlan(planFor(s, x.bookingId));
    const own = s.blocks.find((b) => b.id === x.id);
    if (own) setBlock(own);
  };
  const fresh = (): Block => ({ id: "", scope, kind: "soundcheck", stage: stages[0] ?? "", title: "", start: today ? `${today}T12:00` : d.episode?.date ? `${d.episode.date}T12:00` : "", end: today ? `${today}T13:00` : "", zone: d.zone, ownerId: ownerOr("production-lead"), equipment: "" });
  return (
    <ProductionPage title="Stage scheduling" note={`Times are local, ${d.zone}. A day ends at six in the morning.`} needs="Stage scheduling" action={canEdit ? <button type="button" className="button button-primary" onClick={() => setBlock(fresh())}>Add to the timetable</button> : undefined}>
      <div className="view-tabs" role="group" aria-label="Show">
        {([["working", "Working timetable"], ["released", last ? `Released, version ${last.n}` : "Released"], ["versions", "All versions"]] as const).filter(([id]) => canEdit || id !== "working").map(([id, label]) => <button key={id} type="button" aria-pressed={shown === id} onClick={() => setView(id)}>{label}</button>)}
      </div>
      {d.picker || shown !== "versions" ? (
        <div className="view-options">
          {d.picker}
          {shown === "versions" ? null : <><SelectField label="Day" value={today} options={days.map((x) => ({ id: x, label: `${formatDate(x)} ${x.slice(0, 4)}` }))} onChange={setDay} /><SelectField label="Call sheet for" value={person} empty="Everybody" options={OPTIONS.people} onChange={setPerson} /><SelectField label="Scale" value={step} options={SCALES} onChange={setStep} /></>}
        </div>
      ) : null}
      <div className="setup">
        {shown === "versions" ? <Versions d={d} /> : <>
          {shown === "released" && last ? <p className="quiet">Released <When at={last.at} /> by {personName(last.by)}. <SaveRelease r={last} episode={d.episode!.name} /></p> : null}
          {items.length ? <><Grid items={items} step={Number(step)} onOpen={shown === "working" ? open : undefined} /><p><PrintButton target="call-sheet" label="Print this day" about={d.episode?.name ?? ""} /></p><CallSheet items={items} title={person ? `Call sheet for ${personName(person)}` : "Timetable"} note={`${dateText(today)}, ${d.zone}. ${shown === "working" ? "Working timetable, not released." : `Released version ${last?.n}.`}`} /></> : <p className="empty">{shown === "released" && !last ? "No timetable has been released yet." : "Nothing here for this day and person."}</p>}
          {shown === "working" ? <Checks d={d} changes={changes} onRelease={() => setReleasing(true)} /> : null}
          {shown === "working" && d.episode ? <><Riders d={d} /><ReachPanel episode={d.episode} /></> : null}
          <Crew d={d} day={today} />
        </>}
      </div>
      {block ? <BlockForm block={block} stages={stages} onClose={() => setBlock(null)} /> : null}
      {plan ? <PlanForm d={d} plan={plan} onClose={() => setPlan(null)} /> : null}
      {releasing ? (
        <FormModal title={`Release version ${(last?.n ?? 0) + 1}`} saveLabel="Release" initial={{ note: "" }} onClose={() => setReleasing(false)} onSave={(r) => changeProduction((x, act) => release(x, scope, d.items, last?.n ?? 0, r.note, act))}>
          {(r, set) => <><p>Show day and everybody who only reads will use this version. Sets on hold stay out of it.</p><ChangeList changes={changes} /><div className="stacked"><TextField label="Note for the team" value={r.note} onChange={(note) => set({ note })} /></div></>}
        </FormModal>
      ) : null}
    </ProductionPage>
  );
}

const minutes = (local: string, day: string) => (Date.parse(`${local}:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 60_000;
/** The minutes that one column stands for. A finer scale makes the timetable wider. */
const SCALES = [{ id: "60", label: "One hour" }, { id: "30", label: "30 minutes" }, { id: "15", label: "15 minutes" }];
const COLUMN = 120;

/** The timetable is wider than paper, so the paper gets a list. */
function CallSheet({ items, title, note }: { items: Item[]; title: string; note: string }) {
  return (
    <div id="call-sheet" className="print-only">
      <h1>{title}</h1><p>{note}</p>
      <table><thead><tr><th>Time</th><th>What</th><th>Where</th><th>Who</th></tr></thead>
        <tbody>{items.toSorted((a, b) => a.start.localeCompare(b.start)).map((x) => <tr key={x.id}><td>{x.start.slice(11)}{x.start === x.end ? "" : `–${x.end.slice(11)}`}</td><td>{x.title.toLowerCase().startsWith(kindLabel(x.kind).toLowerCase()) ? "" : `${kindLabel(x.kind)}: `}{x.title}{x.tentative ? " (on hold)" : ""}</td><td>{x.stage || "Whole site"}</td><td>{personName(x.ownerId)}</td></tr>)}</tbody></table>
    </div>
  );
}

/** One row for each stage. Things that overlap get their own line, so nothing hides behind another. */
function Grid({ items, step, onOpen }: { items: Item[]; step: number; onOpen?: (x: Item) => void }) {
  const day = showDay(items[0].start);
  const from = Math.floor(Math.min(...items.map((x) => minutes(x.start, day))) / 60);
  const to = Math.max(from + 6, Math.ceil(Math.max(...items.map((x) => minutes(x.end, day) + (x.start === x.end ? 60 : 0))) / 60));
  const stages = [...new Set(items.map((x) => x.stage))].sort((a, b) => Number(!!a) - Number(!!b) || a.localeCompare(b));
  const columns = Array.from({ length: ((to - from) * 60) / step }, (_, i) => from * 60 + i * step);
  const HOUR = (COLUMN * 60) / step;
  return (
    <div className="run-grid" tabIndex={0} role="region" aria-label="Timetable">
      <div style={{ "--hours": columns.length, "--hour": `${COLUMN}px` } as CSSProperties}>
        <div className="run-hours" aria-hidden="true"><span />{columns.map((m) => <span key={m}>{String(Math.floor(m / 60) % 24).padStart(2, "0")}:{String(m % 60).padStart(2, "0")}</span>)}</div>
        {stages.map((stage) => {
          const ends: number[] = [];
          const placed = items.filter((x) => x.stage === stage).map((x) => {
            const start = minutes(x.start, day);
            const end = x.start === x.end ? start + 60 : minutes(x.end, day);
            const free = ends.findIndex((e) => e <= start);
            const lane = free < 0 ? ends.length : free;
            ends[lane] = end;
            return { x, lane, left: ((start - from * 60) / 60) * HOUR, width: ((end - start) / 60) * HOUR };
          });
          return (
            <section key={stage} className="run-row" aria-label={stage || "Whole site"}>
              <h2>{stage || "Whole site"}</h2>
              <ul style={{ height: ends.length * 58 + 8 }}>{placed.map(({ x, lane, left, width }) => {
                const inside = <><b>{x.title}</b><small>{x.start.slice(11)}{x.start === x.end ? "" : `–${x.end.slice(11)}`}{x.tentative ? " · on hold" : ""}</small></>;
                const box = { className: `run-item run-${x.kind}${x.tentative ? " run-tentative" : ""}`, title: `${kindLabel(x.kind)}: ${x.title}, ${timeText(x)}` };
                return <li key={x.id} style={{ left, width: width - 3, top: lane * 58 + 6 }}>{onOpen ? <button type="button" {...box} onClick={() => onOpen(x)}>{inside}</button> : <div {...box}>{inside}</div>}</li>;
              })}</ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export const ChangeList = ({ changes }: { changes: Change[] }) => <ul className="rows">{changes.map((c) => <li key={c.id}><div><b>{c.title}</b>{c.text.map((t) => <small key={t}>{t}</small>)}</div></li>)}</ul>;

function Checks({ d, changes, onRelease }: { d: ProductionData; changes: Change[]; onRelease: () => void }) {
  const stop = d.found.some((c) => c.blocks);
  const last = lastRelease(d.s, d.scope);
  return (
    <>
      {d.found.length ? (
        <section className="panel" aria-label="Overlaps">
          <h2>Overlaps</h2>
          <ul className="rows">{d.found.map((c) => <li key={`${c.a.id} ${c.b.id} ${c.why}`}><div><b>{conflictText(c)}</b><small>{timeText(c.a)} and {timeText(c.b)}</small></div>{c.blocks ? <Badge colour="blocked">Solve before a release</Badge> : c.a.tentative || c.b.tentative ? <Badge>One is on hold</Badge> : <Badge colour="review">Check</Badge>}</li>)}</ul>
        </section>
      ) : null}
      <section className="panel" aria-label="Not released yet">
        <header><div><h2>Not released yet</h2><p>{changes.length ? "The team still works from the earlier version." : "The released timetable is up to date."}</p></div>{changes.length ? <button type="button" className="button button-small button-primary" disabled={stop} onClick={onRelease}>Release version {(last?.n ?? 0) + 1}</button> : null}</header>
        {changes.length ? <ChangeList changes={changes} /> : null}
      </section>
    </>
  );
}

/** A new rider can change the changeover, the equipment and the people on the stage. */
function Riders({ d }: { d: ProductionData }) {
  const list = changedRiders(d.s, d.artists, d.cases, d.scope);
  if (!list.length) return null;
  return (
    <section className="panel" aria-label="Changed riders">
      <h2>Changed riders</h2>
      <p>Look at the changeover, the shared equipment and the people for these sets again.</p>
      <ul className="rows">{list.map((x) => <li key={x.booking.id}><div><b>{x.booking.artist}, version {x.n}</b><small>Last looked at: version {x.seen}. {personName(x.ownerId)} is at the stage. {x.booking.caseId && d.may("Advancing", d.scope, "read") ? <Link href={caseHref(x.booking.caseId)}>Read the rider</Link> : null}</small></div>{d.canEdit ? <button type="button" className="button button-small" onClick={() => changeProduction((s) => checkedRider(s, x.booking.id, x.n))}>I checked version {x.n}<span className="sr-only"> of {x.booking.artist}</span></button> : null}</li>)}</ul>
    </section>
  );
}

function Crew({ d, day }: { d: ProductionData; day: string }) {
  const shifts = useHiring().shifts.filter((x) => x.scope === d.scope && showDay(x.start) === day);
  if (!d.may("Crew & freelancers", d.scope, "read") || !shifts.length) return null;
  return (
    <section className="panel" aria-label="Crew shifts">
      <header><div><h2>Crew shifts</h2><p>From People. Shifts change there.</p></div><Link className="button button-small" href="/crew">Open crew</Link></header>
      <ul className="rows">{shifts.map((x) => { const who = workerOn(x, d.cases); return <li key={x.id}><div><b>{x.role}, {x.worksite}</b><small>{timeText(x)}</small></div>{who ? <span>{who.party}</span> : <Badge colour="blocked">Nobody yet</Badge>}</li>; })}</ul>
    </section>
  );
}

function Versions({ d }: { d: ProductionData }) {
  const all = releasesOf(d.s, d.scope).toReversed();
  const [problem, setProblem] = useState("");
  if (!all.length) return <p className="empty">No timetable has been released yet.</p>;
  return <>{problem ? <p role="alert" className="field-error">{problem}</p> : null}{all.map((r, i) => {
    const waiting = waitingAcks(r);
    return (
      <section key={r.id} className="panel" aria-label={`Version ${r.n}`}>
        <header><div><h2>Version {r.n}</h2><p><When at={r.at} /> by {personName(r.by)}{r.note ? `. ${r.note}` : ""}</p></div>{i ? <Badge>Replaced</Badge> : <Badge colour="done">Current</Badge>}</header>
        {r.n === 1 ? <p>{r.items.length} items in the first version.</p> : <ChangeList changes={r.changes} />}
        {!i && r.n > 1 ? <p className="quiet">{waiting.length ? `Waiting for ${waiting.map(personName).join(", ")} to read it.` : "Everybody it touches has read it."}</p> : null}
        <div className="inline-actions wrap">{!i && r.n > 1 && waiting.includes(CURRENT_PERSON_ID) ? <button type="button" className="button button-small button-primary" onClick={() => setProblem(changeProduction((x, act) => acknowledge(x, r.id, act)))}>I have read it</button> : null}<SaveRelease r={r} episode={d.episode!.name} /></div>
      </section>
    );
  })}</>;
}

function BlockForm({ block, stages, onClose }: { block: Block; stages: string[]; onClose: () => void }) {
  return (
    <FormModal title={block.id ? `Edit ${block.title}` : "Add to the timetable"} initial={{ ...block, remove: false }} onClose={onClose} onSave={({ remove, ...r }) => changeProduction((s) => (remove ? removeBlock(s, r.id) : saveBlock(s, r)))}>
      {(r, set) => {
        const point = r.kind === "doors" || r.kind === "curfew";
        return (
          <>
            {block.id ? null : <p className="quiet">Artist sets come from <Link href="/bookings">Bookings</Link>, so they are not added here.</p>}
            <div className="record-fields two stacked">
              <SelectField label="What" value={r.kind} options={KINDS} onChange={(kind) => set({ kind: kind as Block["kind"] })} />
              <TextField label="Name" value={r.title} onChange={(title) => set({ title })} />
              <TextField label="Stage. Leave empty for the whole site" list="stages" value={r.stage} onChange={(stage) => set({ stage })} />
              <SelectField label="Person" value={r.ownerId} empty="Nobody yet" options={OPTIONS.people} onChange={(ownerId) => set({ ownerId })} />
              <TextField label={point ? "Time" : "Start"} type="datetime-local" value={r.start} onChange={(start) => set({ start })} />
              {point ? null : <TextField label="End" type="datetime-local" value={r.end} onChange={(end) => set({ end })} />}
              <TextField label="Shared equipment" value={r.equipment} onChange={(equipment) => set({ equipment })} />
            </div>
            <datalist id="stages">{[...new Map(stages.map((x) => [x.toLowerCase(), x])).values()].map((x) => <option key={x} value={x} />)}</datalist>
            {block.id ? <label className="check stacked"><input type="checkbox" checked={r.remove} onChange={(e) => set({ remove: e.target.checked })} /> Remove it from the working timetable</label> : null}
          </>
        );
      }}
    </FormModal>
  );
}

function PlanForm({ d, plan, onClose }: { d: ProductionData; plan: SetPlan; onClose: () => void }) {
  const set = d.items.find((x) => x.id === plan.bookingId)!;
  const shares = d.items.filter((x) => x.id !== set.id && x.bookingId !== set.bookingId && x.equipment && same(x.equipment, plan.equipment));
  return (
    <FormModal title={set.title} initial={plan} onClose={onClose} onSave={(r) => changeProduction((s) => savePlan(s, r))}>
      {(r, put) => (
        <>
          <p>{set.stage}, {timeText(set)}. {d.may("Bookings", d.scope, "read") ? <><Link href={bookingHref(plan.bookingId)}>Move the set in its booking</Link>.</> : "The artist team moves the set."}</p>
          <div className="record-fields two stacked">
            <SelectField label="Person at the stage" value={r.ownerId} options={OPTIONS.people} onChange={(ownerId) => put({ ownerId })} />
            <NumberField label="Changeover before the set, minutes" min={0} step={5} value={r.changeover || null} onChange={(n) => put({ changeover: n ?? 0 })} />
            <TextField label="Shared equipment" value={r.equipment} onChange={(equipment) => put({ equipment })} />
          </div>
          {shares.length ? <p className="quiet">Also used by {shares.map((x) => x.title).join(", ")}.</p> : null}
        </>
      )}
    </FormModal>
  );
}
