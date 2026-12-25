import { beforeAll, describe, expect, it } from "vitest";
import { EMPTY_SERVICE } from "@/data/service";
import { cashOf, importSales, reportOf, SALE_COLUMNS, type Finance } from "@/data/finance";
import { SAMPLE_FINANCE, SAMPLE_SOURCES } from "@/data/finance-sample";
import { SAMPLE_MERCHANDISE } from "@/data/merchandise-sample";
import { measure, metric, METRICS, REPORTS, valueText, type Data, type Query, type Value } from "@/data/metrics";
import { behind, changesBetween, closeLook, EMPTY_REPORTS, findings, follow, importScans, makeReport, markSeen, newFindings, readable, removeTarget, reportCsv, reportSteps, savePlan, setTarget, stopPlan, turnOff, turnOn, valuesOf, type R, type ReportInput, type Reports } from "@/data/reports";
import { SAMPLE_REPORTS } from "@/data/reports-sample";

const E = "s2-e03";
const DEMO = "s2-demo";
const act = { by: "finance-lead", at: "2026-12-25T10:00:00.000Z" };
const all = () => true;
const base: Data = { f: SAMPLE_FINANCE, src: SAMPLE_SOURCES, merch: SAMPLE_MERCHANDISE, people: [], mayMail: all, service: EMPTY_SERVICE, scans: [], off: [], today: "2026-12-25" };
const q = (scope = E, more: Partial<Query> = {}): Query => ({ scope, from: null, to: null, channel: "", ...more });
const get = (id: string, d = base, query = q(), may: Parameters<typeof measure>[3] = all) => measure(metric(id)!, d, query, may);
const ok = (r: R): Reports => { if (typeof r === "string") throw new Error(r); return r; };
const input = (more: Partial<ReportInput> = {}): ReportInput => ({ ...q(), reports: ["tickets", "marketing", "finance"], note: "", replaces: "", ...more });

