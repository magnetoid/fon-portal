import { describe, expect, it } from "vitest";
import { PARTY, type Act } from "@/data/cases";
import { addCredit, addInvoice, addVendorDocument, amendOrder, amounts, answerOrder, award, cancelOrder, changesIn, cheapest, closePurchase, commitment, compare, current, decidePurchase, invite, inviteOf, lineState, matchOf, orderById, orderStatus, papersOf, proposeFix, purchaseById, purchaseStatus, purchaseSteps, receive, reportMissing, resolveProblem, SAMPLE_PURCHASING as S, savePurchase, saveVendor, sendQuote, setRate, submitPurchase, vendorById, vendorView, type Purchasing } from "@/data/purchases";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const TODAY = "2026-12-23";
const staff: Act = { by: "production-lead", at: "2026-12-23T10:00:00.000Z" };
const them: Act = { by: PARTY, at: "2026-12-23T11:00:00.000Z" };
const pick = (vendorId: string, quoteN: number, quantities: Record<string, number>, freight = 0) => ({ vendorId, quoteN, quantities, freight, reason: "Best value" });
const all = { l1: 8, l2: 1 };
const input = (s: Purchasing, id: string) => { const { scope, title, kind, department, ownerId, approverId, site, needBy, budget, link, lines } = purchaseById(s, id); return { scope, title, kind, department, ownerId, approverId, site, needBy, budget, link, lines }; };
const quote = (more: object = {}) => ({ currency: "EUR", freight: "included" as const, taxIncluded: false, taxRate: 23, leadDays: 5, validUntil: "2027-01-31", terms: "", note: "", link: "", lines: [{ lineId: "l1", quantity: 8, price: 160 }, { lineId: "l2", quantity: 1, price: 900 }], ...more });

/** Ten ordered from one supplier at 48 with freight 30 and 23% tax. */
const fresh = () => {
  const s: Purchasing = { ...S, orders: [] };
  return ok(award(s, "r2", pick("v3", 1, { l1: 10 }, 30), "2026-12-13", staff));
};
const get = (s: Purchasing, note: string, accepted: number, rejected = 0) => receive(s, "o1", { note, carrier: "", link: "", remark: rejected ? "Wrong colour" : "", lines: [{ lineId: "l1", accepted, damaged: 0, rejected }] }, staff);
const bill = (s: Purchasing, number: string, quantity: number, price = 48, freight = 30) => addInvoice(s, "o1", { number, link: "", freight, lines: [{ lineId: "l1", quantity, price }] }, staff);
const o1 = (s: Purchasing) => orderById(s, "o1");

describe("requests", () => {
  it("need a new approval when the specification or the budget changes", () => {
    const more = ok(savePurchase(S, "r1", { ...input(S, "r1"), lines: input(S, "r1").lines.map((l) => ({ ...l, quantity: l.quantity + 1 })) }, staff));
    expect(purchaseById(more, "r1")).toMatchObject({ state: "draft", spec: 2 });
    expect(award(more, "r1", pick("v1", 1, all), TODAY, staff)).toMatch(/approved first/);
    expect(purchaseById(ok(savePurchase(S, "r1", { ...input(S, "r1"), budget: 9000 }, staff)), "r1").state).toBe("draft");
    expect(purchaseById(ok(savePurchase(S, "r1", { ...input(S, "r1"), title: "Monitors" }, staff)), "r1").state).toBe("approved");
  });
  it("are approved only as they were read", () => {
    const s = ok(savePurchase(S, "r3", { ...input(S, "r3"), budget: 3000 }, staff));
    expect(decidePurchase(s, "r3", 1, 1400, true, "", staff)).toMatch(/changed in the meantime/);
    expect(decidePurchase(s, "r3", 1, 3000, false, " ", staff)).toMatch(/what should change/);
    expect(purchaseById(ok(decidePurchase(s, "r3", 1, 3000, true, "", staff)), "r3").state).toBe("approved");
  });
  it("are locked once something is ordered", () => {
    expect(savePurchase(S, "r2", { ...input(S, "r2"), site: "Gate B" }, staff)).toMatch(/order was already placed/);
    expect(closePurchase(S, "r2", "Done", staff)).toMatch(/still open/);
  });
});

