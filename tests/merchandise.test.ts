import { describe, expect, it } from "vitest";
import type { Act } from "@/data/cases";
import { addPayout, EMPTY_FINANCE, importSales, providers, reportOf as financeReport } from "@/data/finance";
import { SAMPLE_SOURCES } from "@/data/finance-sample";
import { closeShift, explainShift, restock, reviewShift, setLevels, shiftResult, uncounted, addHold, approveFix, balance, bookDelivery, cancelTransfer, changeCondition, closeMerchandise, compare, deliveries, emptyProduct, EMPTY_MERCHANDISE, financeSales, importTill, merchSteps, openOf, openPoints, openToReturn, planTransfer, proposeFix, receiveGoods, receiveTransfer, reopenMerchandise, reportOf, returnByHand, reverseMovement, saveCount, saveMatch, savePlace, saveProduct, sellByHand, sendTransfer, setPrice, settleMissing, startCount, stockAt, stockEverywhere, TILL_COLUMNS, waiting, type Merchandise } from "@/data/merchandise";
import { SAMPLE_MERCHANDISE as S } from "@/data/merchandise-sample";
import type { Purchasing } from "@/data/purchases";
import { SAMPLE_PURCHASING } from "@/data/purchases";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const T = "2026-12-24";
const E = "s2-e03";
const at = (time: string, by = "commercial-lead"): Act => ({ by, at: `2026-12-24T${time}:00.000Z` });
const act = at("12:00");
/** One shirt, a warehouse and two stands, 20 shirts at the first stand. */
const base = (() => {
  let s: Merchandise = ok(saveProduct(EMPTY_MERCHANDISE, { ...emptyProduct(), name: "Shirt", status: "active", variants: [{ id: "", sku: "SH", size: "M", colour: "", barcode: "" }, { id: "", sku: "SH-L", size: "L", colour: "", barcode: "" }] }));
  s = ok(setPrice(s, { scope: E, productId: "p1", price: 25, currency: "EUR", taxRate: 0 }, act));
  s = ok(savePlace(s, { id: "", name: "Storage", kind: "warehouse", scope: E, ownerId: "production-lead" }));
  for (const name of ["Stand A", "Stand B"]) s = ok(savePlace(s, { id: "", name, kind: "stand", scope: E, ownerId: "commercial-lead" }));
  return ok(receiveGoods(s, E, "l2", [{ variantId: "v1", quantity: 20 }], "DN-1", at("08:00")));
})();
const rows = (...r: string[]) => [TILL_COLUMNS.join(","), ...r].join("\n");
const till = (kind: string, order: string, of: string, time: string, n: number, more = "good,") => `${kind},${order},1,${of},SH,T1,2026-12-24T${time}:00Z,${n},25,0,0,0,Card,EUR,${more}`;
const matched = ok(saveMatch(base, { provider: "Till", kind: "place", code: "T1", id: "l2", scope: E }, act));

