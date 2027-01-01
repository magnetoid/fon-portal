import { EMPTY_CREATIVE } from "@/data/creative";
import { SAMPLE_MEDIA } from "@/data/media-sample";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { addPause, blockAddress, endPause, linkOrder, merge } from "@/data/audience";
import { forgetBusiness, syncBusiness } from "@/data/business-sync";
import { PARTY } from "@/data/cases";
import { getCases, resetCases } from "@/data/cases-store";
import { accountOf, addProposal, CHECKS, claim, joinAccounts, reviewProposal, savePlacement, sendProposal, separateAccounts, win } from "@/data/commercial";
import { changeCommercial, changeCommercialAndCases, changeConsent, resetCommercial, useCommercial } from "@/data/commercial-store";
import { signUp, wordingOf } from "@/data/consent";
import { getGrowth, shownNow } from "@/data/growth-store";
import { emptyCampaign, importAds, moveStage, rule, saveCampaign, setModel, startMap } from "@/data/marketing";
import { saveAccount } from "@/data/marketing-more";
import { approveVoice, saveVoice } from "@/data/press";
import { changeAudience, changeMarketing, changeService, resetMarketing } from "@/data/marketing-store";
import { SAMPLE_AUDIENCE, SAMPLE_MARKETING, SAMPLE_PRESS, SAMPLE_SERVICE } from "@/data/marketing-sample";
import { SAMPLE_COMMERCIAL } from "@/data/commercial-sample";
import { SAMPLE_CONSENT } from "@/data/consent";
import { signInAs, type Me } from "@/data/me";
import { EMPTY_FINANCE } from "@/data/finance";
import { EMPTY_MERCHANDISE } from "@/data/merchandise";
import { SAMPLE_WEBSITE } from "@/data/website-sample";
import { EMPTY_PORTAL } from "@/data/portal-sample";
import { isCreativeKind } from "@/data/shared-creative";
import { isPortalKind } from "@/data/shared-portal";
import { isWebKind } from "@/data/shared-website";
import { isSharedId } from "@/data/numbering";
import { EMPTY_PRODUCTION } from "@/data/production-sample";
import { saveHours } from "@/data/service";
import { resetSetup } from "@/data/setup-store";
import { businessEntries, isBusinessInput, toBusiness, toBusinessInput, whyNotSaved, type BusinessInput, type SavedBusiness } from "@/data/shared-business";
import { GROWTH_KINDS, isGrowthKind, type Growth } from "@/data/shared-growth";
import { isMoneyKind } from "@/data/shared-money";

const LIS = "s2-e03", ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222", TODAY = "2026-12-30";
const person = (id: string): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: LIS, name: "Lis Be Freaks", role: "full" }, { id: "company", name: "Company", role: "full" }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] });
const SAMPLES: Growth = { commercial: SAMPLE_COMMERCIAL, consent: SAMPLE_CONSENT, marketing: SAMPLE_MARKETING, audience: SAMPLE_AUDIENCE, press: SAMPLE_PRESS, service: SAMPLE_SERVICE, finance: EMPTY_FINANCE, merchandise: EMPTY_MERCHANDISE, website: SAMPLE_WEBSITE, portal: EMPTY_PORTAL, creative: EMPTY_CREATIVE, media: JSON.parse(JSON.stringify(SAMPLE_MEDIA).replaceAll(/"data:image[^"]*"/g, '"https://example.com/small.png"')) as typeof SAMPLE_MEDIA };
let db: Map<string, SavedBusiness>, puts: BusinessInput[][], refuse: string, offline: boolean, who: string, stop: () => void;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const begin = async (id = ANA) => { stop(); who = id; signInAs(person(id)); stop = syncBusiness(id); await tick(); };
const good = (problem: string) => expect(problem).toBe("");
const last = <T,>(list: T[]) => list.at(-1)!;
const sent = () => puts.map((x) => x.map((e) => e.kind).sort().join("+"));
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) });
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetSetup(); resetCases(); resetCommercial(); resetMarketing();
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
      const old = db.get(`${e.kind}:${e.record.id as string}`), back = !!old && "removed" in old.record && e.version === 0;
      if (!back && (old?.version ?? 0) !== e.version) return Response.json({}, { status: 409 });
      expect(whyNotSaved(e.kind, back ? null : old?.record ?? null, e.record, who)).toBe("");
    }
    for (const e of all) { const id = `${e.kind}:${e.record.id as string}`, v = (db.get(id)?.version ?? 0) + 1; db.set(id, { id, kind: e.kind, version: v, record: e.record } as unknown as SavedBusiness); versions[id] = v; }
    return Response.json({ versions });
  };
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); });

