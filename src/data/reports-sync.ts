"use client";

/** Keeps reports, goals, followed differences, regular reports, scans and broken sources the same as in the database. */
import { createRecordSync, keepApart } from "./record-sync";
import { getReports, onReportChange, setReports } from "./reports-store";
import { getEpisodes } from "./setup-store";
import { differs, isSharedReport, reportEntries, reportId, reportName, toReportEntry, toReportInput, toReports, type ReportEntry, type SavedReportRow } from "./shared-reports";

const all = () => reportEntries(getReports());
const setAll = (entries: ReportEntry[]) => setReports(toReports(entries, getReports()));
const sync = createRecordSync<ReportEntry, SavedReportRow>({
  key: "fon-reports-sync-v1", url: "/api/reports", afterTyping: 100, lookAgain: 60_000, join: "careful",
  all, setAll, onChange: onReportChange, name: reportName, isShared: (e) => isSharedReport(e, getEpisodes()), toInput: toReportInput, fromSaved: toReportEntry, differs,
  // A corrected report follows the one it replaces.
  parent: (e) => (e.kind === "report" && e.record.replaces ? reportId("report", e.record.replaces) : null),
  // A goal or a report that nobody else can see would only mislead, so it goes.
  refusedNew: (e) => { setAll(all().filter((x) => x.id !== e.id)); return ""; },
  onSwitch: keepApart("fon-reports-kept-v1", all, setAll),
});
export const syncReports = sync.start;
/** Amounts stand in reports, so they leave this device with the person. */
export const forgetReports = sync.forget;
