/** Sample figures with invented names, built with the same rules as real ones. */
import { SAMPLE_ARTISTS } from "./artists";
import { SAMPLE_CASES, type Act } from "./cases";
import { SAMPLE_COMMERCIAL } from "./commercial-sample";
import { acceptBudget, addPayout, approveExpense, approveSettlement, calculate, emptyExpense, EMPTY_FINANCE, importSales, linkTo, partsFromTerms, recordPayment, SALE_COLUMNS, TYPE_COLUMN, saveExpense, saveSettlement, setRate, type ExpenseInput, type Finance, type R } from "./finance";
import { SAMPLE_HIRING } from "./hiring";
import { SAMPLE_MARKETING } from "./marketing-sample";
import { obligations, type Sources } from "./obligations";
import { SAMPLE_PRODUCTION } from "./production-sample";
import { SAMPLE_PURCHASING } from "./purchases";
import { planOf, SAMPLE_EPISODES } from "./setup";

export const SAMPLE_SOURCES: Sources = { purchasing: SAMPLE_PURCHASING, artists: SAMPLE_ARTISTS, hiring: SAMPLE_HIRING, production: SAMPLE_PRODUCTION, commercial: SAMPLE_COMMERCIAL, cases: SAMPLE_CASES, episodes: SAMPLE_EPISODES, marketing: SAMPLE_MARKETING };
function sample(): Finance {
  let s = EMPTY_FINANCE;
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const day = (d: number, by = "finance-lead"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const today = "2026-12-22";
  const demo = "s2-demo";
  const scope = "s2-e03";
  const find = (place: string, key: string) => obligations(s, SAMPLE_SOURCES, place, today).find((o) => o.key === key)!;
  const add = (place: string, change: Partial<ExpenseInput> & { amount: number }, by = "production-lead", approve = true) => {
    const parts = change.parts ?? partsFromTerms(change.terms ?? "", change.amount) ?? [{ label: "Full amount", amount: change.amount, day: null, date: null }];
    ok(saveExpense(s, null, { ...emptyExpense(place), ...change, parts }, day(10, by)));
    const e = s.expenses.at(-1)!;
    if (approve) ok(approveExpense(s, e.id, e.amount, day(11)));
    return `expense:${e.id}`;
  };

  const plan = planOf(SAMPLE_EPISODES.find((e) => e.id === demo)!);
  ok(acceptBudget(s, demo, plan, null, 0, "", day(9)));
  const venue = add(demo, { party: "Sample club", category: "Venue", title: "Venue hire", amount: 9600, terms: "40% 60 days before, 60% on the event day" });
  ok(linkTo(s, find(demo, venue), { lines: [{ lineId: "venue", amount: 9600 }], due: null }, plan, day(12)));
  ok(recordPayment(s, find(demo, venue), { amount: 3840, date: "2026-12-14", ref: "BANK-0071", failed: "" }, today, day(14)));

  ok(setRate(s, scope, "GBP", 1.15, day(12)));
  add(scope, { party: "Northline Travel", category: "Travel", title: "Flights for Nova Prado", amount: 640, currency: "GBP", ref: "NT-880", invoiced: true, parts: [{ label: "Full amount", amount: 640, day: null, date: "2026-12-28" }] });
  add(scope, { party: "Harbour Insurance", category: "Insurance", title: "Event liability", amount: 1250, terms: "100% 30 days before" }, "production-lead", false);
  const order = find(scope, "order:o1");
  ok(linkTo(s, order, { lines: [], due: "2027-01-20" }, plan, day(21)));
  ok(recordPayment(s, find(scope, "sponsor:o1:m1"), { amount: 2000, date: "2026-12-21", ref: "SD-55120", failed: "" }, today, day(21)));
  const list = (rows: string[]) => [[...SALE_COLUMNS, TYPE_COLUMN].join(","), ...rows].join("\n");
  ok(importSales(s, scope, "Sample Tickets", list(["sale,T-1001,,tickets,2026-12-18,40,1476,0,276,60,EUR,EARLY", "sale,T-1002,,tickets,2026-12-19,25,922.5,0,172.5,37.5,EUR,EARLY", "sale,T-1003,,tickets,2026-12-20,2,73.8,0,13.8,3,EUR,EARLY"]), day(20)));
  ok(addPayout(s, scope, { provider: "Sample Tickets", ref: "ST-PO-1", date: "2026-12-21", amount: 1416, currency: "EUR" }, today, day(21)));
  ok(saveSettlement(s, SAMPLE_COMMERCIAL, scope, null, { caseId: "c1", party: "Harbour Arts Collective", currency: "EUR", streams: ["tickets"], feesOff: true, deductions: [], share: 5 }, day(21)));
  const x = s.settlements[0];
  ok(approveSettlement(s, SAMPLE_COMMERCIAL, x.id, calculate(s, x).due, day(21)));
  ok(importSales(s, scope, "Sample Tickets", list(["refund,T-1003-R,T-1003,tickets,2026-12-22,2,73.8,0,13.8,0,EUR,EARLY"]), day(22)));
  return s;
}
export const SAMPLE_FINANCE: Finance = sample();