const entries = (growth: Growth) => businessEntries({ cases: [], artists: { ...SAMPLE_ARTISTS, bookings: [], approvals: [], outputs: [], cues: [] }, purchasing: { vendors: [], purchases: [], orders: [] }, production: EMPTY_PRODUCTION, hiring: { vacancies: [], candidates: [], applications: [], slots: [], shifts: [], hours: [] }, growth });

it("accepts everything the screens make, and refuses other fields, links and people", () => {
  const LETTERS = "abcdefghjkmnpqrstuvwxyz", real = (id: string) => `${id[0]}abcd${LETTERS[Math.floor(Number(id.slice(1)) / 23)]}${LETTERS[Number(id.slice(1)) % 23]}`;
  const act = { by: ANA, at: "2026-12-30T10:00:00.000Z" }, ok = <T,>(x: T | string): T => { if (typeof x === "string") throw new Error(x); return x; };
  const [c1, c2] = SAMPLE_CONSENT.contacts, [a1, a2] = SAMPLE_COMMERCIAL.accounts;
  // The samples have none of these, so they are made here the way the screens make them.
  const more: Growth = {
    ...SAMPLES, commercial: ok(joinAccounts(SAMPLE_COMMERCIAL, a1.id, a2.id, "Same office", act)),
    audience: ok(blockAddress(ok(merge(SAMPLE_AUDIENCE, c1.id, c2.id, "Asked", act)), c1.id, "email", "Mailbox full", act)),
    press: approveVoice(ok(saveVoice(SAMPLE_PRESS, { id: "", title: "Short", text: "We dance.", why: "" }, act)), "v1", act),
    marketing: ok(rule(ok(setModel(ok(saveAccount(SAMPLE_MARKETING, { id: "", name: "FoN", channel: "Instagram", kind: "social", ownerId: ANA, formats: "", inboxId: ANA, covers: "", currency: "", zone: "" })), LIS, "even", 14, act)), LIS, "T-1", SAMPLE_MARKETING.promoters[0].id, "First", act)),
  };
  // The website goes through the same checks in website-sync.test.tsx.
  const all = entries(more).filter((e) => !isWebKind(e.kind) && !isPortalKind(e.kind)).map((e) => {
    const r = JSON.parse(JSON.stringify(toBusinessInput(e, 0)).replace(/"([a-z]\d+)"(?!:)/g, (_m, x: string) => `"${real(x)}"`)) as BusinessInput, x = r.record as Record<string, string>;
    if (r.kind === "mediashare" || r.kind === "mediaintake") x.code = `${r.kind === "mediashare" ? "SH" : "IN"}-${x.id.slice(1).toUpperCase()}`;
    if (r.kind === "opportunity") x.code = `S-${x.id.slice(1).toUpperCase()}`;
    if (r.kind === "ruling" || r.kind === "count" || r.kind === "favourite") x.id = "zabcdef";
    return r;
  });
  expect(all.filter((e) => !isBusinessInput(e)).map((e) => JSON.stringify(e))).toEqual([]);
  const seen = new Set(all.map((e) => e.kind));
  // Finance and merchandise go through the same checks in supabase/tests/access.test.ts, the last two in media-sync.test.tsx, and creative work in creative-sync.test.tsx.
  expect(GROWTH_KINDS.filter((k) => !isMoneyKind(k) && !isWebKind(k) && !isPortalKind(k) && !isCreativeKind(k) && !seen.has(k))).toEqual(["taskfile", "mediasearch"]);
  const one = (kind: string) => JSON.parse(JSON.stringify(all.find((e) => e.kind === kind)!)) as BusinessInput;
  for (const [kind, change] of [["company", { more: 1 }], ["contact", { key: "secret" }], ["page", { url: "javascript:alert(1)" }], ["placement", { state: "maybe" }], ["sheet", { rows: [{ id: "w1" }] }], ["desk", { from: 99 }], ["campaign", { ceiling: -1 }]] as const) { const e = one(kind); expect(isBusinessInput({ ...e, record: { ...e.record, ...change } }), kind).toBe(false); }
});

