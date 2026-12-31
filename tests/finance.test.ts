import { describe, expect, it } from "vitest";
import type { Act } from "@/data/cases";
import { SAMPLE_COMMERCIAL as K } from "@/data/commercial-sample";
import { addPaymentLink, assignBalance, breakEven, closeDispute, openDispute, SETTLEMENT_CHECKS, acceptBudget, addPayout, approveExpense, approveSettlement, calculate, cancelExpense, cashOf, closeEpisode, correctPayment, emptyExpense, EMPTY_FINANCE, financeSteps, importSales, linkTo, openPoints, partsFromTerms, providers, readSales, recordPayment, reopenEpisode, reportChanges, reportOf, SALE_COLUMNS, saveExpense, saveSettlement, setRate, settlementMoved, type ExpenseInput, type Finance } from "@/data/finance";
import { SAMPLE_FINANCE as S, SAMPLE_SOURCES as SRC } from "@/data/finance-sample";
import { ledgerState, mayMove, obligations, openParts, type Sources } from "@/data/obligations";
import { EXAMPLE_PLAN } from "@/data/plan";
import { addCredit } from "@/data/purchases";
import { newEpisode } from "@/data/setup";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const T = "2026-12-24";
const E = "s2-e03";
const act: Act = { by: "finance-lead", at: "2026-12-24T12:00:00.000Z" };
/** One empty episode with the example plan and a date. */
const X = "x1";
const bare = (date: string | null, plan = { ...EXAMPLE_PLAN, id: X, name: "Test" }): Sources => ({ ...SRC, episodes: [{ ...newEpisode(X), status: "active", name: "Test", code: "S9/E01", date, capacity: 1000, plan }] });
const src = bare("2027-03-13");
const get = (s: Finance, key: string, from = src, scope = X) => obligations(s, from, scope, T).find((o) => o.key === key)!;
const spend = (s: Finance, change: Partial<ExpenseInput>, approve = true) => {
  const input = { ...emptyExpense(X), party: "Supplier", title: "Work", amount: 10000, ...change };
  const next = ok(saveExpense(s, null, { ...input, parts: change.parts ?? [{ label: "Full amount", amount: input.amount, day: null, date: null }] }, act));
  return approve ? ok(approveExpense(next, next.expenses.at(-1)!.id, input.amount, act)) : next;
};
const pay = (amount: number, ref: string, more = {}) => ({ amount, date: T, ref, failed: "", ...more });
const rows = (...r: string[]) => [SALE_COLUMNS.join(","), ...r].join("\n");
const sale = (ref: string, gross: number, tax = 0, fee = 0) => `sale,${ref},,tickets,2026-12-20,1,${gross},0,${tax},${fee},EUR`;
const refund = (ref: string, of: string, gross: number) => `refund,${ref},${of},tickets,2026-12-21,1,${gross},0,0,0,EUR`;

describe("obligations", () => {
  it("reads each amount from its own record", () => {
    const list = obligations(S, SRC, E, T);
    expect(list.map((o) => [o.key, o.amount, o.payable, o.paid])).toContainEqual(["order:o1", 627.3, expect.any(Number), 0]);
    expect(get(S, "sponsor:o1:m1", SRC, E)).toMatchObject({ dir: "in", amount: 2000, paid: 2000, open: 0 });
    expect(get(S, "sponsor:o1:m2", SRC, E)).toMatchObject({ payable: 0, open: 2000 });
    expect(list.every((o) => o.scope === E)).toBe(true);
    expect(new Set(list.map((o) => o.key)).size).toBe(list.length);
  });
  it("pays only for accepted goods, and a credit note lowers the debt once", () => {
    const order = get(S, "order:o1", SRC, E);
    expect(order.held).toBeGreaterThan(0);
    expect(mayMove(order)).toBe(order.payable);
    expect(recordPayment(S, order, pay(order.amount, "B-1"), T, act)).toMatch(/^Only .* may be paid now/);
    const credited = { ...SRC, purchasing: ok(addCredit(SRC.purchasing, "o1", "i1", "CN-1", order.held, act)) };
    const after = get(S, "order:o1", credited, E);
    expect([after.held, after.amount]).toEqual([0, order.payable]);
    const paid = ok(recordPayment(S, after, pay(after.amount, "B-1"), T, act));
    expect(ledgerState(get(paid, "order:o1", credited, E))).toBe("paid");
    expect(recordPayment(paid, get(paid, "order:o1", credited, E), pay(1, "B-1"), T, act)).toMatch(/already recorded/);
  });
  it("keeps paid money in sight when the agreement ends", () => {
    const gone = { ...SRC, commercial: { ...K, opportunities: [] } };
    const o = get(S, "sponsor:o1:m1", gone, E);
    expect(o).toMatchObject({ amount: 0, paid: 2000, open: -2000, party: "Sunny Drinks" });
    expect(ledgerState(o)).toBe("recover");
  });
});

