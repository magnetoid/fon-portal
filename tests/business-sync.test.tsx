import { cleanup, render, screen } from "@testing-library/react";
import { EMPTY_CREATIVE } from "@/data/creative";
import { EMPTY_MEDIA } from "@/data/media";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PurchasesScreen } from "@/components/purchases/purchases";
import { WorkspaceProvider } from "@/components/workspace";
import { addNote, agree, askApproval, endBooking, emptyTerms, issue, respond, SAMPLE_ARTISTS, saveDraft, startBooking, swapSets } from "@/data/artists";
import { changeArtists, changeArtistsAndCases, getArtists, resetArtists } from "@/data/artists-store";
import { EMPTY_AUDIENCE } from "@/data/audience";
import { EMPTY_COMMERCIAL } from "@/data/commercial-sample";
import { EMPTY_MARKETING } from "@/data/marketing";
import { EMPTY_PRESS } from "@/data/press";
import { EMPTY_SERVICE } from "@/data/service";
import { forgetBusiness, syncBusiness } from "@/data/business-sync";
import { PARTY, SAMPLE_CASES, say, type Case } from "@/data/cases";
import { changeCase, getCases, resetCases, startCase } from "@/data/cases-store";
import { signInAs, type Me } from "@/data/me";
import { EMPTY_FINANCE } from "@/data/finance";
import { EMPTY_MERCHANDISE } from "@/data/merchandise";
import { EMPTY_WEBSITE } from "@/data/website";
import { EMPTY_PORTAL } from "@/data/portal-sample";
import { isSharedId } from "@/data/numbering";
import { EMPTY_PRODUCTION } from "@/data/production-sample";
import { askChange, correctInvoice, decideVendor, reviewDocument, award, decidePurchase, emptyVendor, invite, orderStatus, SAMPLE_PURCHASING, savePurchase, saveVendor, sendQuote, submitPurchase, vendorById, type Order } from "@/data/purchases";
import { changePurchasing, getPurchasing, resetPurchasing } from "@/data/purchases-store";
import { resetSetup } from "@/data/setup-store";
import { businessEntries, isBusinessInput, toBusinessInput, whyNotSaved, type BusinessInput, type SavedBusiness } from "@/data/shared-business";

vi.mock("next/navigation", () => ({ usePathname: () => "/purchases", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const LIS = "s2-e03", ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222", TODAY = "2026-12-30";
const person = (id: string): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: LIS, name: "Lis Be Freaks", role: "full" }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] });
let db: Map<string, SavedBusiness>, puts: BusinessInput[][], refuse: number, offline: boolean, who: string, stop: () => void;
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const begin = async (id = ANA) => { stop(); who = id; signInAs(person(id)); stop = syncBusiness(id); await tick(); };
const good = (problem: string) => expect(problem).toBe("");
const last = <T,>(list: T[]) => list.at(-1)!;
const slot = { stage: "Main", start: "2027-03-13T20:00", end: "2027-03-13T21:00", zone: "Europe/Lisbon" };
const book = (artist: string) => { good(changeArtists((s, act) => startBooking(s, { scope: LIS, artist, agency: "", contact: "", email: "", ownerId: ANA, slot }, act))); return last(getArtists().bookings).id; };
const terms = { ...emptyTerms(), fee: 100, balanceDue: "2027-03-20", expires: "2027-01-20" };
function offered(artist: string) {
  const id = book(artist);
  good(changeArtists((s) => saveDraft(s, id, terms))); good(changeArtists((s, act) => issue(s, id, 0, "", TODAY, act))); good(changeArtists((s, act) => respond(s, id, 1, "accepted", {}, "", TODAY, act), PARTY));
  return id;
}
const booking = (id: string) => getArtists().bookings.find((b) => b.id === id)!;
/** As if somebody else saved it. */
const theirs = (key: string, change: object) => { const x = db.get(key)!; db.set(key, { ...x, version: x.version + 1, record: { ...x.record, ...change } } as SavedBusiness); };

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) });
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetSetup(); resetCases(); resetArtists(); resetPurchasing();
  globalThis.fetch = async () => Response.json([]);
  syncBusiness("nobody")();
  db = new Map(); puts = []; refuse = 0; offline = false; stop = () => {};
  globalThis.fetch = async (to, init) => {
    if (offline) throw new Error("offline");
    expect(String(to)).toBe("/api/business");
    if (init?.method !== "PUT") return Response.json([...db.values()]);
    const sent = JSON.parse(String(init.body)) as BusinessInput[], versions: Record<string, number> = {};
    puts.push(sent);
    for (const e of sent) expect(isBusinessInput(e), JSON.stringify(e)).toBe(true);
    if (refuse) return Response.json({ error: "Not here." }, { status: refuse });
    for (const e of sent) {
      const old = db.get(`${e.kind}:${e.record.id as string}`);
      if ((old?.version ?? 0) !== e.version) return Response.json({}, { status: 409 });
      expect(whyNotSaved(e.kind, old?.record ?? null, e.record, who)).toBe("");
    }
    for (const e of sent) { const id = `${e.kind}:${e.record.id as string}`; db.set(id, { id, kind: e.kind, version: e.version + 1, record: e.record } as unknown as SavedBusiness); versions[id] = e.version + 1; }
    return Response.json({ versions });
  };
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); });

