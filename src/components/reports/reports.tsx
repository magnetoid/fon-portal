"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { METRICS, metric, mayRead, refreshText, REPORTS, SOURCES, sourceState } from "@/data/metrics";
import { findings, newFindings, partNames, reportHref, valuesOf } from "@/data/reports";
import { isSignedIn } from "@/data/me";
import { resetReports, useReports } from "@/data/reports-store";
import { useSetup } from "@/data/setup-store";
import { personName } from "@/data/work";
import { useWork } from "@/data/work-store";
import { useOneEpisode } from "../episode-choice";
import { Counts } from "../finance/parts";
import { ModulePage } from "../module-page";
import { useWorkspace } from "../workspace";
import { AskIntelligence } from "./ask";
import { Differences } from "./differences";
import { REPORTING, sourceNames, useFigures, ValueCell, Waiting } from "./parts";
import { ReportView } from "./report-view";
import { Saved } from "./saved";
import { Sources } from "./sources";
import { TabRow } from "../tab-row";

const VIEWS = [["overview", "Overview"], ["report", "Figures"], ["differences", "Differences"], ["saved", "Saved reports"], ["definitions", "What figures mean"], ["sources", "Sources"]] as const;

/** One event at a time, with a table of all events below. */
export function useReportScreen() {
  const { roleId } = useWorkspace();
  const one = useOneEpisode(REPORTING);
  const s = useReports();
  const { d, may } = useFigures(roleId);
  const { scope } = one;
  const now = useMemo(() => (scope ? valuesOf(s, d, { scope, from: null, to: null, channel: "" }, may) : []), [s, d, scope, may]);
  const found = useMemo(() => (scope ? findings(d, scope, now) : []), [d, scope, now]);
  return { ...one, s, d, may, now, found, canEdit: one.can("edit"), canApprove: one.can("approve") };
}
export type Screen = ReturnType<typeof useReportScreen>;

export function ReportsScreen() {
  const x = useReportScreen();
  const params = useSearchParams();
  const view = VIEWS.find(([id]) => id === params.get("view"))?.[0] ?? "overview";
  const report = REPORTS.find((r) => r.id === params.get("report"))?.id ?? "tickets";
  const fresh = newFindings(x.s, x.found).length;
  return (
    <ModulePage module="Intelligence" links={[[REPORTING, "/reports", REPORTING], ["AI employees", "/ai-employees", "AI employees"], ["Integrations", "/settings?view=integrations", "Integrations"]]} title={REPORTING} needs={REPORTING}
      note={x.episode ? `${x.episode.name}. Every figure says what it counts, how fresh it is and which records it comes from.` : undefined}
      action={x.episode ? <AskIntelligence scope={x.scope} about={view === "report" ? REPORTS.find((r) => r.id === report)!.label : ""} /> : undefined}
      sample={isSignedIn() ? "Reports, goals and notes on differences are shared with colleagues who may see them. The samples are in this browser only. No account is connected and nothing is sent." : "Reports are made from the sample records of the portal and saved in this browser only. No account is connected and nothing is sent."} resetLabel="Reset reports" resetQuestion="Remove your reports, goals, scans and notes on differences, and bring back the sample? Tasks you made stay." onReset={resetReports}>
      {x.picker}
      {x.episode ? (
        <>
          <TabRow className="report-nav" label="Reports">{VIEWS.map(([id, label]) => <Link key={id} href={`/reports?view=${id}&episode=${x.scope}`} aria-current={view === id ? "page" : undefined}>{label}{id === "differences" && fresh ? ` (${fresh})` : ""}</Link>)}</TabRow>
          <div key={x.scope} className="report-body">
            {!x.d.today ? <Waiting /> : view === "report" ? <ReportView key={report} x={x} report={report} metricId={params.get("metric") ?? ""} /> : view === "differences" ? <Differences x={x} /> : view === "saved" ? <Saved x={x} /> : view === "definitions" ? <Definitions x={x} /> : view === "sources" ? <Sources x={x} /> : <Overview x={x} fresh={fresh} />}
          </div>
        </>
      ) : <p className="empty">There is no active event yet.</p>}
    </ModulePage>
  );
}