describe("transfers", () => {
  const sent = ok(sendTransfer(ok(planTransfer(base, { from: "l2", to: "l3", ownerId: "production-lead", note: "", lines: [{ variantId: "v1", quantity: 12 }] }, E, T, act)), "t1", act));
  const note = { note: "N-1", lines: [{ variantId: "v1", good: 11, damaged: 0 }] };
  it("passes the walkthrough of the guide: 20, move 12, receive 11", () => {
    expect([balance(sent, "l2", "v1"), balance(sent, "l3", "v1"), stockAt(sent, "l3", "v1", T).coming]).toEqual([8, 0, 12]);
    const s = ok(receiveTransfer(sent, "t1", note, act));
    expect([balance(s, "l2", "v1"), balance(s, "l3", "v1"), openOf(s, s.transfers[0])]).toEqual([8, 11, 1]);
    expect(receiveTransfer(s, "t1", note, act)).toMatch(/already recorded. Nothing was counted twice/);
    expect(merchSteps(s, "production-lead").map((x) => [x.text, x.title])).toEqual([["Find missing goods", "1 of TR-001"]]);
    expect(stockEverywhere(s, "v1")).toBe(20);
    const lost = ok(settleMissing(s, "t1", "v1", "lost", 1, "Fell off the cart", act));
    expect([openOf(lost, lost.transfers[0]), stockEverywhere(lost, "v1")]).toEqual([0, 19]);
    expect(settleMissing(lost, "t1", "v1", "lost", 1, "x", act)).toBe("Only 0 are still open.");
  });
  it("keeps planned goods from being promised twice", () => {
    const planned = ok(planTransfer(base, { from: "l2", to: "l3", ownerId: "production-lead", note: "", lines: [{ variantId: "v1", quantity: 15 }] }, E, T, act));
    expect(stockAt(planned, "l2", "v1", T)).toMatchObject({ good: 20, held: 15, free: 5 });
    expect(addHold(planned, { scope: E, placeId: "l2", variantId: "v1", quantity: 6, purpose: "Press", until: T }, T)).toBe("Only 5 are free here.");
    expect(stockAt(ok(cancelTransfer(planned, "t1")), "l2", "v1", T).free).toBe(20);
    expect(cancelTransfer(sent, "t1")).toMatch(/already on the way/);
  });
  it("ends a hold by itself after its day", () => {
    const s = ok(addHold(base, { scope: E, placeId: "l2", variantId: "v1", quantity: 6, purpose: "Press", until: T }, T));
    expect([stockAt(s, "l2", "v1", T).free, stockAt(s, "l2", "v1", "2026-12-25").free]).toEqual([14, 20]);
  });
});

describe("goods in and corrections", () => {
  it("books an accepted order line once, divided into sizes", () => {
    const o = SAMPLE_PURCHASING.orders[0];
    const p: Purchasing = { ...SAMPLE_PURCHASING, purchases: SAMPLE_PURCHASING.purchases.map((x) => (x.id === o.purchaseId ? { ...x, department: "Merchandise" } : x)) };
    expect(deliveries(base, SAMPLE_PURCHASING)).toEqual([]);
    const [d] = deliveries(base, p);
    expect(d.quantity).toBe(8);
    expect(bookDelivery(base, p, d.key, "l1", [{ variantId: "v1", quantity: 10 }], act)).toBe("8 were accepted, and you divided 10.");
    const lines = [{ variantId: "v1", quantity: 5 }, { variantId: "v2", quantity: 3 }];
    const s = ok(bookDelivery(base, p, d.key, "l1", lines, act));
    expect([balance(s, "l1", "v1"), balance(s, "l1", "v2")]).toEqual([5, 3]);
    expect(bookDelivery(s, p, d.key, "l1", lines, act)).toMatch(/already in stock/);
  });
  it("corrects with an opposite movement and keeps the first one", () => {
    const s = ok(reverseMovement(base, "m1", "Wrong place", act));
    expect([s.movements.length, balance(s, "l2", "v1")]).toEqual([2, 0]);
    expect(reverseMovement(s, "m1", "again", act)).toMatch(/already reversed/);
    expect(ok(receiveGoods(s, E, "l1", [{ variantId: "v1", quantity: 20 }], "DN-1", act)).movements).toHaveLength(3);
    expect(receiveGoods(base, E, "l1", [{ variantId: "v1", quantity: 20 }], "dn-1", act)).toMatch(/already recorded/);
  });
  it("writes off only damaged goods", () => {
    expect(changeCondition(base, E, "write-off", "l2", "v1", 1, "Old", act)).toBe("Only 0 damaged here.");
    const s = ok(changeCondition(base, E, "damage", "l2", "v1", 2, "Wet", act));
    expect(stockAt(s, "l2", "v1", T)).toMatchObject({ good: 18, damaged: 2 });
    expect(stockEverywhere(ok(changeCondition(s, E, "write-off", "l2", "v1", 2, "Wet", act)), "v1")).toBe(18);
  });
  it("protects codes that are in use", () => {
    const p = base.products[0];
    expect(saveProduct(base, { ...p, variants: p.variants.slice(1) })).toMatch(/SH already has stock/);
    expect(saveProduct(base, { ...p, status: "archived" })).toBe("20 of these are still in stock.");
    expect(saveProduct(base, { ...emptyProduct(), name: "Cap", variants: [{ id: "", sku: "sh", size: "", colour: "", barcode: "" }] })).toBe("The code sh is already used.");
  });
});

