"use client";

import Link from "next/link";
import { inControl, lastRelease, openIncidents, timeText, nowAndNext, unreleased } from "@/data/production";
import { useNow } from "@/data/production-store";
import { cleared, deadlineOf, GATES, gateState } from "@/data/readiness";
import { rowsToExport } from "@/data/site";
import { personName } from "@/data/work";
import { When } from "../cases/parts";
import { Badge, dayText, ProductionPage, useProductionData } from "./parts";

export function ProductionOverview() {
  const d = useProductionData("Production overview");
  const now = useNow();
  const { s, scope, today } = d;
  const last = lastRelease(s, scope);
  const blocking = d.found.filter((c) => c.blocks).length;
  const waiting = unreleased(s, d.items, scope).length;
  const { next } = nowAndNext(last?.items ?? [], now);
  const incidents = openIncidents(s, scope);
  const needs = s.requirements.filter((r) => r.scope === scope);
  const places = [...new Set(needs.map((r) => r.place))].sort();
  const plots = s.plots.filter((p) => p.scope === scope);
  const held = plots.filter((p) => s.deals.some((x) => !x.ended && x.hold?.plotId === p.id)).length;
  const passes = s.nominations.filter((n) => n.state === "submitted" && s.organisations.find((o) => o.id === n.organisationId)!.scope === scope).length;
  const control = inControl(s, scope);
  const tiles: [name: Parameters<typeof d.may>[0], href: string, title: string, text: string, alert: boolean][] = [
    ["Stage scheduling", "/schedule", last ? `Timetable, version ${last.n}` : "No timetable released yet", [blocking ? `${blocking} to solve before a release` : "", waiting ? `${waiting} ${waiting === 1 ? "change" : "changes"} not released` : last ? "Everything is released" : ""].filter(Boolean).join(" · "), blocking > 0],
    ["Show day", "/show-day", incidents.length ? `${incidents.length} open ${incidents.length === 1 ? "incident" : "incidents"}` : "No open incidents", control ? `${personName(control)} has control` : "Nobody has control yet", incidents.length > 0],
    ["Vendors & venue", "/venue", `${held} of ${plots.length} plots held`, d.episode?.venue || "No venue in Setup yet", false],
    ["Accreditation planning", "/accreditation", `${passes} ${passes === 1 ? "pass" : "passes"} to review`, `${rowsToExport(s, scope).length} rows the provider does not have`, false],
  ];
  return (
    <ProductionPage title="Production overview" note="What still stands between today and the opening." needs="Production overview">
      {d.picker ? <div className="view-options">{d.picker}</div> : null}
      <div className="setup">
        {d.may("Readiness & documents", scope, "read") ? (
          <section className="panel" aria-label="Opening decisions">
            <header><div><h2>Opening decisions</h2><p>Open requirements for each place, in the order of the event.</p></div><Link className="button button-small" href="/readiness">All requirements</Link></header>
            {needs.length ? (
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Open requirements by place">
                <table className="work-table entry">
                  <thead><tr><th scope="col">Place</th>{GATES.map((g) => <th key={g.id} scope="col">{g.label}</th>)}</tr></thead>
                  <tbody>
                    {places.map((place) => <tr key={place}><th scope="row">{place || "Whole event"}</th>{GATES.map((g) => { const list = needs.filter((r) => r.place === place && r.gate === g.id); const open = list.filter((r) => !cleared(r, today)).length; return <td key={g.id}>{!list.length ? "–" : open ? <Link href={`/readiness?gate=${g.id}`}>{open} of {list.length} open</Link> : "All done"}</td>; })}</tr>)}
                    <tr><th scope="row">Decision</th>{GATES.map((g) => { const x = gateState(s, scope, g.id, today); return <td key={g.id}>{x.stale ? <Badge colour="blocked">Decide again</Badge> : x.last ? <Badge colour={x.last.go ? "done" : "blocked"}>{x.last.go ? "Yes" : "Not yet"}</Badge> : <Badge>Not decided</Badge>}</td>; })}</tr>
                    <tr><th scope="row">Decide by</th>{GATES.map((g) => { const x = deadlineOf(s, scope, g.id), y = gateState(s, scope, g.id, today); return <td key={g.id}>{x ? <><span className={(!y.last?.go || y.stale) && today && x.by < today ? "loss" : undefined}>{dayText(x.by)}</span><small>{personName(x.ownerId)}</small></> : "–"}</td>; })}</tr>
                  </tbody>
                </table>
              </div>
            ) : <p className="empty">Nothing on the list yet. <Link href="/readiness">Add the usual requirements</Link></p>}
          </section>
        ) : null}
        <div className="tiles">{tiles.filter(([fn]) => d.may(fn, scope, "read")).map(([, href, title, text, alert]) => <Link key={href} href={href} className="tile"><div><b>{title}</b><small className={alert ? "loss" : undefined}>{text}</small></div></Link>)}</div>
        {last && d.may("Stage scheduling", scope, "read") ? <p className="quiet">{next ? <>Next in the released timetable: <b>{next.title}</b>, {next.stage || "whole site"}, {timeText(next)}. </> : null}Released <When at={last.at} /> by {personName(last.by)}.</p> : null}
      </div>
    </ProductionPage>
  );
}
