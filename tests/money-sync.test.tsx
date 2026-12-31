import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useFinanceSteps } from "@/components/finance/my-steps";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { forgetBusiness, syncBusiness } from "@/data/business-sync";
import { resetCases } from "@/data/cases-store";
import { resetCommercial } from "@/data/commercial-store";
import { emptyExpense, importSales, recordPayment, SALE_COLUMNS, saveExpense, approveExpense, setRate, type Finance } from "@/data/finance";
import { SAMPLE_FINANCE } from "@/data/finance-sample";
import { changeFinance, resetFinance } from "@/data/finance-store";
import { shownNow } from "@/data/growth-store";
import { resetMarketing } from "@/data/marketing-store";
import { signInAs, type Me } from "@/data/me";
import { balance, emptyProduct, importTill, planTransfer, receiveGoods, receiveTransfer, returnByHand, saveMatch, savePlace, saveProduct, sellByHand, sendTransfer, setPrice, TILL_COLUMNS, type Merchandise } from "@/data/merchandise";
import { SAMPLE_MERCHANDISE } from "@/data/merchandise-sample";
import { changeMerchandise, resetMerchandise } from "@/data/merchandise-store";
import type { Obligation } from "@/data/obligations";
import { EMPTY_PRODUCTION } from "@/data/production-sample";
import { resetSetup } from "@/data/setup-store";
import { businessEntries, isBusinessInput, toBusiness, whyNotSaved, type BusinessInput, type SavedBusiness } from "@/data/shared-business";
import type { Growth } from "@/data/shared-growth";
import { isMoneyKind } from "@/data/shared-money";

const ANA = "00000000-0000-4000-8000-00000000000a", BEN = "00000000-0000-4000-8000-00000000000b", LIS = "s2-e03", TODAY = "2026-12-30";
const person = (id: string): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: LIS, name: "Lis Be Freaks", role: "full" }, { id: "company", name: "Company", role: "full" }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] });
let db: Map<string, SavedBusiness>, puts: BusinessInput[][], refuse: string, offline: boolean, who: string, stop: () => void;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const begin = async (id = ANA) => { stop(); who = id; signInAs(person(id)); stop = syncBusiness(id); await tick(); };
const leave = () => { stop(); forgetBusiness(); signInAs(null); };
const sent = () => puts.map((x) => x.map((e) => e.kind).join("+"));
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;
const last = <T,>(list: T[]) => list.at(-1)!;
const shop = (change: Parameters<typeof changeMerchandise>[0]) => expect(changeMerchandise(change)).toBe("");
const books = (change: Parameters<typeof changeFinance>[0]) => expect(changeFinance(change)).toBe("");
const m = (): Merchandise => shownNow().merchandise, f = (): Finance => shownNow().finance;

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) });
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetSetup(); resetCases(); resetCommercial(); resetMarketing(); resetFinance(); resetMerchandise();
  globalThis.fetch = async () => Response.json([]);
  syncBusiness("nobody")();
  db = new Map(); puts = []; refuse = ""; offline = false; stop = () => {};
  globalThis.fetch = async (_to, init) => {
    if (offline) throw new Error("offline");
    if (init?.method !== "PUT") return Response.json([...db.values()].filter((x) => !("removed" in x.record)));
    const all = JSON.parse(String(init.body)) as BusinessInput[], versions: Record<string, number> = {};
    puts.push(all);
    for (const e of all) expect(isBusinessInput(e), JSON.stringify(e)).toBe(true);
    if (all.some((e) => e.kind === refuse)) return Response.json({ error: "Not here." }, { status: 422 });
    for (const e of all) {
      const old = db.get(`${e.kind}:${e.record.id as string}`);
      if ((old?.version ?? 0) !== e.version) return Response.json({}, { status: 409 });
      expect(whyNotSaved(e.kind, old?.record ?? null, e.record, who)).toBe("");
    }
    for (const e of all) { const id = `${e.kind}:${e.record.id as string}`, v = (db.get(id)?.version ?? 0) + 1; db.set(id, { id, kind: e.kind, version: v, record: e.record } as unknown as SavedBusiness); versions[id] = v; }
    return Response.json({ versions });
  };
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); });

const place = (name: string) => m().places.find((p) => p.name === name)!.id, tee = () => m().products.find((p) => p.name === "Shirt")!.variants[0].id;
/** Forty shirts in the store, and a stand in the event. */
async function shelves() {
  shop((s) => saveProduct(s, { ...emptyProduct(), name: "Shirt", status: "active", variants: [{ id: "", sku: "SHIRT-M", size: "M", colour: "", barcode: "" }] }));
  shop((s) => savePlace(s, { id: "", name: "Shelf", kind: "warehouse", scope: "company", ownerId: ANA }));
  shop((s) => savePlace(s, { id: "", name: "Counter", kind: "stand", scope: LIS, ownerId: ANA }));
  shop((s, act) => setPrice(s, { scope: LIS, productId: last(s.products).id, price: 25, currency: "EUR", taxRate: 0 }, act));
  shop((s, act) => receiveGoods(s, LIS, place("Counter"), [{ variantId: tee(), quantity: 40 }], "DN-40", act));
  await tick(2000);
}