describe("the till", () => {
  const batch = rows(till("sale", "1", "", "14:00", 3), till("return", "2", "1/1", "15:00", 1, "damaged,Print came off"));
  it("passes the walkthrough of the guide: sell 3, refund 1 damaged, late duplicate", () => {
    let s = ok(importTill(matched, E, "Till", batch, act));
    expect(importTill(s, E, "till", batch, act)).toMatch(/Nothing was added twice/);
    expect([balance(s, "l2", "v1"), balance(s, "l2", "v1", "damaged")]).toEqual([17, 1]);
    const f = ok(addPayout({ ...EMPTY_FINANCE, sales: financeSales(s) }, E, { provider: "Till", ref: "P1", date: T, amount: 50, currency: "EUR" }, T, act));
    const r = reportOf(s, f, E);
    expect(r.items[0]).toMatchObject({ arrived: 20, sold: 3, returned: 0, returnedDamaged: 1, left: 17, damaged: 1 });
    expect(r.money).toMatchObject([{ gross: 75, refunds: 25, net: 50, payout: 50, open: 0 }]);
    expect(financeReport(f, SAMPLE_SOURCES, E, T).income.find((x) => x.id === "merchandise")!.committed).toBe(50);
    s = ok(saveMatch(s, { provider: "Till", kind: "item", code: "OLD", id: "v1", scope: E }, act));
    expect(s.movements).toHaveLength(3);
  });
  it("keeps the value of an unknown line and moves stock once it is matched", () => {
    let s = ok(importTill(base, E, "Till", rows(till("sale", "1", "", "14:00", 3)), act));
    expect([waiting(s, E).length, balance(s, "l2", "v1"), financeSales(s)[0].gross]).toEqual([1, 20, 75]);
    s = ok(saveMatch(s, { provider: "Till", kind: "place", code: "t1", id: "l2", scope: E }, act));
    expect([waiting(s, E).length, balance(s, "l2", "v1"), s.movements.at(-1)!.when]).toEqual([0, 17, "2026-12-24T14:00:00.000Z"]);
  });
  it("refuses a whole list with a wrong row", () => {
    const s = ok(importTill(matched, E, "Till", batch, act));
    expect(importTill(s, E, "Till", rows(till("sale", "9", "", "16:00", 1), till("return", "3", "1/1", "16:00", 3)), act)).toBe("Nothing was added. Row 3: more is returned than was sold in 1/1.");
    expect(importTill(s, E, "Till", rows(till("sale", "1", "", "14:00", 2)), act)).toMatch(/already here with other figures/);
    expect(importSales(EMPTY_FINANCE, E, "Shop", "kind,ref,of,stream,date,quantity,gross,discount,tax,fee,currency\nsale,1,,merchandise,2026-12-20,1,25,0,0,0,EUR", act)).toMatch(/shop sales are added in Merchandise/);
  });
  it("sells and returns by hand against the original sale", () => {
    expect(sellByHand(base, E, { variantId: "v1", placeId: "l2", quantity: 21, discount: null, method: "Cash" }, act)).toBe("Only 20 are here.");
    let s = ok(sellByHand(base, E, { variantId: "v1", placeId: "l2", quantity: 2, discount: 10, method: "Cash" }, act));
    const key = s.till[0];
    const back = { quantity: 1, refund: 20, reason: "Too small", condition: "good" as const, placeId: "l2" };
    expect(returnByHand(s, key, { ...back, refund: 41 }, act)).toBe("The refund can be up to €40.");
    s = ok(returnByHand(s, key, back, act));
    expect([balance(s, "l2", "v1"), openToReturn(s, key)]).toEqual([19, 1]);
    expect(returnByHand(s, key, { ...back, quantity: 2 }, act)).toBe("Only 1 of this sale can still be returned.");
    expect(providers({ ...EMPTY_FINANCE, sales: financeSales(s) }, E)).toMatchObject([{ provider: "Portal, cash", earned: 20, balance: 20 }]);
  });
});