describe("figures", () => {
  it("keeps orders, tickets, scans and people apart", () => {
    let f: Finance = { ...SAMPLE_FINANCE, sales: [] };
    const add = (row: string) => { const r = importSales(f, E, "Test shop", `${SALE_COLUMNS.join(",")}\n${row}`, act); if (typeof r === "string") throw new Error(r); f = r; };
    add("sale,A-1,,tickets,2026-12-20,2,120,0,0,0,EUR");
    let s = ok(importScans(EMPTY_REPORTS, { ...f }, E, "scan,order,ticket,person,time\n1,A-1,T1,,2026-12-24 20:00\n2,A-1,T1,,2026-12-24 20:05", base.today));
    const d = (): Data => ({ ...base, f, scans: s.scans });
    const show = () => ["orders", "sold", "refunded", "valid", "scans", "entries", "ticket-income"].map((id) => get(id, d()).value);
    expect(show()).toEqual([1, 2, 0, 2, 2, 1, 120]);
    expect(get("visitors", d())).toMatchObject({ state: "empty", value: null });
    add("refund,A-1-R,A-1,tickets,2026-12-22,1,60,0,0,0,EUR");
    expect(show()).toEqual([1, 2, 1, 1, 2, 1, 60]);
    // The sum leads to the sale and to the refund.
    expect(get("ticket-income", d()).records.map((r) => r.value)).toEqual([120, -60]);
    s = ok(importScans(s, f, E, "scan,order,ticket,person,time\n3,A-1,T2,P9,2026-12-24 21:00", base.today));
    expect(get("entries", d())).toMatchObject({ state: "partial", value: 2, notes: ["Order A-1 has more used than valid tickets"] });
    expect(get("visitors", d())).toMatchObject({ state: "partial", value: 1 });
  });

  it("shows the same amounts as Finance", () => {
    for (const scope of [E, DEMO]) {
      const r = reportOf(SAMPLE_FINANCE, SAMPLE_SOURCES, scope, base.today);
      const total = (list: { committed: number }[]) => list.reduce((n, l) => n + l.committed, 0);
      expect(get("costs", base, q(scope)).value).toBeCloseTo(total(r.lines), 2);
      expect(get("result", base, q(scope)).value).toBe(r.result);
      expect(get("paid", base, q(scope)).value).toBeCloseTo(r.lines.reduce((n, l) => n + l.paid, 0), 2);
      expect(get("cash-need", base, q(scope)).value).toBe(cashOf(SAMPLE_FINANCE, SAMPLE_SOURCES, scope, base.today, true).need);
    }
    expect(get("ticket-income").value).toBe(reportOf(SAMPLE_FINANCE, SAMPLE_SOURCES, E, base.today).income.find((l) => l.id === "tickets")!.committed);
  });

  it("has records that add up to every amount and count", () => {
    for (const scope of [E, DEMO]) for (const m of METRICS) {
      const v = get(m.id, base, q(scope));
      if (v.value === null || m.unit === "times" || m.id === "cash-need") continue;
      const sum = v.records.reduce((n, r) => n + (r.value ?? 0), 0);
      if (m.unit !== "percent") expect(v.value, m.id).toBeCloseTo(sum, 2);
      else if (m.id !== "crew-places") expect(v.value, m.id).toBeCloseTo((sum / v.records.length) * 100, 1);
    }
  });

  it("tells a silent source, nothing to measure and a real zero apart", () => {
    expect(get("sold", base, q(DEMO))).toMatchObject({ state: "none", value: null });
    expect(get("documents", base, q(DEMO))).toMatchObject({ state: "empty", value: null });
    expect(get("incidents", base, q(DEMO))).toMatchObject({ state: "ok", value: 0 });
    const text = (id: string) => valueText(get(id, base, q(DEMO)), metric(id)!.unit);
    expect([text("sold"), text("documents"), text("incidents")]).toEqual(["No data", "Nothing to measure", "0"]);
    expect(get("result", base, q(DEMO))).toMatchObject({ state: "partial", notes: ["No ticket orders have arrived"] });
  });

  it("names an amount without a rate instead of adding a zero", () => {
    const d = { ...base, f: { ...SAMPLE_FINANCE, rates: [] } };
    expect(get("costs", d).notes.join()).toContain("GBP has no exchange rate");
    expect(get("costs", d).records.some((r) => r.value === null)).toBe(true);
    expect(get("costs", d).state).toBe("partial");
  });

  it("marks figures of a source that is off or old", () => {
    expect(get("ad-spend").notes).toEqual(["Ad reports is older than 3 days"]);
    const s = ok(turnOff(EMPTY_REPORTS, E, "orders", "The export fails", act));
    expect(get("sold", { ...base, off: s.off })).toMatchObject({ state: "partial", value: 67, asOf: "2026-12-22" });
    expect(get("sold", { ...base, off: turnOn(s, E, "orders", act).off }).state).toBe("ok");
    expect(turnOff(s, E, "orders", "Again", act)).toMatch(/already/);
  });

  it("filters by day and channel, only where that means something", () => {
    expect(get("sold", base, q(E, { from: "2026-12-19", to: "2026-12-20" })).value).toBe(27);
    expect(get("refunded", base, q(E, { to: "2026-12-21" })).value).toBe(0);
    const spent = (channel: string) => get("ad-spend", base, q(E, { channel })).value!;
    const channels = [...new Set(SAMPLE_SOURCES.marketing.placements.map((p) => p.channel))];
    expect(channels.reduce((n, c) => n + spent(c), 0)).toBe(spent(""));
    expect(get("sold", base, q(E, { channel: "TikTok" })).value).toBe(67);
  });

  it("hides what a role may not read, and amounts without financial details", () => {
    const v = get("costs", base, q(), (_f, _s, right) => right === "read");
    expect(v).toEqual({ id: "costs", state: "hidden", value: null, asOf: "", notes: [], records: [], goal: null });
    expect(get("sold", base, q(), (_f, _s, right) => right === "read").value).toBe(67);
  });

  it("defines every figure once", () => {
    expect(new Set(METRICS.map((m) => m.id)).size).toBe(METRICS.length);
    for (const r of REPORTS) expect(METRICS.some((m) => m.report === r.id)).toBe(true);
    for (const m of METRICS) expect(m.unit === "percent" ? m.per : m.counts, m.id).not.toBe("");
  });
});