describe("costs and payments", () => {
  it("splits written terms, and moves only the open part with the event", () => {
    const parts = partsFromTerms("50% 60 days before, 50% 7 days after", 10000)!;
    expect(parts.map((p) => p.amount)).toEqual([5000, 5000]);
    const s = ok(recordPayment(spend(EMPTY_FINANCE, { parts }), get(spend(EMPTY_FINANCE, { parts }), "expense:e1"), pay(5000, "B-1"), T, act));
    const later = bare("2027-04-13");
    expect(openParts(get(s, "expense:e1"))).toMatchObject([{ amount: 5000, due: "2027-03-20" }]);
    expect(openParts(get(s, "expense:e1", later))).toMatchObject([{ amount: 5000, due: "2027-04-20" }]);
    const cash = cashOf(s, later, X, T, false);
    expect(cash.days.map((d) => [d.date, d.change])).toEqual([[T, -5000], ["2027-04-20", -5000]]);
    expect(cash.end).toBe(-10000);
  });
  it("needs an approval, and asks again after a new amount", () => {
    let s = spend(EMPTY_FINANCE, {}, false);
    expect(recordPayment(s, get(s, "expense:e1"), pay(1, "B"), T, act)).toBe("Waits for approval.");
    expect(approveExpense(s, "e1", 9000, act)).toMatch(/changed in the meantime/);
    s = ok(approveExpense(s, "e1", 10000, act));
    s = ok(saveExpense(s, "e1", { ...s.expenses[0], amount: 12000, parts: [{ label: "All", amount: 12000, day: null, date: null }] }, act));
    expect(s.expenses[0].approved).toBeNull();
    expect(s.log.at(-1)!.text).toMatch(/€10,000 to €12,000. It needs approval again/);
  });
  it("does not take one invoice twice", () => {
    const s = spend(EMPTY_FINANCE, { ref: "INV-9", invoiced: true });
    expect(saveExpense(s, null, { ...s.expenses[0], party: " supplier", ref: "inv-9" }, act)).toMatch(/already in the ledger/);
  });
  it("leaves a failed transfer payable, and corrects with a second entry", () => {
    let s = spend(EMPTY_FINANCE, {});
    s = ok(recordPayment(s, get(s, "expense:e1"), pay(10000, "B-1", { failed: "Wrong account" }), T, act));
    expect(get(s, "expense:e1")).toMatchObject({ paid: 0, open: 10000 });
    s = ok(recordPayment(s, get(s, "expense:e1"), pay(10000, "B-2"), T, act));
    const first = s.payments[1];
    s = ok(correctPayment(s, first.id, 2500, T, "Sent back", T, act));
    expect(s.payments[1]).toBe(first);
    expect(get(s, "expense:e1")).toMatchObject({ paid: 7500, open: 2500 });
    expect(correctPayment(s, first.id, 8000, T, "x", T, act)).toBe("Up to €7,500 of this payment can be taken back.");
    s = ok(cancelExpense(s, "e1", "Not needed", act));
    expect(get(s, "expense:e1").open).toBe(-7500);
    expect(recordPayment(s, get(s, "expense:e1"), pay(1, "B-3", { date: "2027-01-01" }), T, act)).toMatch(/has not come yet/);
  });
});

