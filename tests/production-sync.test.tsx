import { EMPTY_CREATIVE } from "@/data/creative";
import { EMPTY_MEDIA } from "@/data/media";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { EMPTY_AUDIENCE } from "@/data/audience";
import { EMPTY_COMMERCIAL } from "@/data/commercial-sample";
import { EMPTY_MARKETING } from "@/data/marketing";
import { EMPTY_PRESS } from "@/data/press";
import { EMPTY_SERVICE } from "@/data/service";
import type { Growth } from "@/data/shared-growth";
import { resetArtists } from "@/data/artists-store";
import { forgetBusiness, syncBusiness } from "@/data/business-sync";
import { PARTY, SAMPLE_CASES } from "@/data/cases";
import { getCases, resetCases } from "@/data/cases-store";
import { addSlot, answerOffer, apply, book, makeOffer, moveTo, newVacancy, saveVacancy, SAMPLE_HIRING } from "@/data/hiring";
import { signInAs, type Me } from "@/data/me";
import { isSharedId } from "@/data/numbering";
import { addPerson, changePerson, newPerson, setPlace } from "@/data/people";
import { changeBoth, changeHiring, changePeople, getAllHiring, getHiring, getPeople, keepProfile, resetPeople, usePeople } from "@/data/people-store";
import { forgetPeople, syncPeople } from "@/data/people-sync";
import { handOver, lastRelease, openIncident, release, removeBlock, saveBlock, takeOver, timetable } from "@/data/production";
import { SAMPLE_PRODUCTION } from "@/data/production-sample";
import { changeProduction, getProduction, resetProduction, useProduction } from "@/data/production-store";
import { resetPurchasing } from "@/data/purchases-store";
import { SAMPLE_PURCHASING } from "@/data/purchases";
import { saveDeadline } from "@/data/readiness";
import { EMPTY_FINANCE } from "@/data/finance";
import { EMPTY_MERCHANDISE } from "@/data/merchandise";
import { EMPTY_WEBSITE } from "@/data/website";
import { EMPTY_PORTAL } from "@/data/portal-sample";
import { resetSetup } from "@/data/setup-store";
import { businessEntries, isBusinessInput, toBusinessInput, whyNotSaved, type BusinessInput, type SavedBusiness } from "@/data/shared-business";
import { isPersonCard, type PersonCard, type SavedPerson } from "@/data/shared-people";
import { saveDeal, emptyDeal } from "@/data/site";

