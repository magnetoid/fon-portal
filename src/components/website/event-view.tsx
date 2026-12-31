"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useNow } from "@/data/production-store";
import { readAnswer, countdown, dateLine, isOff, lineup, longDate, newsLabel, placeLine, stageOf, timetableOf, type EventContent } from "@/data/website";
import { useToday } from "@/data/work-store";
import { Backdrop, Digits } from "./parts";

/** One event from one version of its content: a release on the website, or a draft in the preview. */
export function EventView({ c, children }: { c: EventContent; children?: ReactNode }) {
  const now = useNow();
  const stage = stageOf(c, useToday());
  const left = countdown(c, now);
  const days = timetableOf(c);
  const news = newsLabel(c), off = isOff(c);
  const unknown = c.sets.filter((x) => !x.start);
  return (
    <>
      <section className="site-hero">
        <Backdrop key={`${c.film?.assetId} ${c.film?.pin}`} picture={c.picture} film={c.film} />
        <p className="site-kicker">Season {c.season}{stage === "past" ? " / Archive" : news ? ` / ${news}` : stage === "concept" ? " / Concept that did not open" : ""}</p>
        <h1>{c.name}</h1>
        {left ? <div className="site-figures" role="group" aria-label="Time until the doors open"><Digits label="Days" n={left.days} /><Digits label="Hours" n={left.hours} /><Digits label="Minutes" n={left.minutes} /></div> : null}
        {stage === "concept" ? null : <p className="site-when">{dateLine(c)} · {placeLine(c)}</p>}
        <p>{c.summary}</p>
        <div className="site-actions">
          {stage === "event" && c.tickets && !news ? <a className="site-button big" href={c.tickets} target="_blank" rel="noreferrer">Buy tickets<span className="sr-only"> (opens a new tab)</span></a> : <Link className="site-button big" href="/website/events">Explore events</Link>}
          {stage === "past" ? <Link className="site-button yellow" href="/website/relive">Relive</Link> : null}
        </div>
      </section>
      <div className="site-body">
        {news ? <p className="site-note" role="status"><b>{news}.</b> {c.news === "sold-out" ? "There are no tickets left." : c.news === "cancelled" ? "This event does not take place." : "The new date will be on this page."}</p> : stage === "event" && !c.tickets ? <p className="site-note">Tickets are not on sale yet.</p> : null}
        {off ? null : c.sets.length ? <section aria-label="Lineup"><h2>Lineup</h2><ul className="site-lineup">{lineup(c).map((x) => <li key={x}>{x}</li>)}</ul></section> : stage === "event" ? <section aria-label="Lineup"><h2>Lineup</h2><p>The lineup is not announced yet.</p></section> : null}
        {days.length && !off ? (
          <section aria-label="Timetable">
            <h2>Timetable</h2>
            {days.map(({ day, sets }) => <div key={day}><h3>{longDate(day)}</h3><ul className="site-times">{sets.map((x) => <li key={x.id}><b>{x.start.slice(11)}{x.end ? ` to ${x.end.slice(11)}` : ""}</b><span>{x.artist}</span><small>{x.stage}</small></li>)}</ul></div>)}
            <p className="site-small">Times are local to the event.{unknown.length ? ` Not public yet: ${unknown.map((x) => x.artist).join(", ")}.` : ""}</p>
          </section>
        ) : null}
        {stage === "event" && !off ? <section aria-label="Getting there"><h2>Getting there</h2><p>{placeLine(c)}.{c.doors ? ` Doors open at ${c.doors}.` : ""}</p>{c.access ? <p>{c.access}</p> : null}</section> : null}
        {c.faq.length ? <section aria-label="Questions"><h2>Questions</h2>{c.faq.map((f) => <details key={f.id}><summary>{f.q}</summary><p>{readAnswer(f.a, c).text}</p></details>)}</section> : null}
        {children}
      </div>
    </>
  );
}