describe("budget and cash", () => {
  it("matches the hand-calculated example of the guide", () => {
    const cash = cashOf(EMPTY_FINANCE, src, X, T, true);
    expect(cash.days.map((d) => d.balance)).toEqual([-7000, -8500, -10100, 3900, -10500, -7000, 7600]);
    expect([cash.need, cash.needDate, cash.end]).toEqual([10500, "2027-03-13", 7600]);
    const late = { ...EXAMPLE_PLAN, id: X, advances: EXAMPLE_PLAN.advances.map((a) => (a.stream === "tickets" ? { ...a, day: 2 } : a)) };
    const moved = cashOf(EMPTY_FINANCE, bare("2027-03-13", late), X, T, true);
    expect([moved.need, moved.end]).toEqual([24500, 7600]);
  });
  it("does not count an agreed cost and its planned line twice", () => {
    let s = spend(EMPTY_FINANCE, { party: "Club", amount: 9000 });
    s = ok(linkTo(s, get(s, "expense:e1"), { lines: [{ lineId: "venue", amount: 9000 }], due: "2027-03-13" }, src.episodes[0].plan, act));
    expect(cashOf(s, src, X, T, true).end).toBe(7600);
    const line = reportOf(s, src, X, T).lines.find((l) => l.id === "venue")!;
    expect(line).toMatchObject({ now: 9000, committed: 9000, open: 9000 });
    expect(linkTo(s, get(s, "expense:e1"), { lines: [{ lineId: "venue", amount: 5000 }, { lineId: "staff", amount: 5000 }], due: null }, src.episodes[0].plan, act)).toMatch(/more than €9,000/);
  });
  it("keeps the first budget and adds forecasts", () => {
    let s = ok(acceptBudget(EMPTY_FINANCE, X, src.episodes[0].plan, null, 0, "", act));
    const first = s.budgets[0];
    const plan = { ...EXAMPLE_PLAN, id: X, costs: EXAMPLE_PLAN.costs.slice(1) };
    expect(acceptBudget(s, X, plan, null, 0, "x", act)).toMatch(/another version|Another version/);
    expect(acceptBudget(s, X, src.episodes[0].plan, null, 1, "x", act)).toMatch(/Nothing changed/);
    s = ok(acceptBudget(s, X, plan, null, 1, "The venue is free", act));
    expect(s.budgets[0]).toBe(first);
    expect(reportOf(s, bare(null, { ...plan, name: "Test" }), X, T).lines.find((l) => l.id === "venue")).toMatchObject({ first: 9000, now: 0 });
  });
  it("keeps the original currency and names a missing rate", () => {
    let s = spend(EMPTY_FINANCE, { currency: "GBP", amount: 100 });
    expect(reportOf(s, src, X, T)).toMatchObject({ noRate: ["GBP"], result: 0 });
    s = ok(setRate(s, X, "GBP", 1.2, act));
    expect(reportOf(s, src, X, T)).toMatchObject({ noRate: [], result: -120, groups: [{ currency: "GBP", committed: 100 }] });
  });
});

describe("sales", () => {
  it("adds a list once, and refuses all of it when one row is wrong", () => {
    const s = ok(importSales(EMPTY_FINANCE, X, "Shop", rows(sale("A", 100, 10, 5), sale("B", 50)), act));
    expect(importSales(s, X, "shop", rows(sale("A", 100, 10, 5)), act)).toMatch(/Nothing was added twice/);
    expect(readSales(s, X, "Shop", rows(sale("A", 99), "sale,C,,tickets,13.3.2027,1,5,0,0,0,EUR", refund("R", "Z", 1))).errors).toEqual(["Row 2: A is already here with other figures. Record the change as a refund with its own ref.", "Row 3: write the date as 2027-03-13.", "Row 4: the sale Z is not here."]);
    expect(importSales(s, X, "Shop", rows(sale("D", 5), refund("R", "A", 101)), act)).toMatch(/^Nothing was added. Row 3: the refunds are more than A/);
    expect(readSales(s, X, "Shop", '"kind";"ref"').errors[0]).toMatch(/Missing columns: of/);
  });
  it("never counts a payout as income, and leaves the rest open", () => {
    let s = ok(importSales(EMPTY_FINANCE, X, "Shop", rows(sale("A", 100, 10, 5)), act));
    const before = reportOf(s, src, X, T).result;
    s = ok(addPayout(s, X, { provider: "Shop", ref: "P1", date: T, amount: 60, currency: "EUR" }, T, act));
    expect(reportOf(s, src, X, T).result).toBe(before);
    expect(before).toBe(85);
    expect(providers(s, X)).toMatchObject([{ earned: 90, owed: 95, received: 60, balance: 35 }]);
    expect(addPayout(s, X, { provider: "shop", ref: "p1", date: T, amount: 60, currency: "EUR" }, T, act)).toMatch(/already recorded/);
    expect(cashOf(s, src, X, T, false)).toMatchObject({ end: 60, undated: [{ amount: 35 }] });
  });
});