it("brings every record back as it was", () => {
  const now: Growth = { ...shownNow(), finance: SAMPLE_FINANCE, merchandise: SAMPLE_MERCHANDISE };
  const all = businessEntries({ cases: [], artists: { ...SAMPLE_ARTISTS, bookings: [], approvals: [], outputs: [], cues: [] }, purchasing: { vendors: [], purchases: [], orders: [] }, production: EMPTY_PRODUCTION, hiring: { vacancies: [], candidates: [], applications: [], slots: [], shifts: [], hours: [] }, growth: now }).filter((e) => isMoneyKind(e.kind));
  const back = toBusiness(JSON.parse(JSON.stringify(all)), now).growth;
  // Rows of a list and movements have no order of their own.
  const plain = (x: unknown): unknown => (Array.isArray(x) ? x.map(plain).map((y) => JSON.stringify(y)).sort() : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => !["batch", "source", "nth"].includes(k)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, plain(v)])) : x);
  expect(plain(JSON.parse(JSON.stringify(back.finance)))).toEqual(plain(JSON.parse(JSON.stringify(SAMPLE_FINANCE))));
  expect(plain(JSON.parse(JSON.stringify(back.merchandise)))).toEqual(plain(JSON.parse(JSON.stringify(SAMPLE_MERCHANDISE))));
});

it("counts the shirts of the example: 40, 8 sold, one back, one back damaged, 2 moved", async () => {
  await begin(); await shelves();
  expect(new Set(puts.flat().map((e) => e.kind))).toEqual(new Set(["product", "location", "price", "posting"]));
  puts = [];
  shop((s, act) => sellByHand(s, LIS, { variantId: tee(), placeId: place("Counter"), quantity: 8, discount: 0, method: "Cash" }, act)); await tick(1000);
  // The line and its goods go in one step.
  expect(sent()).toEqual(["till+posting"]);
  const sale = last(m().till);
  shop((s, act) => returnByHand(s, sale, { quantity: 1, refund: 25, reason: "Size", condition: "good", placeId: place("Counter") }, act));
  shop((s) => savePlace(s, { id: "", name: "Second", kind: "stand", scope: LIS, ownerId: ANA }));
  shop((s, act) => planTransfer(s, { from: place("Counter"), to: place("Second"), ownerId: ANA, note: "", lines: [{ variantId: tee(), quantity: 2 }] }, LIS, TODAY, act)); await tick(1000);
  const t = last(m().transfers).id; puts = [];
  shop((s, act) => sendTransfer(s, t, act)); await tick(1000);
  expect(sent()).toEqual(["transfer+posting"]);
  shop((s, act) => receiveTransfer(s, t, { note: "DN-41", lines: [{ variantId: tee(), good: 2, damaged: 0 }] }, act)); await tick(1000);
  const all = () => [balance(m(), place("Counter"), tee()), balance(m(), place("Second"), tee()), balance(m(), place("Counter"), tee(), "damaged")];
  expect(all()).toEqual([31, 2, 0]);
  shop((s, act) => returnByHand(s, sale, { quantity: 1, refund: 0, reason: "Torn", condition: "damaged", placeId: place("Counter") }, act)); await tick(1000);
  expect(all()).toEqual([31, 2, 1]);
  // Somebody else sees the same, and nothing goes out a second time.
  puts = []; await tick(40_000); expect(puts).toEqual([]);
  leave(); await begin(BEN);
  expect(all()).toEqual([31, 2, 1]);
  expect(noticeNow()).toBe("");
});