it("brings every record back as it was", () => {
  const all = entries(SAMPLES), back = toBusiness(JSON.parse(JSON.stringify(all)), SAMPLES).growth;
  const plain = (g: Growth) => JSON.parse(JSON.stringify({ ...g, marketing: { ...g.marketing, ads: g.marketing.ads.map((x) => JSON.stringify(Object.entries(x).sort())).sort() } }), (_k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "key").sort(([a], [b]) => a.localeCompare(b))) : v));
  expect(plain(back)).toEqual(plain(SAMPLES));
  expect(all.every((e) => isGrowthKind(e.kind))).toBe(true);
});

it("keeps what was agreed, consented and sent, and the names under it", () => {
  const act = { by: ANA, at: "2026-12-30T10:00:00.000Z" }, theirs = { ...act, by: BEN };
  const no = (kind: Parameters<typeof whyNotSaved>[0], a: object | null, b: object) => !!whyNotSaved(kind, a, b, ANA);
  const record = { id: "r1", channel: "email", granted: true, wording: 1, scope: LIS, source: "Form", at: act.at }, k = { id: "kabcdef", email: "a@b.test", phone: "", records: [record], interests: [] };
  expect([no("contact", k, { ...k, records: [{ ...record, granted: false }] }), no("contact", k, { ...k, records: [] }), no("contact", k, { ...k, email: "c@d.test" }), no("contact", k, { ...k, records: [record, { ...record, id: "r2", granted: false }] })]).toEqual([true, true, true, false]);
  const m = { id: "labcdef", n: 1, text: "Hi", tested: act, review: "asked", reviewed: null, stopped: "" };
  expect([no("message", m, { ...m, text: "Other" }), no("message", m, { ...m, review: "approved", reviewed: theirs }), no("message", m, { ...m, review: "approved" }), no("message", m, { ...m, review: "approved", reviewed: act })]).toEqual([true, true, true, false]);
  const proof = { n: 1, link: "https://a.test/", ...theirs, checked: null, answer: null, note: "" }, benefit = { id: "b1", placementId: "pabcdef", title: "Bar", quantity: 1, due: null, ownerId: ANA, proofs: [proof], waived: "" };
  const o = { id: "oabcdef", stage: "won", notes: [], decks: [], proposals: [], deal: { n: 1, ...act, caseId: "cabcdef", ended: "", payments: [], benefits: [benefit] } };
  const deal = (x: object, y: object = {}) => ({ ...o, deal: { ...o.deal, benefits: [{ ...benefit, ...y, proofs: [{ ...proof, ...x }] }] } });
  expect([no("opportunity", o, deal({ answer: "accepted" })), no("opportunity", o, deal({ checked: theirs })), no("opportunity", o, deal({}, { quantity: 2 })), no("opportunity", o, { ...o, deal: null }), no("opportunity", o, deal({ checked: act, answer: "accepted" }))]).toEqual([true, true, true, true, false]);
  const v = { id: "vabcdef", scope: LIS, lines: [], checked: null, closed: null, by: PARTY, at: act.at }, line = { from: "staff", text: "Hi", source: null, ...act };
  expect([no("conversation", v, { ...v, lines: [{ ...line, by: BEN }] }), no("conversation", v, { ...v, lines: [{ ...line, by: "assistant" }] }), no("conversation", v, { ...v, lines: [line, { ...line, from: "assistant", by: "assistant" }] })]).toEqual([true, true, false]);
});

function Companies() { const s = useCommercial(); return <p>{s.opportunities.filter((o) => o.scope === LIS).map((o) => accountOf(s, o).name).join(", ")}</p>; }
const open = (name: string) => good(changeCommercial((s, act) => claim(s, name, LIS, act)));