const NO_GROWTH: Growth = { commercial: EMPTY_COMMERCIAL, consent: { contacts: [], wordings: [] }, marketing: EMPTY_MARKETING, audience: EMPTY_AUDIENCE, press: EMPTY_PRESS, service: EMPTY_SERVICE, finance: EMPTY_FINANCE, merchandise: EMPTY_MERCHANDISE, website: EMPTY_WEBSITE, portal: EMPTY_PORTAL, creative: EMPTY_CREATIVE, media: EMPTY_MEDIA };
const LIS = "s2-e03", ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222", TODAY = "2026-12-30";
const person = (id: string): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: LIS, name: "Lis Be Freaks", role: "full" }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] });
let db: Map<string, SavedBusiness>, cards: Map<string, SavedPerson>, puts: BusinessInput[][], cardPuts: PersonCard[], refuse: number, offline: boolean, who: string, stops: (() => void)[];
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const stop = () => { stops.forEach((x) => x()); stops = []; };
const begin = async (id = ANA) => { stop(); who = id; signInAs(person(id)); keepProfile(person(id)); stops = [syncBusiness(id), syncPeople(id)]; await tick(); };
const good = (problem: string) => expect(problem).toBe("");
const last = <T,>(list: T[]) => list.at(-1)!;
const block = (title: string, id = "") => good(changeProduction((s) => saveBlock(s, { id, scope: LIS, kind: "build", stage: "Main", title, start: "2027-03-12T08:00", end: "2027-03-12T16:00", zone: "Europe/Lisbon", ownerId: ANA, equipment: "" })));
const sent = () => puts.flat().map((e) => e.kind);

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) });
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetSetup(); resetCases(); resetArtists(); resetPurchasing(); resetProduction(); resetPeople();
  globalThis.fetch = async () => Response.json([]);
  syncBusiness("nobody")(); syncPeople("nobody")();
  db = new Map(); cards = new Map(); puts = []; cardPuts = []; refuse = 0; offline = false; stops = [];
  globalThis.fetch = async (to, init) => {
    if (offline) throw new Error("offline");
    const put = init?.method === "PUT", body = put ? JSON.parse(String(init!.body)) : null;
    if (String(to) === "/api/profiles") {
      if (!put) return Response.json([...cards.values()]);
      expect(isPersonCard(body), JSON.stringify(body)).toBe(true);
      cardPuts.push(body);
      const old = cards.get(body.record.id);
      if ((old?.version ?? 0) !== body.version) return Response.json({}, { status: 409 });
      cards.set(body.record.id, { id: body.record.id, version: body.version + 1, record: body.record });
      return Response.json({ versions: { [body.record.id]: body.version + 1 } });
    }
    expect(String(to)).toBe("/api/business");
    if (!put) return Response.json([...db.values()].filter((x) => !("removed" in x.record)));
    const all = body as BusinessInput[], versions: Record<string, number> = {};
    puts.push(all);
    for (const e of all) expect(isBusinessInput(e), JSON.stringify(e)).toBe(true);
    if (refuse) return Response.json({ error: "Not here." }, { status: refuse });
    for (const e of all) {
      const old = db.get(`${e.kind}:${e.record.id as string}`);
      if (e.kind !== "release" && (old?.version ?? 0) !== e.version) return Response.json({}, { status: 409 });
      expect(whyNotSaved(e.kind, old?.record ?? null, e.record, who)).toBe("");
    }
    for (const e of all) { const id = `${e.kind}:${e.record.id as string}`; db.set(id, { id, kind: e.kind, version: e.version + 1, record: e.record } as unknown as SavedBusiness); versions[id] = e.version + 1; }
    return Response.json({ versions });
  };
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); });

it("accepts everything the screens make, and refuses other fields, days and people", () => {
  const LETTERS = "abcdefghjkmnpqrstuvwxyz", real = (id: string) => (/^[a-z]\d+$/.test(id) ? `${id[0]}abcd${LETTERS[Math.floor(Number(id.slice(1)) / 23)]}${LETTERS[Number(id.slice(1)) % 23]}` : id);
  const all = businessEntries({ growth: NO_GROWTH, cases: SAMPLE_CASES, artists: SAMPLE_ARTISTS, purchasing: SAMPLE_PURCHASING, production: SAMPLE_PRODUCTION, hiring: SAMPLE_HIRING }).map((e) => {
    const text = JSON.stringify(toBusinessInput(e, 0)).replace(/"([a-z]\d+)"(?!:)/g, (_m, x: string) => `"${real(x)}"`);
    const r = JSON.parse(text) as BusinessInput, x = r.record as Record<string, string | null>;
    // Entries inside a record count on from 1, and only real people hold control.
    if (x.code) x.code = x.code.replace(/-.*/, `-${x.id!.slice(1).toUpperCase()}`);
    if (r.kind === "handover") { x.from = x.from && ANA; x.to = BEN; }
    if (r.kind === "deadline") x.id = `d-${x.gate}-${x.scope}`;
    if (r.kind === "map") x.id = `m-${x.scope}`;
    return r;
  });
  const site = all.filter((e) => !["case", "booking", "approval", "output", "cue", "vendor", "purchase", "order"].includes(e.kind));
  expect(new Set(site.map((e) => e.kind)).size).toBeGreaterThan(18);
  expect(site.filter((e) => !isBusinessInput(e)).map((e) => JSON.stringify(e))).toEqual([]);
  const one = (kind: string) => JSON.parse(JSON.stringify(site.find((e) => e.kind === kind)!)) as BusinessInput;
  const bad = [["block", { more: 1 }], ["block", { kind: "party" }], ["handover", { to: "production-lead" }], ["requirement", { evidence: [{ n: 1, link: "javascript:alert(1)", until: null, by: ANA, at: "2026-12-30T10:00:00Z", review: null }] }], ["deal", { share: 101 }], ["application", { stage: "boss" }], ["shift", { start: "" }]] as const;
  for (const [kind, change] of bad) { const e = one(kind); expect(isBusinessInput({ ...e, record: { ...e.record, ...change } }), `${kind} ${Object.keys(change)[0]}`).toBe(false); }
});