describe("goals", () => {
  it("knows the wrong side of a goal", () => {
    const v = (value: number | null, goal: number): Pick<Value, "state" | "value" | "goal"> => ({ state: value === null ? "none" : "ok", value, goal: { value: goal, label: "", due: null } });
    expect(behind(v(67, 100), "more")).toBe(33);
    expect(behind(v(110, 100), "more")).toBeNull();
    expect(behind(v(3, 0), "less")).toBe(3);
    expect(behind(v(null, 100), "more")).toBeNull();
  });
  it("needs a reason and can be removed", () => {
    expect(setTarget(EMPTY_REPORTS, { metricId: "sold", scope: E, value: 5, due: null, note: " " }, act)).toMatch(/where/);
    expect(setTarget(EMPTY_REPORTS, { metricId: "sold", scope: E, value: null, due: null, note: "x" }, act)).toBe("Enter the goal.");
    const goal = (s: Reports, query = q()) => valuesOf(s, base, query, all).find((v) => v.id === "sold")!.goal?.value;
    expect(goal(SAMPLE_REPORTS)).toBe(100);
    expect(goal(SAMPLE_REPORTS, q(E, { from: "2026-12-20" }))).toBeUndefined();
    expect(goal(ok(removeTarget(SAMPLE_REPORTS, E, "sold", act)))).toBeUndefined();
  });
  it("waits until the day of the goal", () => {
    const late = (due: string) => { const s = ok(setTarget(EMPTY_REPORTS, { metricId: "sold", scope: E, value: 100, due, note: "x" }, act)); return findings(base, E, valuesOf(s, base, q(), all)).some((f) => f.title === "Tickets sold"); };
    expect([late("2026-12-26"), late("2026-12-25")]).toEqual([false, true]);
  });
});

describe("differences", () => {
  const found = findings(base, E, valuesOf(SAMPLE_REPORTS, base, q(), all));
  const gap = found.find((f) => f.title === "Tickets sold")!;
  const give = (s: Reports) => follow(s, gap, { ownerId: "marketing-lead", due: "2026-12-28" }, base.today, act);

  it("makes one task, however often the report is made", () => {
    const r = give(SAMPLE_REPORTS);
    if (typeof r === "string") throw new Error(r);
    expect(r.task).toMatchObject({ title: "Look at: Tickets sold", ownerId: "marketing-lead", scope: E, priority: "High" });
    expect(give(r.reports)).toBe("Somebody already follows this.");
    const again = ok(makeReport(r.reports, base, input(), all, act));
    expect(newFindings(again, found).some((f) => f.key === gap.key)).toBe(false);
    expect(again.reports.at(-1)!.looks.find((l) => l.key === gap.key)!.state).toContain("Marketing lead looks at it");
  });
  it("cannot be called fixed while it is there, and an accepted one returns when figures change", () => {
    const r = give(SAMPLE_REPORTS);
    if (typeof r === "string") throw new Error(r);
    const { id } = r.reports.looks[0];
    expect(closeLook(r.reports, id, "fixed", "Done", found, act)).toMatch(/still there/);
    expect(closeLook(r.reports, id, "accepted", "", found, act)).toMatch(/Write why/);
    const done = ok(closeLook(r.reports, id, "accepted", "Sales opened late", found, act));
    expect(newFindings(done, found)).not.toContain(gap);
    expect(newFindings(done, [{ ...gap, evidence: "60, goal 100" }])).toHaveLength(1);
    const fixed = ok(closeLook(r.reports, id, "fixed", "Sold more", [], act));
    expect(ok(makeReport(fixed, { ...base, today: "2026-12-25" }, input(), all, act)).reports.at(-1)!.looks.some((l) => l.key === gap.key)).toBe(true);
  });
  it("records who has seen it once", () => {
    const r = give(SAMPLE_REPORTS);
    if (typeof r === "string") throw new Error(r);
    const seen = ok(markSeen(r.reports, "l1", act));
    expect(markSeen(seen, "l1", act)).toMatch(/already/);
  });
  it("says nothing about figures the role cannot see", () => {
    const none = valuesOf(SAMPLE_REPORTS, base, q(), () => false);
    expect(findings(base, E, none).every((f) => f.key.includes("|source|"))).toBe(true);
  });
  it("asks for a silent source only after the event", () => {
    const at = (date: string) => { const d = { ...base, src: { ...base.src, episodes: base.src.episodes.map((e) => (e.id === E ? { ...e, date } : e)) } }; return findings(d, E, []).some((f) => f.title === "Entrance scans"); };
    expect([at("2027-06-12"), at("2026-12-24")]).toEqual([false, true]);
  });
});