const FIXED = "What was already sent or written down cannot change.", NAME = "This was written under another name.";

it("accepts everything the screens make, and refuses other fields, ids, links and codes", () => {
  const real = (id: string) => (/^\w\d+$/.test(id) ? `${id[0]}abcde${id.slice(1)}` : id);
  const all = businessEntries({ cases: SAMPLE_CASES, artists: SAMPLE_ARTISTS, purchasing: SAMPLE_PURCHASING, growth: { commercial: EMPTY_COMMERCIAL, consent: { contacts: [], wordings: [] }, marketing: EMPTY_MARKETING, audience: EMPTY_AUDIENCE, press: EMPTY_PRESS, service: EMPTY_SERVICE, finance: EMPTY_FINANCE, merchandise: EMPTY_MERCHANDISE, website: EMPTY_WEBSITE, portal: EMPTY_PORTAL, creative: EMPTY_CREATIVE, media: EMPTY_MEDIA }, production: EMPTY_PRODUCTION, hiring: { vacancies: [], candidates: [], applications: [], slots: [], shifts: [], hours: [] } }).map((e) => {
    const r = JSON.parse(JSON.stringify(toBusinessInput(e, 0))) as BusinessInput, x = r.record as Record<string, string>;
    for (const k of ["id", "bookingId", "purchaseId", "caseId"]) if (x[k]) x[k] = real(x[k]);
    if (x.code) x.code = x.code.replace(/-.*/, `-${x.id.slice(1).toUpperCase()}`);
    return r;
  });
  // Numbers 1 and 0 are left out of real ids, so they become letters here.
  const fix = (r: BusinessInput) => JSON.parse(JSON.stringify(r).replace(/([a-z])abcde(\d+)/g, (_m, a: string, n: string) => `${a}abcde${"xyzwvutsr"[Number(n)]}`).replace(/-ABCDE(\d+)/g, (_m, n: string) => `-ABCDE${"XYZWVUTSR"[Number(n)]}`)) as BusinessInput;
  expect(all.map(fix).filter((r) => !isBusinessInput(r))).toEqual([]);
  const v = { kind: "vendor", version: 0, record: { ...emptyVendor(), id: "vabcdef", name: "A" } };
  expect(isBusinessInput(v)).toBe(true);
  const bad = [{ ...v, kind: "toString" }, { ...v, version: -1 }, { ...v, record: { ...v.record, id: "v1" } }, { ...v, record: { ...v.record, more: 1 } }, { ...v, record: { ...v.record, name: " " } }, { ...v, record: { ...v.record, documents: [{ id: "d1", title: "T", link: "javascript:alert(1)", until: null }] } }, { ...fix(all.find((e) => e.kind === "booking")!), record: { ...fix(all.find((e) => e.kind === "booking")!).record, code: "B-1" } }, null];
  expect(bad.map(isBusinessInput)).toEqual(bad.map(() => false));
});

it("counts on without sign-in, and gives signed-in people ids that cannot meet", () => {
  expect([book("Own"), last(getArtists().bookings).code]).toEqual(["b5", "B-005"]);
  signInAs(person(ANA));
  const id = book("Shared");
  expect(isSharedId(id) && !isSharedId("b5")).toBe(true);
  expect(booking(id).code).toBe(`B-${id.slice(1).toUpperCase()}`);
  signInAs(null);
  expect(book("After")).toBe("b6");
});