describe("counts and closing", () => {
  const counted = (s: Merchandise, n: number, time = "18:00") => { const c = ok(startCount(s, E, "l2", at(time))); return ok(saveCount(c, c.counts.at(-1)!.id, [{ variantId: "v1", counted: n }], "")); };
  it("lets a late sale explain a difference, and keeps later sales out", () => {
    let s = counted(matched, 17);
    expect(compare(s, s.counts[0])[0]).toMatchObject({ arrived: 20, expected: 20, counted: 17, difference: -3 });
    s = ok(proposeFix(s, "c1", "v1", "Missing or stolen", "production-lead", act));
    s = ok(importTill(s, E, "Till", rows(till("sale", "1", "", "17:30", 2), till("sale", "2", "", "18:30", 4)), at("20:00")));
    expect(compare(s, s.counts[0])[0]).toMatchObject({ sold: 2, expected: 18, difference: -1 });
    expect(approveFix(s, "c1", "v1", act)).toMatch(/changed in the meantime/);
    s = ok(approveFix(ok(proposeFix(s, "c1", "v1", "Given away", "production-lead", act)), "c1", "v1", act));
    expect([compare(s, s.counts[0])[0].difference, balance(s, "l2", "v1")]).toEqual([0, 13]);
  });
  it("needs a number for every item, also zero", () => {
    const s = ok(startCount(base, E, "l2", at("18:00")));
    expect(saveCount(s, "c1", [{ variantId: "v1", counted: null }], "")).toMatch(/Enter 0 when there are none/);
    expect(startCount(s, E, "l2", at("18:05"))).toMatch(/already open/);
  });
  it("closes when everything is settled or explained, and freezes the report", () => {
    const s = counted(base, 20);
    expect(closeMerchandise(s, EMPTY_FINANCE, E, {}, "2027-03-13", T, act)).toMatch(/The event is on 13 Mar/);
    expect(closeMerchandise(s, EMPTY_FINANCE, E, {}, null, T, act)).toBe("Settle this, or say why it may stay open: Stand A: 20 unsold items are still there.");
    let home = ok(planTransfer(s, { from: "l2", to: "l1", ownerId: "production-lead", note: "", lines: [{ variantId: "v1", quantity: 20 }] }, E, T, at("19:00")));
    home = ok(receiveTransfer(ok(sendTransfer(home, "t1", at("19:00"))), "t1", { note: "BACK", lines: [{ variantId: "v1", good: 20, damaged: 0 }] }, at("19:10")));
    expect(openPoints(home, EMPTY_FINANCE, E, T)).toEqual([]);
    const closed = ok(closeMerchandise(home, EMPTY_FINANCE, E, {}, null, T, act));
    expect(importTill(closed, E, "Till", rows(till("sale", "1", "", "14:00", 1)), act)).toMatch(/is closed/);
    expect(ok(reopenMerchandise(closed, E, "Late sale", act)).closings[0].report).toBe(closed.closings[0].report);
  });
  it("shows the sample as the guide describes it", () => {
    expect([balance(S, "l2", "v2"), balance(S, "l3", "v2"), openOf(S, S.transfers[1]), waiting(S, E).length]).toEqual([5, 11, 1, 1]);
  });
});

