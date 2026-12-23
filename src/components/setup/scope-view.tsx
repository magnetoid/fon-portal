"use client";

import Link from "next/link";
import { useState } from "react";
import { evaluate, euro } from "@/data/plan";
import { checkEpisode, dueChanges, FUNCTIONS_OF_AN_EVENT, planOf, stillOpen } from "@/data/setup";
import { useSetup } from "@/data/setup-store";
import { formatDate } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { TextField } from "../work/fields";
import { DetailFields, useEpisode, WorkPicker } from "./episode-parts";

export function ScopeView() {
  const { episode, save } = useEpisode();
  const { episodes } = useSetup();
  const work = useWork();
  const [draft, setDraft] = useState<typeof episode | null>(null);
  const [error, setError] = useState("");
  // Only the detail fields wait for Save. The work list saves at once.
  const shown = draft ?? episode;
  const moving = dueChanges(work, episode).length;
  const open = stillOpen(episode);
  function saveDetails() {
    const problem = checkEpisode(shown, episodes);
    setError(problem);
    if (problem) return;
    const { name, formatId, ownerId, venue, city, date, capacity, timeZone, venueContact, handover } = shown;
    save({ name: name.trim(), formatId, ownerId, venue, city, date, capacity, timeZone, venueContact, handover });
    setDraft(null);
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
        {error ? <p role="alert" className="field-error">{error}</p> : null}
        <div className="form-actions"><button type="button" className="button button-primary" disabled={!draft} onClick={saveDetails}>Save details</button></div>
        {moving ? <p role="status">{moving} {moving === 1 ? "deadline" : "deadlines"} can move with the event date. <Link href="/setup?view=tasks">Review them</Link></p> : null}
      </section>
      <section className="panel">
        <h2>Work this episode needs</h2>
        <p>Choosing work creates no tasks. Removing it here keeps tasks that already exist. <Link href="/setup?view=tasks">Open the task generator</Link></p>
        <WorkPicker episode={episode} set={save} />
      </section>
      <Compare />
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