it("keeps what was released, sent or said, and the names under it", () => {
  signInAs(person(ANA));
  const act = { by: ANA, at: "2026-12-30T10:00:00.000Z" }, theirs = { ...act, by: BEN };
  const r = { id: "rabcdef", scope: LIS, n: 1, ...act, note: "", items: [], changes: [], acks: [] };
  expect([whyNotSaved("release", null, { ...r, by: BEN }, ANA), whyNotSaved("release", r, { ...r, note: "New" }, ANA), whyNotSaved("release", r, { ...r, acks: [theirs] }, ANA), whyNotSaved("release", r, { ...r, acks: [act] }, ANA)].map(Boolean)).toEqual([true, true, true, false]);
  const i = { id: "iabcdef", code: "I-ABCDEF", scope: LIS, title: "Rain", stage: "", seen: "2026-12-30T11:00", zone: "Europe/Lisbon", by: ANA, ownerId: ANA, updates: [{ ...act, text: "Wet" }], closed: null };
  expect([whyNotSaved("incident", i, { ...i, updates: [] }, ANA), whyNotSaved("incident", i, { ...i, updates: [...i.updates, { ...theirs, text: "Dry" }] }, ANA), whyNotSaved("incident", i, { ...i, updates: [...i.updates, { ...act, text: "Dry" }] }, ANA)].map(Boolean)).toEqual([true, true, false]);
  const h = { shiftId: "tabcdef", caseId: "cabcdef", version: 1, start: "a", end: "b", pause: 0, expenses: 0, receipt: "", note: "", state: "approved", reason: "", ...act };
  expect(whyNotSaved("hours", h, { ...h, end: "c", version: 2, state: "submitted" }, ANA)).toMatch(/Return them first/);
  expect(whyNotSaved("hours", h, { ...h, state: "returned", reason: "Wrong" }, BEN)).toBe("");
  const n = { id: "nabcdef", organisationId: "oabcdef", name: "Kim", role: "", version: 1, state: "approved", note: "", zoneIds: ["zabcdef"] };
  expect(whyNotSaved("nomination", n, { ...n, name: "Lee" }, ANA)).toMatch(/new review/);
});

function Timetable() { const s = useProduction(); return <p>{s.blocks.filter((b) => b.scope === LIS).map((b) => b.title).join(", ")}</p>; }
it("shares records, and lets the samples of that event step aside", async () => {
  await begin();
  render(<Timetable />);
  expect(screen.getByText(/Main stage build/)).toBeTruthy();
  block("Our build"); await tick(1000);
  expect(sent()).toEqual(["block"]);
  expect(screen.getByText("Our build")).toBeTruthy();
  const { id } = getProduction().blocks.find((b) => b.title === "Our build")!;
  expect(isSharedId(id)).toBe(true);
  // Releases count from the shared records and not from the samples.
  good(changeProduction((s, act) => { const x = release(s, LIS, timetable(s, { bookings: [], approvals: [], outputs: [], cues: [] }, [], TODAY, LIS), 0, "", act); if (typeof x !== "string") expect(lastRelease(x, LIS)!.items.map((i) => i.title)).toEqual(["Our build"]); return x; }));
  await tick(1000);
  expect(last(puts)[0].record).toMatchObject({ n: 1 });
  // The samples are only hidden, so signing out brings them back and takes the shared records away.
  stop(); forgetBusiness(); signInAs(null); cleanup(); render(<Timetable />);
  expect(screen.getByText(/Main stage build/).textContent).not.toMatch(/Our build/);
});

it("deletes for everybody, and tells whoever still writes", async () => {
  await begin();
  block("One"); await tick(1000);
  const { id } = last(getProduction().blocks);
  good(changeProduction((s) => removeBlock(s, id)));
  render(<Timetable />);
  expect(screen.queryByText("One")).toBeNull();
  await tick(1000);
  expect(last(puts)[0].record).toMatchObject({ id, removed: { by: ANA } });
  expect(getProduction().blocks.some((b) => b.id === id)).toBe(false);
  good(changeProduction((s) => saveDeadline(s, { scope: LIS, gate: "doors", by: "2027-03-10", ownerId: ANA }))); await tick(1000);
  good(changeProduction((s) => saveDeadline(s, { scope: LIS, gate: "doors", by: "", ownerId: ANA }))); await tick(1000);
  expect(last(puts)[0].record).toMatchObject({ id: `d-doors-${LIS}`, removed: { by: ANA } });
  expect(getProduction().deadlines?.some((d) => d.id)).toBe(false);
});