describe("filling the stands", () => {
  const low = ok(setLevels(base, "l3", { v1: 8, v2: 0 }));
  it("lists what is missing, and counts what is planned or on the way", () => {
    expect(setLevels(base, "l1", { v1: 5 })).toMatch(/Choose the stand/);
    expect(restock(low, E, T)).toMatchObject([{ placeId: "l3", variantId: "v1", level: 8, need: 8, from: [{ placeId: "l2", free: 20 }] }]);
    expect(merchSteps(low, "commercial-lead").map((x) => x.title)).toContain("Stand B, 1 item is low");
    const planned = ok(planTransfer(low, { from: "l2", to: "l3", ownerId: "production-lead", note: "", lines: [{ variantId: "v1", quantity: 5 }] }, E, T, act));
    expect(restock(planned, E, T)[0]).toMatchObject({ need: 3, coming: 5 });
    const sent = ok(sendTransfer(planned, "t1", act));
    expect(restock(sent, E, T)[0]).toMatchObject({ need: 3, coming: 5 });
    expect(restock(ok(setLevels(low, "l3", { v1: null })), E, T)).toEqual([]);
  });
});

describe("cash and card at the end of a shift", () => {
  const cash = (s: Merchandise, quantity: number, time: string, method = "Cash") => ok(sellByHand(s, E, { variantId: "v1", placeId: "l2", quantity, discount: null, method }, at(time)));
  const count = (s: Merchandise, amounts: object, time: string) => ok(closeShift(s, E, { placeId: "l2", currency: "EUR", float: 100, cash: 150, card: 25, note: "", ...amounts }, at(time)));
  const sold = cash(cash(base, 2, "13:00"), 1, "13:10", "Card");
  it("compares with the till since the count before", () => {
    expect(uncounted(sold, E)).toEqual([{ placeId: "l2", currency: "EUR", lines: 2 }]);
    expect(closeShift(sold, E, { placeId: "l2", currency: "EUR", float: 100, cash: null, card: 0, note: "" }, act)).toMatch(/all three/);
    let s = count(sold, {}, "14:00");
    expect(shiftResult(s, s.shifts![0])).toMatchObject({ expected: { cash: 150, card: 25 }, cash: 0, card: 0, state: "matches" });
    s = count(cash(s, 1, "15:00"), { cash: 120, card: 0 }, "16:00");
    expect(shiftResult(s, s.shifts![1])).toMatchObject({ expected: { cash: 125, card: 0 }, cash: -5, state: "explain" });
    expect(uncounted(s, E)).toEqual([]);
  });
  it("leaves online payments out", () => {
    const s = count(cash(sold, 1, "13:20", "Online"), {}, "14:00");
    expect(shiftResult(s, s.shifts![0]).state).toBe("matches");
  });
  it("needs a reason and a reviewer, and opens again when a late line changes it", () => {
    let s = count(sold, { cash: 140 }, "14:00");
    expect(openPoints(s, EMPTY_FINANCE, E, T).find((p) => p.key.startsWith("shift"))!.text).toBe("Stand A: cash or card does not match on 24 Dec");
    expect(reviewShift(s, "z1", { cash: -10, card: 0 }, act)).toMatch(/explain the difference first/);
    s = ok(explainShift(s, "z1", "Wrong change given", "commercial-lead", act));
    expect(merchSteps(s, "commercial-lead").map((x) => x.text)).toContain("Review a cash difference");
    expect(reviewShift(s, "z1", { cash: -5, card: 0 }, act)).toMatch(/changed in the meantime/);
    s = ok(reviewShift(s, "z1", { cash: -10, card: 0 }, act));
    expect(shiftResult(s, s.shifts![0]).state).toBe("reviewed");
    expect(openPoints(s, EMPTY_FINANCE, E, T).some((p) => p.key.startsWith("shift"))).toBe(false);
    const late = cash(s, 1, "13:30");
    expect(shiftResult(late, late.shifts![0])).toMatchObject({ cash: -35, state: "review" });
    expect(late.shifts![0].review).toMatchObject({ cash: -10 });
  });
});
