"use client";

import { downloadCsv, toCsv } from "@/data/csv";
import { usePress } from "@/data/marketing-store";
import { reportOf } from "@/data/press";
import { personName } from "@/data/work";
import { Counts } from "../finance/parts";
import { PrintButton } from "../print-button";
import { dateText, FileLink } from "../purchases/parts";
import type { MarketingData } from "./parts";

/** The articles that somebody checked and chose for the report, ready to print or save. */
export function CoverageReport({ d }: { d: MarketingData }) {
  const s = usePress();
  const r = reportOf(s, d.scope);
  const event = d.episode?.name ?? "";
  if (!r.rows.length) return <section className="panel stacked" aria-label="Coverage report"><h2>Coverage report</h2><p className="quiet">Choose “Add to the report” next to the articles below. Only articles that somebody checked can go in.</p></section>;
  const seen = (c: (typeof r.rows)[number]) => (c.checked ? `${personName(c.checked.by)}, ${dateText(c.checked.at.slice(0, 10))}` : "Not written down");
  return (
    <section className="panel stacked" aria-label="Coverage report" id="coverage-report" data-print>
      <header><div><h2>Coverage report: {event}</h2><p>{r.from === r.to ? dateText(r.from) : `${dateText(r.from)} to ${dateText(r.to)}`}</p></div>
        {d.can("share") ? <div className="inline-actions wrap"><PrintButton about={`Coverage report, ${event}`} target="coverage-report" className="button button-small" /><button type="button" className="button button-small" onClick={() => downloadCsv(`Coverage report ${event}`, toCsv([["Published", "Outlet", "Headline", "Address", "Copy of", "What it says", "Found", "Checked by", "Online"], ...r.rows.map((c) => [c.date, c.outlet, c.title, c.url, c.originId ? r.origin(c.originId) : "", c.summary, c.at.slice(0, 10), seen(c), c.gone ? `No longer: ${c.gone}` : "Yes"])]))}>Download the table</button></div> : null}
      </header>
      <Counts items={[["Publications", r.rows.length], ["Different stories", r.stories], ["Outlets", r.outlets]]} />
      {r.waiting ? <p className="quiet">{r.waiting} {r.waiting === 1 ? "article still waits" : "articles still wait"} for a check and {r.waiting === 1 ? "is" : "are"} not in this report.</p> : null}
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Articles in the report"><table className="work-table">
        <thead><tr>{["Published", "Outlet", "Headline", "Found", "Checked by"].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{r.rows.map((c) => <tr key={c.id}><td>{dateText(c.date)}</td><td>{c.outlet}</td><th scope="row">{c.gone ? c.title : <FileLink link={c.url}>{c.title}</FileLink>}<small>{c.url}</small>{c.summary ? <small>{c.summary}</small> : null}{c.originId ? <small>Copy of {r.origin(c.originId)}</small> : null}{c.gone ? <small className="loss">No longer online: {c.gone}</small> : null}</th><td>{dateText(c.at.slice(0, 10))}<small>{personName(c.by)}</small></td><td>{seen(c)}</td></tr>)}</tbody>
      </table></div>
    </section>
  );
}