describe("quotes", () => {
  it("are compared with freight and tax taken apart", () => {
    const rows = compare(S, purchaseById(S, "r1"), TODAY);
    expect(rows.map((r) => [r.vendorId, r.goods, r.freight, r.eur])).toEqual([["v1", 2180, 0, 2180], ["v2", 2020, 240, 2260]]);
    expect(cheapest(rows, purchaseById(S, "r1"))).toBe("v1");
    expect(amounts({ lines: [{ quantity: 1, price: 123 }], freight: "included", taxIncluded: true, taxRate: 23 })).toMatchObject({ net: 100, tax: 23, total: 123 });
  });
  it("in another currency need a rate", () => {
    const s = ok(sendQuote(S, "r1", "v1", 1, quote({ currency: "GBP" }), them));
    const p = purchaseById(s, "r1");
    expect(compare(s, p, TODAY).find((r) => r.vendorId === "v1")).toMatchObject({ eur: null, warnings: ["Enter a rate for GBP"] });
    expect(award(s, "r1", pick("v1", 2, all), TODAY, staff)).toMatch(/rate for GBP/);
    const r = ok(setRate(s, "r1", "GBP", 1.2));
    expect(compare(r, purchaseById(r, "r1"), TODAY).find((x) => x.vendorId === "v1")!.eur).toBe(2616);
  });
  it("keep every version and refuse the same one twice", () => {
    expect(inviteOf(purchaseById(S, "r1"), "v2")!.quotes.map((q) => q.lines[0].price)).toEqual([150, 145]);
    expect(sendQuote(S, "r1", "v1", 0, quote(), them)).toMatch(/already sent/);
    expect(award(S, "r1", pick("v2", 1, all), TODAY, staff)).toMatch(/version 2 replaced/);
  });
  it("for an earlier specification or past their day cannot be ordered", () => {
    let s = ok(savePurchase(S, "r1", { ...input(S, "r1"), site: "Garden" }, staff));
    s = ok(submitPurchase(s, "r1", staff));
    s = ok(decidePurchase(s, "r1", 2, 5000, true, "", staff));
    expect(compare(s, purchaseById(s, "r1"), TODAY)[0].warnings).toContain("For an earlier specification");
    expect(award(s, "r1", pick("v1", 1, all), TODAY, staff)).toMatch(/earlier specification/);
    expect(award(S, "r1", pick("v1", 1, all), "2027-02-01", staff)).toMatch(/no longer valid/);
  });
});

describe("orders", () => {
  it("can be split between suppliers, but never above the request", () => {
    let s = ok(award(S, "r1", pick("v1", 1, { l1: 5, l2: 1 }), TODAY, staff));
    expect(award(s, "r1", pick("v2", 2, { l1: 4 }), TODAY, staff)).toMatch(/Only 3 of/);
    expect(purchaseStatus(s, purchaseById(s, "r1"))).toBe("quotes");
    s = ok(award(s, "r1", pick("v2", 2, { l1: 3 }, 240), TODAY, staff));
    expect(purchaseStatus(s, purchaseById(s, "r1"))).toBe("ordered");
    expect(award(s, "r1", pick("v1", 1, { l1: 1 }), TODAY, staff)).toMatch(/already has an order/);
  });
  it("stay inside the approved budget", () => {
    let s = ok(savePurchase(S, "r1", { ...input(S, "r1"), budget: 2000 }, staff));
    s = ok(decidePurchase(ok(submitPurchase(s, "r1", staff)), "r1", 1, 2000, true, "", staff));
    expect(award(s, "r1", pick("v1", 1, all), TODAY, staff)).toMatch(/€2,180 before tax, and €2,000 is approved/);
  });
  it("change as a new version that shows the difference", () => {
    const s = fresh();
    const change = { lines: [{ lineId: "l1", quantity: 9, price: 50 }], freight: 30, delivery: "2027-03-10", site: "Entrance A", reason: "One less" };
    const next = ok(amendOrder(ok(answerOrder(s, "o1", 1, "accepted", "", them)), "o1", 1, change, staff));
    expect(changesIn(o1(next), 2)).toEqual(["Foam board sign: 10 to 9 piece", "Foam board sign: price €48 to €50"]);
    expect(o1(next).versions[0].lines[0].quantity).toBe(10);
    expect(current(o1(next)).answer).toBeNull();
    expect(commitment(o1(next)).ordered - commitment(o1(s)).ordered).toBeCloseTo(-36.9);
    expect(amendOrder(next, "o1", 1, change, staff)).toMatch(/already made/);
    expect(answerOrder(next, "o1", 1, "accepted", "", them)).toMatch(/version 2 replaced/);
    expect(amendOrder(s, "o1", 1, { ...change, lines: [{ lineId: "l1", quantity: 11, price: 48 }] }, staff)).toMatch(/Only 10/);
    expect(amendOrder(ok(get(s, "A", 8)), "o1", 1, { ...change, lines: [{ lineId: "l1", quantity: 7, price: 48 }] }, staff)).toMatch(/8 of .* already accepted/);
  });
  it("can be cancelled only before a delivery", () => {
    const s = ok(cancelOrder(fresh(), "o1", "Not needed", staff));
    expect(commitment(o1(s)).ordered).toBe(0);
    expect(purchaseStatus(s, purchaseById(s, "r2"))).toBe("quotes");
    expect(cancelOrder(S, "o1", "Not needed", staff)).toMatch(/already delivered/);
  });
});