describe("settlements", () => {
  const terms = { caseId: "c1", party: "P", currency: "EUR", streams: ["tickets" as const], feesOff: false, deductions: [], share: 5 };
  it("follows the agreement and exposes money to recover after a refund", () => {
    let s = ok(importSales(EMPTY_FINANCE, X, "Shop", rows(sale("A", 120)), act));
    expect(saveSettlement(s, K, X, null, { ...terms, share: 10 }, act)).toMatch(/agreement says 5%/);
    s = ok(saveSettlement(s, K, X, null, terms, act));
    s = ok(approveSettlement(s, K, "t1", 6, act));
    s = ok(recordPayment(s, get(s, "settlement:t1"), pay(6, "B-1"), T, act));
    s = ok(importSales(s, X, "Shop", rows(refund("R", "A", 20)), act));
    expect(recordPayment(S, get(S, "settlement:t1", SRC, E), pay(95.48, "B-9"), T, act)).toMatch(/the share is now €92.48. Approve it first/);
    expect(settlementMoved(s, K, s.settlements[0])).toBe("The share is now €5, and €6 was approved.");
    expect(approveSettlement(s, K, "t1", 6, act)).toMatch(/changed in the meantime/);
    s = ok(approveSettlement(s, K, "t1", 5, act));
    expect(s.settlements[0].versions.map((v) => v.due)).toEqual([6, 5]);
    expect(get(s, "settlement:t1").open).toBe(-1);
    expect(approveSettlement(s, K, "t1", 5, act)).toMatch(/Nothing changed/);
  });
  it("takes fees and agreed deductions off before the share", () => {
    const s = ok(importSales(EMPTY_FINANCE, X, "Shop", rows(sale("A", 123, 23, 10)), act));
    expect(calculate(s, { scope: X, currency: "EUR", streams: ["tickets"], feesOff: true, deductions: [{ label: "Posters", amount: 40 }], share: 5 })).toMatchObject({ revenue: 100, fees: 10, off: 40, base: 50, due: 2.5 });
  });
});

describe("closing", () => {
  const past = bare("2026-12-20");
  it("asks for a reason and an owner for everything open, and freezes the report", () => {
    let s = spend(EMPTY_FINANCE, { amount: 100 });
    expect(closeEpisode(s, src, X, [], T, act)).toMatch(/The event is on 13 Mar/);
    expect(closeEpisode(s, past, X, [], T, act)).toBe("Settle this, or give a reason and an owner: Supplier: €100 still to pay, and 1 more.");
    const reasons = openPoints(s, past, X, T).map((p) => ({ ...p, reason: "Invoice comes in January", ownerId: "commercial-lead" }));
    s = ok(closeEpisode(s, past, X, reasons, T, act));
    const closed = s.closings[0];
    expect(financeSteps(s, past, T, "commercial-lead")).toHaveLength(2);
    expect(importSales(s, X, "Shop", rows(sale("A", 10)), act)).toMatch(/is closed/);
    expect(reopenEpisode(s, X, "", act)).toMatch(/Say why/);
    s = ok(reopenEpisode(s, X, "Late sale", act));
    s = ok(importSales(s, X, "Shop", rows(sale("A", 10)), act));
    expect(s.closings[0].report).toBe(closed.report);
    expect(reportChanges(closed.report, reportOf(s, past, X, T))).toEqual(["Income: €0 to €10", "Result: -€100 to -€90"]);
  });
  it("lists what waits for Finance", () => {
    expect(financeSteps(S, SRC, T, "finance-lead").filter((x) => x.scope === E).map((x) => [x.text, x.title])).toEqual([["Approve a cost", "Harbour Insurance, Event liability"], ["Pay", "Northline Travel, due 28 Dec"], ["Check a settlement again", "Harbour Arts Collective"]]);
  });
});