it("sees a confirmation that came in the same moment", async () => {
  await begin();
  block("Build"); await tick(1000);
  good(changeProduction((s, act) => release(s, LIS, timetable(s, { bookings: [], approvals: [], outputs: [], cues: [] }, [], TODAY, LIS), 0, "", { ...act, at: "2026-12-30T09:00:00.000Z" }))); await tick(1000);
  const r = last(getProduction().releases), key = `release:${r.id}`, saved = db.get(key)!;
  good(changeProduction((s, act) => ({ ...s, releases: s.releases.map((x) => (x.id === r.id ? { ...x, acks: [...x.acks, act] } : x)) })));
  const real = globalThis.fetch;
  globalThis.fetch = async (to, init) => { const answer = await real(to, init); if (init?.method === "PUT") { const mine = db.get(key)!; db.set(key, { ...mine, record: { ...(mine.record as object), acks: [{ by: BEN, at: "2026-12-30T11:00:00.000Z" }, ...(mine.record as typeof r).acks] } } as unknown as SavedBusiness); } return answer; };
  await tick(1000);
  expect(saved.version).toBe(1);
  expect(last(getProduction().releases).acks.map((a) => a.by)).toEqual([BEN, ANA]);
});

it("takes control together with the open incidents", async () => {
  await begin();
  block("Build");
  good(changeProduction((s, act) => handOver(s, LIS, ANA, "", act))); await tick(1000);
  good(changeProduction((s, act) => openIncident(s, { scope: LIS, title: "Rain", stage: "", seen: "2026-12-30T11:00", zone: "Europe/Lisbon", ownerId: ANA, text: "Wet floor" } as never, act))); await tick(1000);
  good(changeProduction((s, act) => handOver(s, LIS, BEN, "Watch the rain", act))); await tick(1000);
  const h = last(getProduction().handovers);
  expect(h).toMatchObject({ from: ANA, to: BEN, taken: null });
  stop(); forgetBusiness(); await begin(BEN); puts = [];
  await tick(1000);
  good(changeProduction((s, act) => takeOver(s, h.id, act))); await tick(1000);
  expect(puts.map((p) => p.map((e) => e.kind).sort())).toEqual([["handover", "incident"]]);
  // A refused handover leaves nothing behind that looks like control.
  good(changeProduction((s, act) => handOver(s, LIS, ANA, "Bye", act))); refuse = 422; await tick(1000);
  expect(noticeNow()).toBe("The handover was not saved. Not here.");
  expect(getProduction().handovers.filter((x) => isSharedId(x.id)).every((x) => x.taken)).toBe(true);
});

it("saves an application with its person, and an accepted offer with its case", async () => {
  await begin();
  good(changeHiring((h) => saveVacancy(h, { ...newVacancy(h, LIS, ANA), title: "Rigger", description: "Rig", start: "2027-03-12", end: "2027-03-14", closes: "2027-03-01", fee: 210, state: "open" }))); await tick(1000);
  const v = last(getHiring().vacancies);
  // The email of a sample person makes a new, real one.
  const email = SAMPLE_HIRING.candidates[0].email;
  good(changeHiring((h, act) => apply(h, { vacancyId: v.id, name: "Kim Vale", email, phone: "", availability: "All", experience: "", portfolio: "", answers: [] }, TODAY, act))); puts = []; await tick(1000);
  expect(puts.map((p) => p.map((e) => e.kind).sort())).toEqual([["application", "candidate"]]);
  const a = last(getHiring().applications).id, step = (f: Parameters<typeof changeHiring>[0]) => good(changeHiring(f));
  step((h, act) => moveTo(h, a, "interview", act)); step((h, act) => addSlot(h, v.id, "2027-01-10T10:00:00.000Z", act)); await tick(1000);
  puts = []; step((h, act) => book(h, a, last(h.slots).id, act)); await tick(1000);
  expect(puts.map((p) => p.map((e) => e.kind).sort())).toEqual([["application", "slot"]]);
  step((h, act) => moveTo(h, a, "selected", act)); step((h, act) => makeOffer(h, a, { start: "2027-03-12", end: "2027-03-14", fee: 220, per: "day", terms: "30 days" }, act)); await tick(1000);
  puts = []; good(changeBoth((h, c, act) => answerOffer(h, c, a, 1, "accepted", "", act), PARTY)); await tick(1000);
  expect(puts[0].map((e) => e.kind)).toEqual(expect.arrayContaining(["application", "case"]));
  const { caseId } = last(getAllHiring().applications);
  expect(getCases().find((c) => c.id === caseId)?.ownerId).toBe(ANA);
});