it("keeps a till list and its goods together when they are refused", async () => {
  await begin(); await shelves();
  const row = (order: number, item: string) => `sale,${order},1,,${item},C-1,${TODAY}T10:00:00.000Z,1,25,0,0,1,Card,EUR,,`;
  shop((s) => saveMatchAs(s, "place", "C-1", place("Counter"))); await tick(1000);
  refuse = "till";
  shop((s, act) => importTill(s, LIS, "Counter till", [TILL_COLUMNS.join(","), row(1, "SHIRT-M"), row(2, "SHIRT-M")].join("\n"), act)); await tick(2000);
  expect([m().till.length, balance(m(), place("Counter"), tee())]).toEqual([0, 40]);
  expect(noticeNow()).toMatch(/was not saved\. Not here\./);
  refuse = ""; puts = [];
  shop((s, act) => importTill(s, LIS, "Counter till", [TILL_COLUMNS.join(","), row(1, "SHIRT-M"), row(2, "ODD")].join("\n"), act)); await tick(1000);
  expect([puts.flat().filter((e) => e.kind === "till").length, balance(m(), place("Counter"), tee())]).toEqual([1, 39]);
  // The line that nobody knew moves its goods once somebody says what it is, and the first line does not move again.
  shop((s) => saveMatchAs(s, "item", "ODD", tee())); await tick(1000);
  expect(balance(m(), place("Counter"), tee())).toBe(38);
  leave(); await begin(BEN); expect(balance(m(), place("Counter"), tee())).toBe(38);
});
const saveMatchAs = (s: Merchandise, kind: "item" | "place", code: string, id: string) => saveMatch(s, { provider: "Counter till", kind, code, id, scope: LIS }, { by: ANA, at: new Date().toISOString() });

it("shares an invoice, its approval and its payments, and keeps what was not sent", async () => {
  await begin();
  books((s, act) => saveExpense(s, null, { ...emptyExpense(LIS), party: "Rent Lda", title: "Hall", amount: 100, parts: [{ label: "All", amount: 100, day: null, date: null }] }, act)); await tick(1000);
  expect(puts.flat().map((e) => e.kind)).toEqual(["expense", "ledgernote"]);
  const e = last(f().expenses), o = { key: `expense:${e.id}`, scope: LIS, dir: "out", party: e.party, title: e.title, currency: "EUR", committed: 100, paid: 0, due: 100, max: 100, blocked: "" } as unknown as Obligation;
  // The samples of this event step aside. What is about the samples stays here.
  expect(f().expenses.filter((x) => x.scope === LIS).length).toBe(1);
  books((s, act) => approveExpense(s, e.id, 100, act)); await tick(1000);
  offline = true;
  books((s, act) => recordPayment(s, o, { amount: 60, date: TODAY, ref: "BANK-1", failed: "" }, TODAY, act)); await tick(1000);
  leave(); expect(f().expenses.some((x) => x.id === e.id)).toBe(false);
  offline = false; puts = []; await begin(); await tick(2000);
  expect(puts.flat().filter((x) => isMoneyKind(x.kind)).map((x) => x.kind).sort()).toEqual(["ledgernote", "payment"]);
  expect(last(f().payments)).toMatchObject({ ref: "BANK-1", amount: 60, by: ANA });
  leave(); await begin(BEN);
  expect([f().expenses.find((x) => x.id === e.id)?.approved?.by, f().payments.filter((p) => p.key === o.key).length]).toEqual([ANA, 1]);
});

it("takes away a refused invoice with its line in the history", async () => {
  await begin(); refuse = "expense";
  books((s, act) => saveExpense(s, null, { ...emptyExpense(LIS), party: "Rent Lda", title: "Hall", amount: 100, parts: [{ label: "All", amount: 100, day: null, date: null }] }, act)); await tick(2000);
  expect([f().expenses.some((x) => x.party === "Rent Lda"), JSON.stringify(f().log).includes("Rent Lda")]).toEqual([false, false]);
  expect(noticeNow()).toMatch(/Rent Lda.* was not saved\. Not here\./);
});

it("sends a long list of sales in one record of 500 rows after another, and never a sample", async () => {
  await begin();
  const rows = Array.from({ length: 1100 }, (_, i) => `sale,N-${i},,tickets,${TODAY},1,10,0,0,0,EUR`);
  books((s, act) => importSales(s, LIS, "Door", [SALE_COLUMNS.join(","), ...rows].join("\n"), act)); await tick(3000);
  expect(puts.flat().filter((e) => e.kind === "sales").map((e) => (e.record.rows as object[]).length)).toEqual([500, 500, 100]);
  books((s, act) => setRate(s, LIS, "GBP", 1.15, act)); await tick(2000);
  expect(JSON.stringify([...db.values()])).not.toMatch(/sample|finance-lead|T-1001/);
  leave(); await begin(BEN);
  expect(f().sales.filter((x) => x.provider === "Door").length).toBe(1100);
});

function Steps() { return <ul>{useFinanceSteps("creative-lead", LIS, BEN).map((x) => <li key={x.id}>{x.text}, {x.title}</li>)}</ul>; }
it("shows the work of the finance lead to everybody who may do it", async () => {
  await begin();
  books((s, act) => ({ ...s, expenses: [...s.expenses, { ...emptyExpense(LIS), id: "eabcdef", party: "Rent Lda", title: "Hall", amount: 100, parts: [{ label: "All", amount: 100, day: null, date: null }], approved: null, cancelled: "", ...act }] }));
  await tick(1000); leave(); await begin(BEN);
  render(<Steps />);
  expect(screen.getByText(/Rent Lda/)).toBeTruthy();
});