describe("owners, proof and disputes", () => {
  const plan = src.episodes[0].plan;
  const terms = { caseId: "c1", party: "P", currency: "EUR", streams: ["tickets" as const], feesOff: false, deductions: [], share: 5 };
  const settled = (() => { const s = ok(importSales(EMPTY_FINANCE, X, "Shop", rows(sale("A", 120)), act)); return ok(approveSettlement(ok(saveSettlement(s, K, X, null, terms, act)), K, "t1", 6, act)); })();
  const dispute = { text: "Bar sales are missing", amount: 2, link: "", ownerId: "commercial-lead" };
  it("gives every entry an owner", () => {
    expect(obligations(S, SRC, E, T).every((o) => !!o.ownerId)).toBe(true);
    expect(get(S, "order:o1", SRC, E).ownerId).toBe(SRC.purchasing.purchases.find((p) => p.id === "r2")!.ownerId);
    expect(get(spend(EMPTY_FINANCE, { ownerId: "creative-lead" }), "expense:e1").ownerId).toBe("creative-lead");
  });
  it("uses the budget lines of the buyer until Finance places the order", () => {
    const line = "c1", purchases = SRC.purchasing.purchases.map((p) => (p.id === "r2" ? { ...p, codes: { l1: line } } : p));
    const episodes = SRC.episodes.map((e) => (e.id === E ? { ...e, plan: { ...plan, costs: [{ ...plan.costs[0], id: line }] } } : e));
    const from = { ...SRC, episodes, purchasing: { ...SRC.purchasing, purchases } }, none = { ...S, links: S.links.filter((l) => l.key !== "order:o1") };
    const o = get(none, "order:o1", from, E);
    expect(o.lines).toEqual([{ lineId: line, amount: o.amount }]);
    expect(get(none, "order:o1", { ...from, episodes: SRC.episodes.map((e) => (e.id === E ? { ...e, plan: { ...plan, costs: [] } } : e)) }, E).lines).toEqual([]);
  });
  it("keeps the confirmation of a payment, once", () => {
    const o = get(settled, "settlement:t1");
    expect(recordPayment(settled, o, pay(6, "B-1", { link: "bank" }), T, act)).toMatch(/https/);
    let s = ok(recordPayment(settled, o, pay(6, "B-1"), T, act));
    expect(addPaymentLink(s, s.payments[0].id, "x", act)).toMatch(/https/);
    s = ok(addPaymentLink(s, s.payments[0].id, "https://example.com/bank", act));
    expect(addPaymentLink(s, s.payments[0].id, "https://example.com/other", act)).toMatch(/already has/);
  });
  it("holds only the disputed part, and shows it until it is closed", () => {
    expect(openDispute(settled, "t1", { ...dispute, amount: 7 }, act)).toMatch(/up to €6/);
    const s = ok(openDispute(settled, "t1", dispute, act));
    expect(get(s, "settlement:t1")).toMatchObject({ amount: 6, payable: 4, held: 2 });
    expect(openPoints(s, src, X, T).some((p) => /€2 in dispute/.test(p.text))).toBe(true);
    expect(financeSteps(s, src, T, "commercial-lead").map((x) => x.text)).toEqual(["Settle a dispute"]);
    const done = ok(closeDispute(s, "t1", "d1", "The bar is not part of it", act));
    expect(get(done, "settlement:t1")).toMatchObject({ payable: 6, held: 0 });
    expect(closeDispute(done, "t1", "d1", "Again", act)).toMatch(/already closed/);
    // Editing the terms keeps the dispute.
    expect(ok(saveSettlement(s, K, X, "t1", terms, act)).settlements[0].disputes).toHaveLength(1);
  });
  it("approves a share only after every check, and a second version needs a reason", () => {
    const more = ok(importSales(settled, X, "Shop", rows(refund("R", "A", 20)), act)), checks = SETTLEMENT_CHECKS;
    expect(approveSettlement(more, K, "t1", 5, act, { checks: checks.slice(1), note: "" })).toBe(`Not checked yet: ${checks[0]}.`);
    expect(approveSettlement(more, K, "t1", 5, act, { checks, note: "" })).toMatch(/why this version is different/);
    expect(ok(approveSettlement(more, K, "t1", 5, act, { checks, note: "A refund" })).settlements[0].versions[1]).toMatchObject({ checks, note: "A refund", due: 5 });
  });
  it("gives a payout difference to somebody until it is gone", () => {
    let s = ok(importSales(EMPTY_FINANCE, X, "Shop", rows(sale("A", 100, 10, 5)), act));
    s = ok(assignBalance(s, X, "shop", "EUR", "commercial-lead", "Asked them", act));
    expect(financeSteps(s, src, T, "commercial-lead").map((x) => x.text)).toEqual(["Explain a payout difference"]);
    s = ok(addPayout(s, X, { provider: "Shop", ref: "P1", date: T, amount: 95, currency: "EUR" }, T, act));
    expect(financeSteps(s, src, T, "commercial-lead")).toEqual([]);
    expect(assignBalance(s, X, "Shop", "EUR", "commercial-lead", "", act)).toMatch(/match here/);
  });
  it("counts the tickets that are still needed", () => {
    const s = ok(importSales(EMPTY_FINANCE, X, "Shop", rows(sale("A", 100), sale("B", 100), refund("R", "A", 100)), act));
    const even = breakEven(s, X, { ...plan, name: "Test" }, reportOf(s, src, X, T));
    expect(even.sold).toBe(1);
    const dear = spend(s, { amount: 50000 });
    expect(breakEven(dear, X, { ...plan, name: "Test" }, reportOf(dear, src, X, T)).now!).toBeGreaterThan(even.planned!);
  });
});