function Overview({ x, fresh }: { x: Screen; fresh: number }) {
  const work = useWork().filter((w) => w.scope === x.scope && w.type === "task");
  const gaps = SOURCES.map((v) => ({ v, st: sourceState(x.d, x.scope, v.id) })).filter(({ st }) => st.state !== "fresh");
  const last = x.s.reports.findLast((r) => r.scope === x.scope);
  return (
    <>
      <section className="panel" aria-label="Now">
        <h2>Now</h2>
        <Counts items={[
          ["Open tasks", <Link key="t" href="/projects-tasks">{work.filter((w) => w.status !== "done").length}</Link>],
          ["Waiting for approval", <Link key="a" href="/projects-tasks">{work.filter((w) => w.status === "review").length}</Link>],
          ["New differences", <Link key="d" href={`/reports?view=differences&episode=${x.scope}`}>{fresh}</Link>],
          ["Sources with gaps", <Link key="s" href={`/reports?view=sources&episode=${x.scope}`}>{gaps.length} of {SOURCES.length}</Link>],
        ]} />
        <p className="quiet">{last ? <>Last saved: <Link href={`/reports?view=saved&episode=${x.scope}`}>report {last.n}</Link>, {partNames(last.reports).toLowerCase()}, made by {personName(last.by)}.</> : "No report is saved for this event yet."}</p>
      </section>
      <section className="panel" aria-label="Reports">
        <h2>Reports</h2>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="List of reports">
          <table className="work-table entry">
            <thead><tr><th scope="col">Report</th><th scope="col">What it measures</th><th scope="col">Figures with data</th></tr></thead>
            <tbody>
              <tr><th scope="row"><Link href={`/command-center?episode=${x.scope}`}>Command Center</Link></th><td>Decisions that wait, opening decisions and the main figures</td><td>–</td></tr>
              {REPORTS.map((r) => { const mine = x.now.filter((v) => metric(v.id)!.report === r.id); return <tr key={r.id}><th scope="row"><Link href={reportHref(x.scope, r.id)}>{r.label}</Link></th><td>{r.what}</td><td>{mine.filter((v) => v.state === "ok" || v.state === "partial").length} of {mine.length}</td></tr>; })}
            </tbody>
          </table>
        </div>
      </section>
      <AllEvents x={x} />
    </>
  );
}

const SIDE_BY_SIDE = ["valid", "ad-spend", "documents", "artists", "crew-places", "benefits", "suppliers", "cash-need"];
/** The same figures of every event the role may open. Nothing is added up, because the events are at different points. */
function AllEvents({ x }: { x: Screen }) {
  const { episodes } = useSetup();
  const rows = useMemo(() => episodes.filter((e) => (e.status === "active" || (e.archived?.kind === "held" && e.archived.from === "portal")) && x.may(REPORTING, e.id, "read")).map((e) => ({ e, values: valuesOf(x.s, x.d, { scope: e.id, from: null, to: null, channel: "" }, x.may) })), [episodes, x.s, x.d, x.may]);
  const shown = SIDE_BY_SIDE.map((id) => metric(id)!);
  return (
    <section className="panel" aria-label="All events">
      <h2>All events</h2>
      <p>Amounts are in EUR, each at the rates of its own event.</p>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Events side by side">
        <table className="work-table entry money-table">
          <thead><tr><th scope="col">Event</th>{shown.map((m) => <th key={m.id} scope="col">{m.name}</th>)}</tr></thead>
          <tbody>{rows.map(({ e, values }) => <tr key={e.id}><th scope="row">{e.name}<small>{e.illustrative ? "Example" : e.date ?? "No date yet"}</small></th>{shown.map((m) => { const v = values.find((y) => y.id === m.id)!; return <td key={m.id}>{v.state === "hidden" ? <span className="quiet">Hidden</span> : <Link href={reportHref(e.id, m.report, m.id)}><ValueCell v={v} unit={m.unit} /></Link>}{v.state === "partial" ? <small>Incomplete</small> : null}</td>; })}</tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

function Definitions({ x }: { x: Screen }) {
  return REPORTS.map((r) => (
    <section key={r.id} className="panel" aria-label={r.label}>
      <h2>{r.label}</h2>
      <ul className="rows definitions">{METRICS.filter((m) => m.report === r.id).map((m) => (
        <li key={m.id}><div>
          <b>{mayRead(m, x.scope, x.may) ? <Link href={reportHref(x.scope, m.report, m.id)}>{m.name}</Link> : m.name}</b>
          <small>{m.question}</small>
          <p>{m.counts}{m.per ? `, out of: ${m.per.toLowerCase()}` : ""}.{m.leavesOut ? ` Leaves out: ${m.leavesOut.toLowerCase()}.` : ""}</p>
          <small>{sourceNames(m.sources)} · {personName(m.owner)} · Version {m.version}</small>
          <small>{refreshText(m)} · Days in {x.episode?.timeZone} time</small>
        </div></li>
      ))}</ul>
    </section>
  ));
}