it("shares a company and its opportunity, and lets the samples of that event step aside", async () => {
  await begin();
  render(<Companies />);
  expect(screen.getByText(/Sunny Drinks/)).toBeTruthy();
  open("Tide Cola"); await tick(1000);
  expect(puts.flat().map((e) => e.kind)).toEqual(["company", "opportunity"]);
  expect(screen.getByText("Tide Cola")).toBeTruthy();
  const o = last(shownNow().commercial.opportunities);
  expect([isSharedId(o.id), o.code]).toEqual([true, `S-${o.id.slice(1).toUpperCase()}`]);
  stop(); forgetBusiness(); signInAs(null); cleanup(); render(<Companies />);
  expect(screen.getByText(/Sunny Drinks/).textContent).not.toMatch(/Tide/);
  cleanup(); await begin(BEN); render(<Companies />);
  expect(screen.getByText("Tide Cola")).toBeTruthy();
});

it("keeps an opportunity that was not sent, also when its company has left the device", async () => {
  await begin(); open("Tide Cola"); await tick(1000);
  offline = true;
  good(changeCommercial((s, act) => ({ ...s, opportunities: s.opportunities.map((o) => ({ ...o, next: `Call ${act.by.length}` })) }))); await tick(1000);
  stop(); forgetBusiness(); signInAs(null); render(<Companies />);
  expect(screen.getByText(/Sunny Drinks/)).toBeTruthy();
  offline = false; await begin(); await tick(2000);
  expect(([...db.values()].find((x) => x.kind === "opportunity")!.record as unknown as { next: string }).next).toBe("Call 36");
});

it("takes away a refused company with its opportunity, and says why", async () => {
  await begin(); refuse = "company";
  open("Tide Cola"); await tick(2000);
  expect(getGrowth().commercial.accounts.some((a) => a.name === "Tide Cola")).toBe(false);
  expect(getGrowth().commercial.opportunities.some((o) => isSharedId(o.id))).toBe(false);
  expect(noticeNow()).toBe("Tide Cola was not saved. Not here.");
});

it("saves a won deal together with its case, and joined companies in one step", async () => {
  await begin(); open("Tide Cola"); open("Tide"); await tick(1000);
  good(changeCommercial((s) => savePlacement(s, { id: "", scope: LIS, name: "Bar", site: "", total: 2 }, TODAY)));
  const id = shownNow().commercial.opportunities.find((o) => accountOf(shownNow().commercial, o).name === "Tide Cola")!.id;
  good(changeCommercial((s, act) => addProposal(s, id, 0, { link: "https://a.test/deck", lines: [{ placementId: last(s.placements).id, quantity: 1 }], cash: 50, contra: 0, inKind: 0, validUntil: null }, act)));
  good(changeCommercial((s, act) => reviewProposal(s, id, 1, true, CHECKS, "", act))); good(changeCommercial((s, act) => sendProposal(s, id, 1, "a@b.test", TODAY, act))); await tick(1500);
  puts = [];
  good(changeCommercialAndCases((s, cases, act) => win(s, cases, id, 1, { due: null, payments: [{ label: "All", amount: 50, when: "signed", due: null }] }, TODAY, act))); await tick(1500);
  expect(sent()).toEqual(["case+opportunity"]);
  expect(getCases().some((c) => c.party === "Tide Cola")).toBe(true);
  puts = [];
  const [keep, other] = ["Tide Cola", "Tide"].map((n) => shownNow().commercial.accounts.find((a) => a.name === n)!.id);
  good(changeCommercial((s, act) => joinAccounts(s, keep, other, "Same office", act))); await tick(1500);
  expect(sent()).toEqual(["company+company+join+opportunity"]);
  expect(shownNow().commercial.accounts.some((a) => a.id === other)).toBe(false);
  puts = [];
  good(changeCommercial((s, act) => separateAccounts(s, last(s.joins!).id, "Two offices", act))); await tick(1500);
  expect(sent()).toEqual(["company+company+join+opportunity"]);
  expect(shownNow().commercial.accounts.filter((a) => a.id === other).length).toBe(1);
  expect(noticeNow()).toBe("");
});

