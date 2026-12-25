import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PromotersScreen } from "@/components/marketing/promoters";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { bySource, commissions, ordersOf } from "@/data/credit";
import { EMPTY_FINANCE, importSales, readSales, readTypes, SALE_COLUMNS, type Finance, type Sale } from "@/data/finance";
import { resetFinance } from "@/data/finance-store";
import { addDeal, importTouches, placementOf, rateFor, typeMatters, type Marketing, type PromoDeal, type RateRule, type RuleInput } from "@/data/marketing";
import { SAMPLE_MARKETING as S } from "@/data/marketing-sample";
import { resetMarketing } from "@/data/marketing-store";
import { resetSettings } from "@/data/settings-store";

const E = "s2-e03";
const T = "2026-12-24";
const act = { by: "marketing-lead", at: `${T}T12:00:00.000Z` };
const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const [EARLY, STD] = S.tiers.map((t) => t.id);
const deal = (rate: number, rules?: RateRule[]) => ({ ...S.promoters[0].deals[0], rate, rules }) as PromoDeal;
const sale = (ref: string, more: Partial<Sale> = {}): Sale => ({ scope: E, provider: "Shop", ref, kind: "sale", of: "", stream: "tickets", date: T, quantity: 1, gross: 120, discount: 0, tax: 0, fee: 0, currency: "EUR", ...more });
/** Casa Amarela with two codes and the given terms; the touches are "order,code or placement,date,via". */
const market = (d: PromoDeal, rows: string[]): Marketing => {
  const s: Marketing = { ...S, touches: [], promoters: [{ ...S.promoters[0], deals: [d], approved: [] }], placements: [...S.placements, { ...placementOf(S, "p4")!, id: "p20", code: "VIP5" }] };
  return ok(importTouches(s, E, "Shop", ["order,placement,date,via", ...rows].join("\n"), [...new Set(rows.map((r) => r.split(",")[0]))], act));
};
const one = (s: Marketing, sales: Sale[]) => commissions(s, sales, E).list[0];

describe("rates in the terms", () => {
  const d = deal(10, [{ code: "VIP5", tierId: "", rate: 5 }, { code: "", tierId: STD, rate: 8 }, { code: "VIP5", tierId: STD, rate: 2 }]);
  it("takes the closest rate: both, code, type, usual", () => {
    expect([rateFor(d, "VIP5", STD), rateFor(d, "VIP5", EARLY), rateFor(d, "CASA10", STD), rateFor(d, "", EARLY)]).toEqual([2, 5, 8, 10]);
    expect(rateFor(deal(10), "VIP5", STD)).toBe(10);
  });
  it("asks for the ticket type only when it changes the rate", () => {
    expect([typeMatters(d, "VIP5"), typeMatters(d, ""), typeMatters(deal(10), "VIP5")]).toEqual([true, true, false]);
    expect(typeMatters(deal(10, [{ code: "VIP5", tierId: "", rate: 5 }, { code: "", tierId: STD, rate: 8 }]), "VIP5")).toBe(false);
  });
  it("refuses terms nobody could follow", () => {
    const add = (rate: number | null, rules: RuleInput[], s: Marketing = S) => addDeal(s, "m1", { agreement: "https://example.com/a", revision: "2", rate, from: "2027-01-01", to: null, rules }, act);
    expect(add(10, [{ code: "", tierId: "", rate: 5 }])).toMatch(/Choose a code or a ticket type/);
    expect(add(10, [{ code: "X", tierId: "", rate: null }])).toMatch(/from 0 to 50%/);
    expect(add(10, [{ code: "x", tierId: "", rate: 1 }, { code: " X", tierId: "", rate: 2 }])).toMatch(/twice/);
    expect(add(10, [{ code: "", tierId: "nope", rate: 1 }])).toMatch(/of this event/);
    expect(add(0, [])).toMatch(/Enter the commission/);
    expect(add(0, [{ code: "X", tierId: "", rate: 0 }])).toMatch(/Enter the commission/);
    const other = { ...S, promoters: [...S.promoters, { ...S.promoters[0], id: "m2", name: "Second" }], placements: [...S.placements, { ...placementOf(S, "p4")!, id: "p20", promoterId: "m2", code: "TWO" }] };
    expect(add(10, [{ code: "two", tierId: "", rate: 5 }], other)).toBe("The code TWO belongs to Second.");
    expect(ok(add(0, [{ code: "vip5", tierId: EARLY, rate: 10 }])).promoters[0].deals.at(-1)).toMatchObject({ rate: 0, rules: [{ code: "VIP5", tierId: EARLY, rate: 10 }] });
  });
});