it("shares what people make, and never the samples or what belongs to them", async () => {
  await begin();
  good(changeCase("c1", (c, act) => say(c, "notes", "Mine", act)));
  good(changeArtists((s, act) => addNote(s, "b1", "Mine", act)));
  good(changeArtists((s, act) => askApproval(s, { id: null, seen: 0, bookingId: "b1", title: "Photo", type: "Photo", link: "https://example.com/p", use: { channels: ["Website"], territory: "World", from: null, until: null } }, act)));
  startCase({ typeId: "partner", scope: "s2-demo", party: "Demo", contact: "", ownerId: ANA });
  await tick(2000);
  expect(puts).toEqual([]);
  const id = book("Oda");
  good(changeArtists((s, act) => askApproval(s, { id: null, seen: 0, bookingId: id, title: "Photo", type: "Photo", link: "https://example.com/p", use: { channels: ["Website"], territory: "World", from: null, until: null } }, act)));
  startCase({ typeId: "partner", scope: LIS, party: "Quay", contact: "", ownerId: ANA });
  await tick(2000);
  expect(puts.map((p) => p.map((e) => e.kind))).toEqual([["booking"], ["approval"], ["case"]]);
  resetArtists(); resetCases();
  expect([getArtists().bookings.length, getArtists().bookings[0].notes, getCases().some((c) => c.party === "Quay")]).toEqual([SAMPLE_ARTISTS.bookings.length + 1, [], true]);
});

it("sends two sets that change places in one request", async () => {
  await begin();
  const one = offered("Oda"), two = offered("Uma");
  good(changeArtists((s, act) => { const b = s.bookings.find((x) => x.id === two)!; return addNote({ ...s, bookings: s.bookings.map((x) => (x === b ? { ...b, slot: { ...slot, start: "2027-03-13T22:00", end: "2027-03-13T23:00" } } : x)) }, two, "Later", act); }));
  for (const id of [one, two]) good(changeArtistsAndCases((s, cases, act) => agree(s, cases, id, 1, act)));
  await tick(2000); puts = [];
  good(changeArtists((s, act) => swapSets(s, one, two, act)));
  await tick(2000);
  expect(puts.map((p) => p.map((e) => e.record.id).toSorted())).toEqual([[one, two].toSorted()]);
  expect([booking(one).slot.start, booking(two).slot.start]).toEqual(["2027-03-13T22:00", "2027-03-13T20:00"]);
});

it("saves an agreed offer with its case, and keeps neither when somebody was faster", async () => {
  await begin();
  const id = offered("Oda"), other = offered("Uma");
  await tick(2000); puts = [];
  good(changeArtistsAndCases((s, cases, act) => agree(s, cases, id, 1, act)));
  await tick(2000);
  expect(puts.map((p) => p.map((e) => e.kind).toSorted())).toEqual([["booking", "case"]]);
  expect(db.get(`case:${booking(id).caseId!}`)?.version).toBe(1);
  // Two old records go one by one, so a quarrel about one does not undo the other.
  puts = []; good(changeArtistsAndCases((s, cases, act) => endBooking(s, cases, id, "Ill", act))); await tick(2000);
  expect(puts.map((p) => p.length)).toEqual([1, 1]);
  theirs(`booking:${other}`, { agency: "Theirs" });
  good(changeArtists((s, act) => { const b = s.bookings.find((x) => x.id === other)!; return addNote({ ...s, bookings: s.bookings.map((x) => (x === b ? { ...b, slot: { ...slot, stage: "Garden" } } : x)) }, other, "Moved", act); }));
  good(changeArtistsAndCases((s, cases, act) => agree(s, cases, other, 1, act)));
  await tick(2000);
  expect([booking(other).agency, booking(other).caseId, getCases().some((c) => c.party === "Uma")]).toEqual(["Theirs", null, false]);
  expect(noticeNow()).toMatch(/Somebody else changed The booking of Uma/);
});