describe("receiving and invoices", () => {
  it("pays for eight of ten until the rest is accepted or credited", () => {
    let s = ok(bill(ok(get(fresh(), "A", 8, 2)), "F1", 10));
    const m = () => matchOf(o1(s), o1(s).invoices[0]);
    expect(m()).toMatchObject({ total: 627.3, payable: 509.22, held: 118.08 });
    expect(bill(s, "f1", 10)).toMatch(/Nothing was added twice/);
    s = ok(resolveProblem(s, "o1", "x1", "credit", "", staff));
    // The delivery is settled, the money is not.
    expect(m().held).toBe(118.08);
    expect(orderStatus(o1(s))).toBe("received");
    s = ok(addCredit(s, "o1", "i1", "C1", 118.08, staff));
    expect(m()).toMatchObject({ payable: 509.22, held: 0, credited: 118.08 });
    expect(addCredit(s, "o1", "i1", "c1", 5, staff)).toMatch(/already recorded/);
    expect(addCredit(s, "o1", "i1", "C2", 600, staff)).toMatch(/left to credit/);
    expect(orderStatus(o1(s))).toBe("complete");
  });
  it("accepts six, then four, and never counts a delivery twice", () => {
    let s = ok(bill(ok(get(fresh(), "A", 6)), "F1", 10));
    expect(matchOf(o1(s), o1(s).invoices[0]).payable).toBe(391.14);
    s = ok(get(s, "B", 4));
    expect(get(s, "b", 4)).toMatch(/already recorded/);
    expect(get(s, "C", 1)).toMatch(/Only 0/);
    expect(lineState(o1(s), "l1")).toMatchObject({ accepted: 10, open: 0 });
    expect(matchOf(o1(s), o1(s).invoices[0])).toMatchObject({ payable: 627.3, held: 0 });
    s = ok(addCredit(s, "o1", "i1", "C1", 27.3, staff));
    expect(commitment(o1(s))).toMatchObject({ payable: 600, held: 0 });
    expect(orderStatus(o1(s))).toBe("complete");
  });
  it("holds a higher price, extra freight and quantities that another invoice used", () => {
    let s = ok(bill(ok(get(fresh(), "A", 8)), "F1", 5, 50));
    expect(matchOf(o1(s), o1(s).invoices[0])).toMatchObject({ held: 12.3, why: ["Foam board sign: the price is €50, and €48 was ordered"] });
    s = ok(bill(s, "F2", 5));
    const second = matchOf(o1(s), o1(s).invoices[1]);
    expect(second.payable).toBe(177.12);
    expect(second.why).toHaveLength(2);
  });
  it("keeps a replaced item open until it arrives", () => {
    let s = ok(resolveProblem(S, "o1", "x1", "replacement", "", staff));
    expect(lineState(o1(s), "l1").open).toBe(2);
    s = ok(receive(s, "o1", { note: "DN-200", carrier: "", link: "", remark: "", lines: [{ lineId: "l1", accepted: 2, damaged: 0, rejected: 0 }] }, staff));
    expect(orderStatus(o1(s))).toBe("complete");
  });
  it("reports missing items once", () => {
    const s = ok(reportMissing(ok(get(fresh(), "A", 7)), "o1", { lineId: "l1", quantity: 3, text: "Three boards did not arrive", due: null }, staff));
    expect(reportMissing(s, "o1", { lineId: "l1", quantity: 1, text: "One more", due: null }, staff)).toMatch(/already reported/);
    const later = ok(get(s, "B", 3));
    expect(resolveProblem(later, "o1", "x1", "credit", "", staff)).toMatch(/nothing to credit/);
    expect(o1(ok(proposeFix(s, "o1", "x1", "later", "Friday", them))).problems[0].proposal!.kind).toBe("later");
  });
});

describe("suppliers", () => {
  it("are one record for every episode", () => {
    expect(saveVendor(S, { ...vendorById(S, "v1"), id: "", name: " riverside sound hire ", email: "" })).toMatch(/already a supplier/);
    expect(invite(S, "r1", ["v1"], "2027-01-01", TODAY, staff)).toMatch(/at least one/);
  });
  it("show papers that end, and count the newest one", () => {
    expect(papersOf(vendorById(S, "v3"), TODAY)).toBe("soon");
    expect(papersOf(vendorById(S, "v3"), "2027-01-11")).toBe("expired");
    const s = ok(addVendorDocument(S, "v3", { title: "liability insurance", link: "https://example.com/new", until: "2028-01-01" }));
    expect(papersOf(vendorById(s, "v3"), "2027-01-11")).toBe("valid");
    expect(vendorById(s, "v3").documents).toHaveLength(2);
  });
  it("see only their own side", () => {
    const seen = JSON.stringify(vendorView(S, purchaseById(S, "r1"), "v1"));
    expect(seen).not.toMatch(/Bright Rig|v2|5000|budget|145/);
    const s = ok(award(S, "r1", pick("v2", 2, all, 240), TODAY, staff));
    const lost = vendorView(s, purchaseById(s, "r1"), "v1");
    expect(lost).toMatchObject({ outcome: "Another offer was chosen. Thank you for your quote.", mayQuote: false, orders: [] });
    expect(JSON.stringify(lost)).not.toMatch(/Best value/);
  });
});

it("tells each person what waits", () => {
  expect(purchaseSteps(S, TODAY, "creative-lead").map((x) => x.text)).toEqual(["Decide on the supplier's proposal", "Check a held invoice", "Approve the purchase"]);
  expect(purchaseSteps(S, TODAY, "production-lead").map((x) => x.text)).toEqual(["Choose a quote"]);
});
