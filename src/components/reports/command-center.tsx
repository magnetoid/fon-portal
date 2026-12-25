"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { mayOpen } from "@/data/dashboard";
import { metric } from "@/data/metrics";
import { inControl, pendingHandover } from "@/data/production";
import { GATES, gateState } from "@/data/readiness";
import { findings, mayLook, newFindings, reportHref, valuesOf } from "@/data/reports";
import { useReports } from "@/data/reports-store";
import { personName } from "@/data/work";
import { useWorld } from "../assistant/world";
import { useOneEpisode } from "../episode-choice";
import { Badge, dayText } from "../production/parts";
import { Due } from "../work/views";
import { useWorkspace } from "../workspace";
import { REPORTING, SeverityBadge, useFigures, ValueCell, Waiting } from "./parts";

const HEADLINES = ["valid", "ticket-income", "documents", "artists", "crew-places", "cash-need"];
const FIRST = 12;

/** One event on one page. It keeps nothing: every line opens the record it comes from, and the lists are the ones of My Work. */
export function CommandCenter() {
  const { episode, picker } = useOneEpisode();
  if (!episode) return <div className="notice"><h1>Command Center</h1><p>There is no active event yet.</p><Link href="/" className="button">Company Home</Link></div>;
  return <Center key={episode.id} episode={episode} picker={picker} />;
}
function Center({ episode, picker }: { episode: NonNullable<ReturnType<typeof useOneEpisode>["episode"]>; picker: ReturnType<typeof useOneEpisode>["picker"] }) {
  const { roleId } = useWorkspace();
  const scope = episode.id;
  const s = useReports();
  const { d, may } = useFigures(roleId);
  const { today, waiting } = useWorld(roleId, scope);
  const [all, setAll] = useState(false);
  const values = useMemo(() => valuesOf(s, d, { scope, from: null, to: null, channel: "" }, may), [s, d, scope, may]);
  const found = useMemo(() => newFindings(s, findings(d, scope, values)).filter((f) => mayLook(f.key, may)), [s, d, scope, values, may]);
  // Work for the whole company has its own place in My Work.
  const list = waiting.filter((w) => w.scope === scope).toSorted((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));
  const figures = HEADLINES.flatMap((id) => values.filter((v) => v.id === id && v.state !== "hidden"));
  const reports = may(REPORTING, scope, "read");
  const p = d.src.production;
  const pending = pendingHandover(p, scope);
  return (
    <div className="work">
      <div className="page-heading">
        <div><h1>Command Center</h1><p>{[episode.name, episode.code, episode.city, episode.date ? dayText(episode.date) : "No date yet"].filter(Boolean).join(" · ")}</p></div>
        <Link href="/my-work" className="button button-primary">Resume My Work</Link>
      </div>
      {picker}
      {today ? <>
      {figures.length ? <section aria-label="Main figures"><dl className="counts command-counts">{figures.map((v) => { const m = metric(v.id)!; return <div key={v.id}><dt>{reports ? <Link href={reportHref(scope, m.report, m.id)}>{m.name}</Link> : m.name}</dt><dd><ValueCell v={v} unit={m.unit} /></dd>{v.state === "partial" ? <small>Incomplete</small> : null}</div>; })}</dl></section> : null}
      <section className="panel" aria-label="Decisions to make">
        <header><div><h2>Decisions to make</h2><p>{list.length ? `${list.length} ${list.length === 1 ? "thing waits" : "things wait"} for a person, the earliest first.` : "Everything your role may see for this event."}</p></div><span className="inline-actions wrap"><Link href="/calendar" className="button button-small">Episode calendar</Link>{mayOpen(roleId, "/setup") ? <Link href="/setup?view=scope" className="button button-small">Review episode scope</Link> : null}</span></header>
        {list.length ? (
          <>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="What waits">
              <table className="work-table entry"><thead><tr><th scope="col">Record</th><th scope="col">Who decides</th><th scope="col">Due</th><th scope="col">Next action</th></tr></thead>
                <tbody>{list.slice(0, all ? undefined : FIRST).map((w) => <tr key={w.id}><th scope="row">{w.title}</th><td>{w.who || personName(w.ownerId)}</td><td><Due item={{ due: w.due, status: "review" }} today={today} /></td><td>{w.href ? <Link href={w.href}>{w.text}</Link> : w.text}</td></tr>)}</tbody></table>
            </div>
            {list.length > FIRST ? <button type="button" className="text-button stacked" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${list.length}`}</button> : null}
          </>
        ) : <p className="empty">Nothing waits for a decision.</p>}
      </section>
      <div className="two-columns">
        {may("Production overview", scope, "read") ? (
          <section className="panel" aria-label="Production">
            <h2>Production</h2>
            <p>{inControl(p, scope) ? `${personName(inControl(p, scope)!)} is in control.` : "Nobody has taken control yet."}{pending ? ` Handover to ${personName(pending.to)} waits.` : ""}</p>
            <ul className="rows">{GATES.map((g) => { const x = gateState(p, scope, g.id, today); return <li key={g.id}><div><Link href="/production"><b>{g.label}</b></Link><small>{x.total ? `${x.total - x.open.length} of ${x.total} documents cleared` : "No documents are required yet"}</small></div>{x.stale ? <Badge colour="blocked">Check again</Badge> : x.last?.go ? <Badge colour="done">Yes</Badge> : x.last ? <Badge colour="blocked">No</Badge> : <Badge>Not decided</Badge>}</li>; })}</ul>
          </section>
        ) : null}
        {reports ? (
          <section className="panel" aria-label="Differences">
            <h2>Differences</h2>
            <p>Goals that are not reached and sources with gaps.</p>
            {found.length ? <ul className="rows">{found.slice(0, 5).map((f) => <li key={f.key}><div><Link href={f.href}><b>{f.title}</b></Link><small>{f.evidence}</small></div><SeverityBadge s={f.severity} /></li>)}</ul> : <p className="empty">Nothing new.</p>}
            <Link href={`/reports?view=differences&episode=${scope}`}>Open all differences</Link>
          </section>
        ) : null}
      </div>
      </> : <Waiting />}
    </div>
  );
}