function bought() {
  good(changePurchasing((s) => saveVendor(s, { ...emptyVendor(), name: "Low Tide Sound" })));
  const v = last(getPurchasing().vendors).id;
  good(changePurchasing((s, act) => savePurchase(s, null, { scope: LIS, title: "Speakers", kind: "goods", department: "Production", ownerId: ANA, approverId: ANA, site: "", needBy: "2027-03-01", budget: 2000, link: "", lines: [{ id: "l1", item: "Speaker", quantity: 10, unit: "piece", spec: "", criteria: "" }] }, act)));
  const r = last(getPurchasing().purchases).id;
  good(changePurchasing((s, act) => submitPurchase(s, r, act))); good(changePurchasing((s, act) => decidePurchase(s, r, 1, 2000, true, "", act))); good(changePurchasing((s, act) => invite(s, r, [v], "2027-01-10", TODAY, act)));
  good(changePurchasing((s, act) => sendQuote(s, r, v, 0, { currency: "EUR", freight: 0, taxIncluded: false, taxRate: 0, leadDays: 5, validUntil: "2027-02-01", terms: "", note: "", link: "", lines: [{ lineId: "l1", quantity: 10, price: 100 }] }, act), PARTY));
  return { v, r };
}
it("saves a chosen quote with its order, and takes both back when the database refuses", async () => {
  await begin();
  const { v, r } = bought();
  await tick(2000); puts = [];
  const choose = () => good(changePurchasing((s, act) => award(s, r, { vendorId: v, quoteN: 1, quantities: { l1: 10 }, freight: 0, reason: "Best" }, TODAY, act)));
  refuse = 422; choose(); await tick(2000); refuse = 0;
  expect([noticeNow(), getPurchasing().orders.some((o) => o.purchaseId === r)]).toEqual([expect.stringMatching(/was not saved\. Not here\./), false]);
  await tick(40_000);
  choose(); await tick(2000);
  expect(last(puts).map((e) => e.kind).toSorted()).toEqual(["order", "purchase"]);
  expect(db.get(`order:${last(getPurchasing().orders).id}`)?.version).toBe(1);
});

it("waits without a network, and sends the booking and its case later as one", async () => {
  await begin(); const id = offered("Oda"); await tick(2000); puts = [];
  offline = true; good(changeArtistsAndCases((s, cases, act) => agree(s, cases, id, 1, act))); await tick(2000);
  expect(noticeNow()).toMatch(/keeps trying/);
  offline = false; await tick(40_000);
  expect([puts.map((p) => p.length), noticeNow()]).toEqual([[2], ""]);
});

it("shows more or less when somebody's rights change, and knows when prices are hidden", async () => {
  await begin(); const { v, r } = bought();
  good(changePurchasing((s, act) => award(s, r, { vendorId: v, quoteN: 1, quantities: { l1: 10 }, freight: 0, reason: "Best" }, TODAY, act)));
  await tick(2000);
  const o = last(getPurchasing().orders), key = `order:${o.id}`, saved = db.get(key)!;
  const line = { ...o.versions[0].lines[0], price: 0 }, got = { id: "c1", note: "DN", carrier: "", link: "", remark: "", by: ANA, at: o.versions[0].at, lines: [{ lineId: "l1", accepted: 10, damaged: 0, rejected: 0 }] };
  db.set(key, { ...saved, record: { ...o, hidden: "money", versions: [{ ...o.versions[0], lines: [line] }], receipts: [got] } } as SavedBusiness);
  await tick(40_000);
  const mine = getPurchasing().orders.find((x) => x.id === o.id) as Order;
  expect([mine.hidden, orderStatus(mine)]).toEqual(["money", "received"]);
  expect(vendorById(getPurchasing(), "v99").name).toBe("Unknown supplier");
});

it("leaves the device at sign-out, and keeps what was not sent for the same person", async () => {
  await begin(); const id = book("Oda"); await tick(2000);
  offline = true; const unsent = book("Uma"); await tick(2000); stop(); forgetBusiness();
  expect([!!booking(id), !!booking(unsent)]).toEqual([false, true]);
  offline = false; await begin(BEN); db.delete(`booking:${id}`); await tick(40_000);
  expect(booking(unsent)).toBeUndefined();
  await begin(ANA); await tick(40_000);
  expect(db.get(`booking:${unsent}`)?.version).toBe(1);
});