it("sends the sentence before the person who agreed, and never the key of their page", async () => {
  await begin();
  good(changeConsent((s, act) => { const x = signUp(s, { email: "new@b.test", phone: "", channels: ["email"], scope: LIS, source: "Counter" }, act); return typeof x === "string" ? x : { ...x, contacts: x.contacts.map((c) => (c.email === "new@b.test" ? { ...c, key: "secret" } : c)) }; }));
  await tick(1000);
  expect(puts.flat().map((e) => e.kind)).toEqual(["wording", "contact"]);
  expect(JSON.stringify(puts)).not.toMatch(/secret/);
  const id = last(shownNow().consent.contacts).id;
  good(changeAudience((s, act) => linkOrder(s, [{ scope: LIS, ref: "T-1" } as never], { scope: LIS, order: "T-1", contactId: id, holders: "", proof: "Showed it" }, act)));
  good(changeAudience((s, act) => addPause(s, { contactId: id, scope: LIS, until: null, reason: "Asked" }, TODAY, act))); await tick(1000);
  expect(puts.flat().find((e) => e.kind === "buyer")!.record).toMatchObject({ ended: "", order: "T-1" });
  good(changeAudience((s) => endPause(s, last(s.pauses).id))); await tick(1000);
  expect(last(puts)[0]).toMatchObject({ kind: "pause", record: { removed: { by: ANA } } });
  stop(); forgetBusiness(); signInAs(null);
  expect(["email", "sms", "whatsapp", "photo"].map((c) => wordingOf(shownNow().consent, c as "email").n)).toEqual([1, 1, 1, 1]);
});

it("shares the order of the map, figures of an ad, the rule and the opening hours", async () => {
  await begin();
  good(changeMarketing((s) => saveCampaign(s, { ...emptyCampaign(LIS, ANA), name: "Spring", objective: "Sell" })));
  good(changeMarketing((s) => startMap(s, LIS))); await tick(1000);
  const second = shownNow().marketing.stages.filter((x) => x.scope === LIS)[1];
  good(changeMarketing((s) => moveStage(s, second.id, -1))); await tick(1000);
  const campaignId = last(shownNow().marketing.campaigns).id, tags = { link: "https://a.test/", source: "a", medium: "b", campaign: "c", content: "d" };
  good(changeMarketing((s, act) => ({ ...s, placements: [...s.placements, { id: "pabcdef", scope: LIS, campaignId, kind: "ad", title: "Ad", channel: "Instagram", account: "", ref: null, caption: "", alt: "", landing: "", promoterId: "", code: "", when: null, zone: "Europe/Lisbon", tags, state: "live", result: null, adIds: [], variantOf: "", log: [{ text: "Added", ...act }] }] })));
  const report = "placement,date,spend,seen,clicks,results,currency\npabcdef,2026-12-28,5,10,1,,EUR\npabcdef,2026-12-29,6,,2,,EUR";
  good(changeMarketing((s, act) => importAds(s, LIS, "Report", report, TODAY, act))); good(changeMarketing((s, act) => setModel(s, LIS, "first", 20, act))); good(changeService((s) => saveHours(s, { from: 9, to: 17, contact: "Desk" }))); await tick(1500);
  expect(puts.flat().find((e) => e.kind === "report")!.record).toMatchObject({ id: "r-pabcdef", days: [{ spend: 5 }, { spend: 6, seen: null }] });
  expect(puts.flat().find((e) => e.kind === "model")!.record).toMatchObject({ id: `m-${LIS}-1`, rule: "first" });
  // Nothing goes out a second time.
  puts = []; await tick(40_000); expect(puts).toEqual([]);
  stop(); forgetBusiness(); signInAs(null); expect(shownNow().service.hours).toEqual(SAMPLE_SERVICE.hours);
  await begin(BEN);
  const { marketing, service } = shownNow();
  expect([marketing.stages.filter((x) => x.scope === LIS)[0].name, marketing.ads.filter((x) => x.scope === LIS).length, last(marketing.models).id, service.hours.from]).toEqual([second.name, 2, "first", 9]);
  expect(noticeNow()).toBe("");
});