describe("saved reports", () => {
  let s: Reports;
  beforeAll(() => { s = ok(makeReport(SAMPLE_REPORTS, base, input(), all, act)); });

  it("keeps old figures and explains the change with records", () => {
    const [a, b] = s.reports;
    expect([a.n, b.n]).toEqual([1, 2]);
    const sold = (r: typeof a) => r.values.find((v) => v.id === "valid")!.value;
    expect([sold(a), sold(b)]).toEqual([67, 65]);
    const c = changesBetween(a.values, b.values).find((x) => x.id === "valid")!;
    expect(c).toMatchObject({ from: "67", to: "65" });
    expect(c.lines).toEqual(["New: Refund T-1003-R, 22 Dec, -2"]);
  });
  it("replaces a report once, with a reason", () => {
    expect(makeReport(s, base, input({ replaces: "r2" }), all, act)).toBe("Say what is corrected.");
    const next = ok(makeReport(s, base, input({ replaces: "r2", note: "Late refund" }), all, act));
    expect(next.reports[1]).toEqual(s.reports[1]);
    expect(makeReport(next, base, input({ replaces: "r2", note: "Again" }), all, act)).toMatch(/already replaced/);
    expect(makeReport(s, base, input({ scope: DEMO, replaces: "r2", note: "x" }), all, act)).toMatch(/of this event/);
  });
  it("checks the input", () => {
    expect(makeReport(s, base, input({ reports: [] }), all, act)).toBe("Choose at least one part.");
    expect(makeReport(s, base, input({ from: "2026-12-20", to: "2026-12-01" }), all, act)).toMatch(/first day/);
  });
  it("shows a saved report with the rights of today", () => {
    const seen = readable(s.reports[1], (fn) => fn === "Ticket sales");
    expect(seen.find((v) => v.id === "costs")).toMatchObject({ state: "hidden", value: null, records: [] });
    expect(seen.find((v) => v.id === "sold")!.value).toBe(67);
    const csv = reportCsv(s.reports[1], seen, "Lis Be Freaks");
    expect(csv).toContain("Hidden for your role");
    expect(csv).not.toContain("10683");
  });
  it("says when a figure is worked out differently", () => {
    const [a] = s.reports;
    const c = changesBetween(a.values.map((v) => ({ ...v, version: 0 })), a.values);
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((x) => x.note.includes("worked out differently"))).toBe(true);
  });
});

describe("regular reports and scans", () => {
  it("reminds on the day and moves on when the report is made", () => {
    expect(reportSteps(SAMPLE_REPORTS, "2026-12-27")).toEqual([]);
    expect(reportSteps(SAMPLE_REPORTS, "2026-12-28")).toHaveLength(1);
    const d = { ...base, today: "2027-01-06" };
    const next = ok(makeReport(SAMPLE_REPORTS, d, input({ planId: "p1" }), all, act));
    expect(next.plans[0].next).toBe("2027-01-11");
    expect(reportSteps(stopPlan(SAMPLE_REPORTS, "p1"), "2026-12-28")).toEqual([]);
    expect(savePlan(SAMPLE_REPORTS, { scope: E, reports: ["tickets"], every: 7, next: "2026-12-01", ownerId: "a", forIds: ["b"] }, base.today)).toMatch(/first day/);
  });
  it("adds a scan once and refuses a list with a wrong row", () => {
    const list = (rows: string) => `scan,order,ticket,person,time\n${rows}`;
    const one = ok(importScans(EMPTY_REPORTS, SAMPLE_FINANCE, E, list("1,T-1001,K1,,2026-12-24 20:00"), base.today));
    expect(importScans(one, SAMPLE_FINANCE, E, list("1,T-1001,K1,,2026-12-24 20:00"), base.today)).toMatch(/already here/);
    expect(importScans(one, SAMPLE_FINANCE, E, list("2,T-9,K2,,2026-12-24 20:00"), base.today)).toMatch(/Row 2: order T-9/);
    expect(importScans(one, SAMPLE_FINANCE, E, list("2,T-1002,K1,,2026-12-24 20:00"), base.today)).toMatch(/belongs to order T-1001/);
    expect(importScans(one, SAMPLE_FINANCE, E, list("2,T-1001,K2,,2026-12-30 20:00"), base.today)).toMatch(/not come yet/);
    expect(importScans(one, SAMPLE_FINANCE, E, "scan,order\n1,2", base.today)).toMatch(/Missing columns/);
  });
});