it("keeps samples out of real records", async () => {
  await begin();
  expect(changeProduction((s) => saveDeal(s, { ...emptyDeal(LIS, SAMPLE_PURCHASING.vendors[0].id), sells: "Food" }))).toMatch(/sample supplier/);
  block("Sample build", SAMPLE_PRODUCTION.blocks[0].id); await tick(1000);
  expect(puts).toEqual([]);
});

function Names() { return <p>{usePeople().filter((p) => p.places.some((x) => x.scope === "company")).map((p) => p.name).join(", ")}</p>; }
it("shares cards and the chart, and only what somebody lets others see", async () => {
  const card = (id: string, name: string, more = {}) => ({ id, version: 0, record: { ...newPerson(id), name, ...more } });
  cards.set(ANA, card(ANA, "Ana")); cards.set(BEN, card(BEN, "Ben", { zone: "Europe/Lisbon" }));
  await begin();
  render(<Names />);
  expect(screen.getByText(/Production lead/)).toBeTruthy();
  expect(getPeople().find((p) => p.id === BEN)?.zone).toBe("Europe/Lisbon");
  expect(changePeople((all) => setPlace(all, BEN, { scope: "company", managerId: "director", assistant: false }))).toMatch(/sample card/);
  good(changePeople((all) => setPlace(all, BEN, { scope: "company", managerId: null, assistant: false })));
  good(changePeople((all) => addPerson(all, { ...newPerson("33333333-3333-4333-8333-333333333333"), name: "Rigger", vacant: true }, { scope: "company", managerId: BEN, assistant: false })));
  await tick(1500);
  expect(cardPuts.map((c) => c.record.name)).toEqual(["Ben", "Rigger"]);
  expect(screen.getByText("Ben, Rigger")).toBeTruthy();
  good(changePeople((all) => changePerson(all, ANA, { email: "ana@fon.test", shareEmail: true }))); await tick(1500);
  expect(cards.get(ANA)).toMatchObject({ version: 1, record: { email: "ana@fon.test", shareEmail: true } });
  // Ben takes something back. It leaves this browser with the next look.
  cards.set(BEN, { ...cards.get(BEN)!, version: 2, record: { ...cards.get(BEN)!.record, zone: "" } }); await tick(300_000);
  expect(getPeople().find((p) => p.id === BEN)?.zone).toBe("");
  stop(); forgetPeople(); signInAs(null);
  expect(getPeople().some((p) => p.id === BEN || p.id === ANA)).toBe(false);
  expect(isPersonCard({ version: 0, record: { ...newPerson(ANA), name: "Ana", photo: "https://x.test/a.jpg" } })).toBe(false);
});

it("keeps a profile that was filled in before cards were shared", async () => {
  signInAs(person(ANA)); keepProfile(person(ANA)); good(changePeople((all) => changePerson(all, ANA, { away: "2 to 6 January" }))); signInAs(null);
  cards.set(ANA, { id: ANA, version: 0, record: { ...newPerson(ANA), name: "Ana" } });
  await begin(); await tick(1500);
  expect(getPeople().find((p) => p.id === ANA)?.away).toBe("2 to 6 January");
  good(changePeople((all) => changePerson(all, ANA, { zone: "Europe/Lisbon" }))); await tick(1500);
  expect(cards.get(ANA)!.record).toMatchObject({ away: "2 to 6 January", zone: "Europe/Lisbon" });
});
