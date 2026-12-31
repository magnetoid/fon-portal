"use client";

import Link from "next/link";
import { useState } from "react";
import { saveScope, scopeChanges, scopeVersions, type ScopeChange } from "@/data/episode-scope";
import { evaluate, euro } from "@/data/plan";
import { checkEpisode, dueChanges, FUNCTIONS_OF_AN_EVENT, moveDate, planOf, stillOpen } from "@/data/setup";
import { useSetup } from "@/data/setup-store";
import { CURRENT_PERSON_ID, formatDate, personName } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { When } from "../cases/parts";
import { ReachPanel } from "../shared/reach";
import { TextField } from "../work/fields";
import { DetailFields, useEpisode, WorkPicker } from "./episode-parts";

export function ScopeView() {
  const { episode, save } = useEpisode();
  const { episodes } = useSetup();
  const work = useWork();
  const [draft, setDraft] = useState<typeof episode | null>(null);
  const [error, setError] = useState("");
  const shown = draft ?? episode;
  const [reason, setReason] = useState("");
  const leaves = !!episode.date && shown.date !== episode.date;
  const moving = dueChanges(work, episode).length;
  const open = stillOpen(episode);
  function saveDetails() {
    const problem = checkEpisode(shown, episodes);
    setError(problem);
    if (problem) return;
    const { name, formatId, ownerId, venue, city, date, capacity, timeZone, venueContact, handover } = shown;
    const move = moveDate(episode, date, reason, { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
    if (typeof move === "string") return setError(move);
    save({ name: name.trim(), formatId, ownerId, venue, city, ...move, capacity, timeZone, venueContact, handover });
    setDraft(null);
    setReason("");
  }
  return (
    <>
      <section className="panel">
        <h2>Details</h2>
        <p>{open.length ? `Still open: ${open.join(", ")}.` : "Everything is filled in."}</p>
        <DetailFields episode={shown} set={(change) => setDraft({ ...shown, ...change })} />
        <div className="record-fields two stacked">
          <TextField label="Venue contact" value={shown.venueContact} onChange={(venueContact) => setDraft({ ...shown, venueContact })} />
          <TextField label="Handover notes" value={shown.handover} onChange={(handover) => setDraft({ ...shown, handover })} />
        </div>
        {leaves ? <div className="stacked"><TextField label={`Why the event leaves ${formatDate(episode.date!)} ${episode.date!.slice(0, 4)}`} value={reason} onChange={setReason} /><p className="quiet">Nothing else moves by itself. After you save, the list below names every place that still has the old date.</p></div> : null}
        {error ? <p role="alert" className="field-error">{error}</p> : null}
        <div className="form-actions"><button type="button" className="button button-primary" disabled={!draft} onClick={saveDetails}>Save details</button></div>
        {moving ? <p role="status">{moving} {moving === 1 ? "deadline" : "deadlines"} can move with the event date. <Link href="/setup?view=tasks">Review them</Link></p> : null}
        {episode.moves?.length ? <details><summary>The date moved {episode.moves.length === 1 ? "once" : `${episode.moves.length} times`}</summary><ul className="rows">{episode.moves.toReversed().map((m) => <li key={m.at}><div><b>{formatDate(m.from)} {m.from.slice(0, 4)} to {m.to ? `${formatDate(m.to)} ${m.to.slice(0, 4)}` : "no date yet"}</b><small>{m.reason} · {personName(m.by)}, <When at={m.at} /></small></div></li>)}</ul></details> : null}
      </section>
      <ReachPanel episode={episode} />
      <section className="panel">
        <h2>Work this episode needs</h2>
        <p>Choosing work creates no tasks. Removing it here keeps tasks that already exist. <Link href="/setup?view=tasks">Open the task generator</Link></p>
        <WorkList key={episode.id} />
      </section>
      <Compare />
    </>
  );
}

/** Chosen first, then compared with the list in use, and only then saved as a new version. */
function WorkList() {
  const { episode, save } = useEpisode();
  const work = useWork();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const shown = draft ?? episode.scope;
  const { added, removed } = scopeChanges(episode, shown, work);
  const versions = scopeVersions(episode);
  const now = versions.at(-1)!;
  const stop = () => { setDraft(null); setNote(""); setProblem(""); };
  function keep() {
    const next = saveScope(episode, shown, note, { by: CURRENT_PERSON_ID, at: new Date().toISOString() });
    if (typeof next === "string") return setProblem(next);
    save(next);
    stop();
  }
  const list = (title: string, items: ScopeChange[], say: string) => (items.length ? <><h3>{title}</h3><ul className="rows">{items.map((x) => <li key={x.id}><div><b>{x.name}</b>{x.task ? <small>{say}</small> : null}</div></li>)}</ul></> : null);
  return (
    <>
      <WorkPicker episode={{ ...episode, scope: shown }} set={(change) => { setDraft(change.scope ?? shown); setProblem(""); }} />
      {added.length || removed.length ? (
        <section className="revision stacked" aria-label="Review the changes">
          <p><b>{[added.length && `${added.length} added`, removed.length && `${removed.length} removed`].filter(Boolean).join(", ")}.</b> Nothing is saved yet.</p>
          {list("Added", added, "Its task from before is still there.")}
          {list("Removed", removed, "Its task stays. Close it yourself if nobody needs it.")}
          <TextField label="Why it changes (optional)" value={note} onChange={setNote} />
          <div className="form-actions"><button type="button" className="button button-primary" onClick={keep}>Save as version {now.n + 1}</button><button type="button" className="button" onClick={stop}>Drop the changes</button></div>
        </section>
      ) : null}
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      {versions.length > 1 ? (
        <details className="stacked"><summary>Version {now.n} is in use. Earlier versions</summary>
          <ul className="rows">{versions.toReversed().map((v, i) => {
            const before = versions[versions.length - 2 - i];
            const diff = before ? scopeChanges({ id: episode.id, scope: before.scope }, v.scope, []) : null;
            return <li key={v.n}><div><b>Version {v.n}</b><small>{v.scope.length} chosen{diff ? ` · ${diff.added.length} added, ${diff.removed.length} removed` : ""}{v.by ? <> · {personName(v.by)}, <When at={v.at} /></> : ""}</small>{v.note ? <small>{v.note}</small> : null}{diff ? <small>{[...diff.added.map((x) => `+ ${x.name}`), ...diff.removed.map((x) => `− ${x.name}`)].slice(0, 6).join(", ")}{diff.added.length + diff.removed.length > 6 ? ` and ${diff.added.length + diff.removed.length - 6} more` : ""}</small> : null}</div>{i ? <button type="button" className="button button-small" aria-label={`Compare with version ${v.n}`} onClick={() => setDraft(v.scope)}>Compare and use again</button> : <span className="badge badge-done">In use</span>}</li>;
          })}</ul>
        </details>
      ) : null}
    </>
  );
}

function Compare() {
  const today = useToday();
  const { active } = useEpisode();
  const work = useWork();
  const columns = active.map((e) => ({ e, money: evaluate(planOf(e)), tasks: work.filter((i) => i.type === "task" && i.scope === e.id).length }));
  const held = (e: (typeof active)[number], ...holders: string[]) => FUNCTIONS_OF_AN_EVENT.filter((fn) => holders.includes(e.holders[fn] ?? "")).length;
  const rows: [string, (c: (typeof columns)[number]) => string | number][] = [
    ["Date", ({ e }) => (e.date ? formatDate(e.date, today) : "Not confirmed")],
    ["Capacity", ({ e }) => e.capacity ?? "Not confirmed"],
    ["Work chosen", ({ e }) => e.scope.length],
    ["Tasks", (c) => c.tasks],
    ["Functions: FoN / venue / not agreed", ({ e }) => `${held(e, "FoN")} / ${held(e, "Venue")} / ${held(e, "")}`],
    ["FoN income", (c) => euro(c.money.revenue)],
    ["Result", (c) => euro(c.money.profit)],
    ["Cash needed first", (c) => euro(c.money.peakFunding)],
  ];
  return (
    <section className="panel">
      <h2>Compare episodes</h2>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Compare episodes">
        <table className="work-table entry">
          <thead><tr><th scope="col"><span className="sr-only">Figure</span></th>{columns.map((c) => <th key={c.e.id} scope="col">{c.e.name}{c.e.illustrative ? " (sample)" : ""}</th>)}</tr></thead>
          <tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th>{columns.map((c) => <td key={c.e.id}>{value(c)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}