describe("commission by code and ticket type", () => {
  it("pays each code its own rate and adds them up", () => {
    const s = market(deal(10, [{ code: "VIP5", tierId: "", rate: 5 }]), ["A,CASA10,2026-12-24,code", "B,VIP5,2026-12-24,code", "C,p4,2026-12-24,link"]);
    const c = one(s, [sale("A"), sale("B"), sale("C")]);
    expect(c.lines.map((l) => [l.order.ref, l.why, l.rate, l.earned])).toEqual([["A", "Code CASA10", 10, 12], ["B", "Code VIP5", 5, 6], ["C", "Last link", 10, 12]]);
    expect(bySource(c.lines).map((x) => [x.code, x.orders, x.due])).toEqual([["CASA10", 1, 12], ["VIP5", 1, 6], ["", 1, 12]]);
  });
  it("counts the code entered last when one order has two of the same promoter", () => {
    const s = market(deal(10, [{ code: "VIP5", tierId: "", rate: 5 }]), ["A,VIP5,2026-12-22,code", "A,CASA10,2026-12-23,code"]);
    expect(one(s, [sale("A")])).toMatchObject({ due: 12, lines: [{ code: "CASA10" }] });
  });
  const mixed = sale("A", { gross: 120, tax: 20, types: [{ type: "EARLY", gross: 80 }, { type: "std", gross: 40 }] });
  const s = market(deal(10, [{ code: "", tierId: STD, rate: 0 }]), ["A,CASA10,2026-12-24,code"]);
  it("credits only the part of a mixed order that earns", () => {
    const c = one(s, [mixed]);
    expect(c.lines.map((l) => [l.type, l.sold, l.rate, l.earned])).toEqual([["Early ticket", 66.67, 10, 6.67], ["Standard ticket", 33.33, 0, 0]]);
    expect(ordersOf([mixed], E)[0].pieces.reduce((n, p) => n + p.sold, 0)).toBeCloseTo(100);
  });
  it("takes a refund from the type it was for, or from all alike", () => {
    const back = (types?: Sale["types"]) => one(s, [mixed, sale("A-R", { kind: "refund", of: "A", gross: 24, tax: 4, types })]).back;
    expect(back([{ type: "STD", gross: 24 }])).toBe(0);
    expect(back([{ type: "EARLY", gross: 24 }])).toBe(2);
    expect(back()).toBe(1.33);
  });
  it("never guesses a missing type", () => {
    expect(one(s, [sale("A")])).toMatchObject({ due: 0, lines: [], waiting: [{ why: "The sales list does not say which tickets" }] });
    expect(one(s, [sale("A", { types: [{ type: "VIP", gross: 120 }] })]).waiting[0].why).toBe("VIP is not one of the ticket types");
    expect(one(market(deal(10), ["A,CASA10,2026-12-24,code"]), [sale("A")])).toMatchObject({ due: 12, waiting: [] });
  });
});

describe("ticket types in a sales list", () => {
  const list = (types: string[] | null, ...rows: string[]) => [[...SALE_COLUMNS, ...(types ? ["types"] : [])].join(","), ...rows.map((r, i) => (types ? `${r},${types[i]}` : r))].join("\n");
  const A = "sale,A,,tickets,2026-12-20,3,120,0,20,0,EUR";
  const add = (f: Finance, text: string) => importSales(f, E, "Shop", text, act);
  it("reads one name, or amounts that add up", () => {
    expect(readTypes("Phase 2", 60)).toEqual([{ type: "Phase 2", gross: 60 }]);
    expect(readTypes("EARLY 60", 60)).toEqual([{ type: "EARLY", gross: 60 }]);
    expect(readTypes("EARLY 40 + early 40 + 18+ 40", 120)).toEqual([{ type: "EARLY", gross: 80 }, { type: "18+", gross: 40 }]);
    expect(readTypes("EARLY + STD", 60)).toMatch(/with its amount/);
    expect(readTypes("EARLY 40 + STD 10", 60)).toMatch(/do not add up/);
  });
  it("adds types to an order that is already here, once, and changes nothing else", () => {
    const old = ok(add(EMPTY_FINANCE, list(null, A)));
    expect(old.sales[0].types).toBeUndefined();
    const typed = ok(add(old, list(["EARLY 80 + STD 40"], A)));
    expect(typed.sales).toEqual([{ ...old.sales[0], types: [{ type: "EARLY", gross: 80 }, { type: "STD", gross: 40 }] }]);
    expect(add(typed, list(["EARLY 80 + STD 40"], A))).toMatch(/already here/);
    expect(add(typed, list(null, A))).toMatch(/already here/);
    expect(add(typed, list(["STD"], A))).toMatch(/other ticket types/);
    expect(add(old, list(["STD"], A.replace("120", "130")))).toMatch(/other figures/);
  });
  it("refuses a refund of tickets that were not in the order", () => {
    const f = ok(add(EMPTY_FINANCE, list(["EARLY 80 + STD 40"], A)));
    const R = "refund,A-R,A,tickets,2026-12-21,1,60,0,10,0,EUR";
    expect(readSales(f, E, "Shop", list(["STD"], R)).errors[0]).toMatch(/more STD than A/);
    expect(ok(add(f, list(["EARLY"], R))).sales).toHaveLength(2);
  });
});

vi.mock("next/navigation", () => ({ usePathname: () => "/promoters", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams("episode=s2-e03") }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(act.at) });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetMarketing(); resetFinance(); resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("writes another rate on the screen", async () => {
  render(<WorkspaceProvider><TopBar /><PromotersScreen /></WorkspaceProvider>);
  await userEvent.click(screen.getByRole("button", { name: /^New terms/ }));
  const modal = within(document.querySelector<HTMLElement>("dialog.modal")!);
  const set = (label: string, value: string) => fireEvent.change(modal.getByLabelText(label), { target: { value } });
  set("Link to the signed agreement", "https://example.com/a2"); set("Version of the agreement", "2"); set("First day", "2026-12-12");
  await userEvent.click(modal.getByRole("button", { name: "Add another rate" }));
  set("Code", "casa10"); set("Ticket type", EARLY); set("Rate, %", "4");
  await userEvent.click(modal.getByRole("button", { name: "Save" }));
  expect(screen.getByText("4% with code CASA10 for Early ticket")).toBeTruthy();
  // 750 without tax at 4% instead of 10%.
  expect(screen.getByRole("button", { name: "Approve €30" })).toBeTruthy();
});