it("does not let anybody change what was sent, or write under another name", () => {
  signInAs(person(ANA));
  const id = offered("Oda"), b = booking(id);
  startCase({ typeId: "crew", scope: LIS, party: "Test Crew", contact: "", ownerId: ANA });
  const made: Case = last(getCases());
  const item = { ...made.items[0], revisions: [{ n: 1, by: ANA, at: b.history[0].at, text: "Offer", link: "", decisions: [] }] }, c = { ...made, items: [item, ...made.items.slice(1)] };
  expect(whyNotSaved("booking", b, { ...b, offers: [{ ...b.offers[0], terms: { ...terms, fee: 1 } }] }, ANA)).toBe(FIXED);
  expect(whyNotSaved("booking", b, { ...b, dealN: 7 }, ANA)).toBe("These terms are not agreed.");
  expect(whyNotSaved("booking", { ...b, dealN: 1 }, { ...b, dealN: null }, ANA)).toBe(FIXED);
  expect(whyNotSaved("booking", b, { ...b, notes: [{ id: "n1", by: BEN, at: "", text: "x" }] }, ANA)).toBe(NAME);
  expect(whyNotSaved("case", c, { ...c, items: [{ ...item, revisions: [] }, ...c.items.slice(1)] }, ANA)).toBe(FIXED);
  expect(whyNotSaved("case", c, { ...c, items: [{ ...item, revisions: [{ ...item.revisions[0], decisions: [{ kind: "accepted", by: BEN, at: "", note: "" }] }] }, ...c.items.slice(1)] }, ANA)).toBe(NAME);
  expect(whyNotSaved("case", c, { ...c, history: [] }, ANA)).toBe(FIXED);
  expect(whyNotSaved("case", null, c, ANA)).toBe("");
});

it("says in the screen that new purchases are shared", async () => {
  vi.useRealTimers();
  globalThis.fetch = async (to) => Response.json(String(to) === "/api/me" ? person(ANA) : []);
  render(<WorkspaceProvider><PurchasesScreen /></WorkspaceProvider>);
  expect(await screen.findByText(/Purchases and suppliers that you add are shared/)).toBeTruthy();
});

it("accepts package 3 records, and keeps what was decided", () => {
  const act = { by: ANA, at: "2026-12-23T10:00:00.000Z" }, get = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
  const S = SAMPLE_PURCHASING, o = S.orders[0], bill = o.invoices.find((i) => !i.credits.length)!;
  const asked = get(askChange(S, "r1", "v1", 1, "Add cables", "2026-12-30", "2026-12-23", act)).purchases[0];
  const order = get(correctInvoice(S, o.id, bill.id, { ...bill, number: "OTHER" }, "Wrong number", act)).orders[0];
  const vendor = get(decideVendor(get(reviewDocument(S, "v3", S.vendors[2].documents[0].id, true, "", act)), "v3", true, "", act)).vendors[2];
  const input = (kind: string, record: object, letter: string) => JSON.parse(JSON.stringify({ kind, version: 1, record: { ...record, id: `${letter}abcdef` } }));
  const finished = { ...order, purchaseId: "rabcdef", code: "PO-ABCDEF", receipts: [{ ...order.receipts[0], day: "2026-12-22", checkedBy: ANA }] };
  expect([input("vendor", vendor, "v"), input("purchase", { ...asked, code: "R-ABCDEF", codes: { l1: "venue" } }, "r"), input("order", finished, "o")].map((x) => isBusinessInput(x))).toEqual([true, true, true]);
  expect([whyNotSaved("vendor", S.vendors[2], vendor, ANA), whyNotSaved("purchase", S.purchases[0], asked, ANA), whyNotSaved("order", o, order, ANA)]).toEqual(["", "", ""]);
  // Nobody signs for somebody else, and a decision is not taken back.
  expect([whyNotSaved("vendor", S.vendors[2], vendor, BEN), whyNotSaved("order", o, order, BEN)]).toEqual([NAME, NAME]);
  expect([whyNotSaved("vendor", vendor, S.vendors[2], ANA), whyNotSaved("order", order, { ...order, invoices: o.invoices }, ANA)]).toEqual([FIXED, FIXED]);
});
