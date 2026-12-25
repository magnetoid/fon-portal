/** Sample reports, made with the same rules as real ones. */
import { SAMPLE_SOURCES, SAMPLE_FINANCE } from "./finance-sample";
import { EMPTY_MERCHANDISE } from "./merchandise";
import type { Data } from "./metrics";
import { EMPTY_REPORTS, makeReport, savePlan, setTarget, type R, type Reports } from "./reports";
import { EMPTY_SERVICE } from "./service";

function sample(): Reports {
  let s = EMPTY_REPORTS;
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const scope = "s2-e03";
  const day = "2026-12-21";
  // The day before one order was refunded, so the next report has something to explain.
  const d: Data = { f: { ...SAMPLE_FINANCE, sales: SAMPLE_FINANCE.sales.filter((x) => x.date <= day) }, src: SAMPLE_SOURCES, merch: EMPTY_MERCHANDISE, people: [], mayMail: () => false, service: EMPTY_SERVICE, scans: [], off: [], today: day };
  ok(setTarget(s, { metricId: "sold", scope, value: 100, due: "2026-12-24", note: "First sales week" }, { by: "marketing-lead", at: "2026-12-14T09:00:00.000Z" }));
  ok(makeReport(s, d, { scope, from: null, to: null, channel: "", reports: ["tickets", "marketing", "finance"], note: "", replaces: "" }, () => true, { by: "finance-lead", at: `${day}T16:00:00.000Z` }));
  ok(savePlan(s, { scope, reports: ["tickets", "marketing", "finance"], every: 7, next: "2026-12-28", ownerId: "finance-lead", forIds: ["creative-lead", "marketing-lead"] }, day));
  return s;
}
export const SAMPLE_REPORTS: Reports = sample();
