import { describe, expect, it } from "vitest";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { addPause, blockAddress, emptyJourney, emptyMessage, HAPPY, lastVersion, makeList, markTested, maybeSame, merge, messageProblem, peopleOf, rehearse, reviewMessage, saveJourney, saveMessage, target, undoMerge, wakeTime, type Orders } from "@/data/audience";
import { SAMPLE_CASES } from "@/data/cases";
import { EMPTY_CREATIVE, usesOf } from "@/data/creative";
import { SAMPLE_CONSENT, signUp, withdraw, type Consent } from "@/data/consent";
import { approveCommission, commissions, credits, creditTable, ordersOf, split } from "@/data/credit";
import type { Finance, Sale } from "@/data/finance";
import { SAMPLE_FINANCE } from "@/data/finance-sample";
import { clashes, emptyPlacement, figuresOf, fixTouch, importAds, importTiers, importTouches, issueLink, newVariant, placementOf, placementProblem, recordOutcome, removePage, rule, savePlacement, schedule, spentOn, tiersOf, type Marketing } from "@/data/marketing";
import { SAMPLE_AUDIENCE, SAMPLE_MARKETING, SAMPLE_PRESS, SAMPLE_SERVICE } from "@/data/marketing-sample";
import { EMPTY_MEDIA } from "@/data/media";
import { SAMPLE_MEDIA } from "@/data/media-sample";
import { ledgerState, obligations } from "@/data/obligations";
import { SAMPLE_COMMERCIAL } from "@/data/commercial-sample";
import { SAMPLE_HIRING } from "@/data/hiring";
import { SAMPLE_PRODUCTION } from "@/data/production-sample";
import { SAMPLE_PURCHASING } from "@/data/purchases";
import { addCoverage, addPitch, askReview, changeFact, confirmFact, editCoverage, families, issue, releaseProblem, saveRelease, toCorrect } from "@/data/press";
import { answerFor, ask, assign, checkOrder, queueOf, reply } from "@/data/service";
import { SAMPLE_SETTINGS } from "@/data/settings";

const E = "s2-e03";
const T = "2026-12-24";
const act = { by: "marketing-lead", at: `${T}T12:00:00.000Z` };
const NOBODY = { bookings: [], cases: [] };
const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const S = SAMPLE_MARKETING;
const sale = (ref: string, more: Partial<Sale> = {}): Sale => ({ scope: E, provider: "Shop", ref, kind: "sale", of: "", stream: "tickets", date: T, quantity: 1, gross: 100, discount: 0, tax: 0, fee: 0, currency: "EUR", ...more });
const touches = (rows: string[], orders: string[], s: Marketing = { ...S, touches: [] }) => ok(importTouches(s, E, "Shop", ["order,placement,date,via", ...rows].join("\n"), orders, act));

describe("attribution", () => {
  const s = touches(["A,p2,2026-12-18,link", "A,p1,2026-12-20,link"], ["A"]);
  const by = (id: "first" | "last" | "even", days = 30) => credits(s, [sale("A")], E, { id, days })[0].shares.map((x) => [x.placementId, x.value]);
  it("shares 100 by each rule and never changes the total", () => {
    expect([by("first"), by("last"), by("even")]).toEqual([[["p2", 100]], [["p1", 100]], [["p2", 50], ["p1", 50]]]);
    expect(by("first", 4)).toEqual([["p1", 100]]);
    expect(split(100, 3)).toEqual([33.34, 33.33, 33.33]);
  });
  it("keeps orders without a known step, and adds up to Finance", () => {
    const orders = ordersOf(SAMPLE_FINANCE.sales, E);
    for (const id of ["first", "last", "even"] as const) expect(creditTable(credits(S, SAMPLE_FINANCE.sales, E, { id, days: 30 })).reduce((n, r) => n + r.value, 0)).toBeCloseTo(orders.reduce((n, o) => n + o.value, 0));
    expect(creditTable(credits(s, [sale("B")], E, { id: "last", days: 30 }))).toEqual([{ placementId: "", currency: "EUR", orders: 1, value: 100 }]);
  });
  it("corrects a step with a reason and keeps the old one", () => {
    const id = s.touches[0].id;
    expect(typeof fixTouch(s, id, "p3", "", act)).toBe("string");
    expect(ok(fixTouch(s, id, "p3", "Wrong link in the export", act)).touches[0]).toMatchObject({ placementId: "p3", fixes: [{ from: "p2", to: "p3" }] });
  });
  it("adds the same steps once", () => {
    const again = importTouches(s, E, "Shop", "order,placement,date,via\nA,p2,2026-12-18,link", ["A"], act);
    expect(typeof again === "string" ? s.touches.length : again.touches.length).toBe(2);
  });
});

describe("commission", () => {
  const s = touches(["A,CASA10,2026-12-24,code"], ["A"]);
  const orders = [sale("A", { gross: 120 })];
  const back = [...orders, sale("A-R", { kind: "refund", of: "A", gross: 20, quantity: 0 })];
  const f = (x: Marketing, sales: Sale[]) => commissions(x, sales, E).list[0];
  it("pays 12 for 120 at 10%, and takes 2 back once after a refund of 20", () => {
    expect(f(s, orders)).toMatchObject({ earned: 12, back: 0, due: 12 });
    expect(f(s, back)).toMatchObject({ earned: 12, back: 2, due: 10 });
  });
  it("approves only the amount on the screen, and shows what to recover after a payment", () => {
    const m1 = s.promoters[0];
    expect(approveCommission(s, back, m1, "EUR", 12, act)).toBe("The amount has changed. Look at it again.");
    const approved = ok(approveCommission(s, orders, m1, "EUR", 12, act));
    const paid = { ...SAMPLE_FINANCE, sales: back, payments: [{ ...SAMPLE_FINANCE.payments[0], scope: E, key: "commission:m1:EUR", amount: 12, currency: "EUR", failed: null }] } as unknown as Finance;
    const src = { marketing: approved, episodes: [], purchasing: SAMPLE_PURCHASING, artists: SAMPLE_ARTISTS, cases: SAMPLE_CASES, hiring: SAMPLE_HIRING, commercial: SAMPLE_COMMERCIAL, production: SAMPLE_PRODUCTION };
    const o = obligations(paid, src, E, T).find((x) => x.key === "commission:m1:EUR")!;
    expect([o.amount, o.paid, o.open, ledgerState(o)]).toEqual([10, 12, -2, "recover"]);
  });
  it("lets a person decide between two equal claims", () => {
    const m2 = { ...s.promoters[0], id: "m2", name: "Second" };
    const two = { ...s, touches: [], promoters: [...s.promoters, m2], placements: [...s.placements, { ...placementOf(s, "p4")!, id: "p20", promoterId: "m2", code: "TWO" }] };
    const t = touches(["A,p4,2026-12-23,link", "A,p20,2026-12-23,link"], ["A"], two);
    expect(commissions(t, orders, E).disputed).toHaveLength(1);
    const decided = commissions(ok(rule(t, E, "A", "m2", "Wrote to the guest first", act)), orders, E);
    expect([decided.disputed.length, decided.list.find((c) => c.promoterId === "m2")!.due]).toEqual([0, 12]);
  });
  it("forgets a link older than seven days", () => {
    expect(commissions(touches(["A,p4,2026-12-18,link"], ["A"]), orders, E).list[0]?.due).toBe(12);
    expect(commissions(touches(["A,p4,2026-12-16,link"], ["A"]), orders, E).list[0]?.due ?? 0).toBe(0);
  });
});

describe("posts and links", () => {
  it("sees two events on one account, and does not try again while nobody is sure", () => {
    expect(clashes(S, placementOf(S, "p5")!).map((p) => p.id)).toEqual(["p6"]);
    const later = "2027-01-08T20:00:00.000Z";
    expect(recordOutcome(S, "p5", { outcome: "live", link: "https://example.com/x", reason: "" }, act.at, act)).toBe("The time of this post has not come yet.");
    const unsure = ok(recordOutcome(S, "p5", { outcome: "unsure", link: "", reason: "" }, later, act));
    expect(schedule(unsure, SAMPLE_MEDIA, "p5", "2027-01-10T18:00", NOBODY, later, act)).toBe("First check if the post is out.");
    const failed = ok(recordOutcome(unsure, "p5", { outcome: "failed", link: "", reason: "Signed out" }, later, act));
    const again = ok(schedule(failed, SAMPLE_MEDIA, "p5", "2027-01-10T18:00", NOBODY, later, act));
    expect([placementOf(again, "p6"), placementOf(again, "p5")!.tags]).toEqual([placementOf(S, "p6"), placementOf(S, "p5")!.tags]);
  });
  it("keeps an issued link, and a variant gets its own", () => {
    const p2 = placementOf(S, "p2")!;
    const changed = ok(savePlacement(S, { ...p2, title: "New title", landing: "https://example.com/other" }, act));
    expect(placementOf(changed, "p2")).toMatchObject({ title: "New title", landing: p2.landing, tags: p2.tags });
    const next = ok(newVariant(S, SAMPLE_MEDIA, "p2", act)).placements.at(-1)!;
    expect(next).toMatchObject({ variantOf: "p2", tags: null, state: "draft" });
    expect(p2.tags!.link).toContain("fon=p2");
    expect(removePage(S, S.pages[0].id)).toBe("Issued links lead to this page.");
  });
  it("refuses another event's page, a file that is gone, and an artist who is not public", () => {
    const p5 = placementOf(S, "p5")!;
    expect(placementProblem(S, SAMPLE_MEDIA, { ...p5, landing: "https://example.com/club" }, NOBODY, T)).toBe("This page belongs to another event.");
    expect(placementProblem(S, EMPTY_MEDIA, p5, NOBODY, T)).not.toBe("");
    const b = SAMPLE_ARTISTS.bookings.find((x) => x.scope === E)!;
    expect(placementProblem(S, SAMPLE_MEDIA, { ...p5, caption: `With ${b.artist}` }, { bookings: SAMPLE_ARTISTS.bookings, cases: SAMPLE_CASES }, T)).toContain("may not be named yet");
  });
  it("needs valid terms before a promoter gets a link", () => {
    const s = ok(savePlacement(S, { ...emptyPlacement(E, "Europe/Lisbon", "partner", "c1"), title: "Radio", promoterId: "m1", landing: "https://example.com/lisbon" }, act));
    expect(issueLink(s, SAMPLE_MEDIA, s.placements.at(-1)!.id, NOBODY, "2027-06-01", act)).toBe("Add a commission agreement that is valid today.");
  });
  it("shows where a file is used", () => {
    expect(usesOf("a4", SAMPLE_MEDIA, EMPTY_CREATIVE, [], [], S.placements).filter((x) => x.href.startsWith("/posts"))).toMatchObject([{ title: "Club teaser", out: true }]);
  });
});

describe("reports", () => {
  it("counts the same report once, and keeps a missing figure missing", () => {
    const text = "placement,date,spend,seen,clicks,results,currency\nAD-501,2026-12-17,40,5200,88,3,EUR";
    const again = importAds(S, E, "Again", text, T, act);
    expect(figuresOf(typeof again === "string" ? S : again, ["p2"])).toEqual(figuresOf(S, ["p2"]));
    expect(figuresOf(S, ["p2"])).toMatchObject({ spend: 125, results: 9 });
    const whole = ok(importAds(S, E, "Corrected", "placement,date,spend,seen,clicks,results,currency\np2,2026-12-17,70,9000,130,4,EUR", T, act));
    expect(figuresOf(whole, ["p2"])).toMatchObject({ spend: 130, results: 10 });
    expect(importAds(S, E, "Mixed", `${text}\np2,2026-12-17,70,9000,130,4,EUR`, T, act)).toMatch(/would count twice/);
    expect(importAds(S, E, "Pounds", "placement,date,spend,seen,clicks,results,currency\np2,2026-12-20,7,9,1,,GBP", T, act)).toMatch(/another currency/);
    expect(figuresOf(S, ["p3"]).results).toBeNull();
    expect(spentOn(S, S.campaigns[0])).toMatchObject({ spend: 160, over: false });
    expect(spentOn(S, { ...S.campaigns[0], ceiling: 100 }).over).toBe(true);
  });
  it("keeps the last good count when a new one cannot be read", () => {
    expect(typeof importTiers(S, E, "Shop", "type,paid,free,held,voided,refunded\nVIP,1,0,0,0,0", act)).toBe("string");
    expect(tiersOf(S, E).map((x) => [x.count?.paid, x.free, x.change])).toEqual([[65, 21, 25], [0, 360, 0]]);
  });
});

describe("audience", () => {
  const orders: Orders = [{ scope: E, ref: "T-1002", provider: "Sample Tickets", date: "2026-12-19", currency: "EUR", tickets: 25, sold: 750, refunded: 0, value: 750 }];
  const people = (c: Consent = SAMPLE_CONSENT, s = SAMPLE_AUDIENCE) => peopleOf(s, c, orders);
  const promo = { id: "", scope: E, purpose: "promo" as const, channel: "email" as const, skipBuyers: false };
  const fresh = { ...SAMPLE_AUDIENCE, runs: [], pauses: [] };
  it("asks again at the last moment", () => {
    const p = people().find((x) => !target(fresh, x, promo, T).reason)!;
    const left = ok(withdraw(SAMPLE_CONSENT, p.contacts[0].id, "email", "Unsubscribed", act));
    expect(target(fresh, people(left).find((x) => x.id === p.id)!, promo, T).reason).toBe("Left Email messages");
    expect(target(ok(blockAddress(fresh, p.contacts[0].id, "email", "bounced", act)), p, promo, T).reason).toMatch(/does not work/);
    expect(target(ok(addPause(fresh, { contactId: p.contacts[0].id, scope: E, until: null, reason: "Complaint" }, T, act)), p, promo, T).reason).toBe("Paused: Complaint");
  });
  it("sends information only to buyers, and news not to them if asked", () => {
    const buyer = people().find((p) => p.orders.length)!;
    expect(target(fresh, buyer, { ...promo, skipBuyers: true }, T).reason).not.toBe("");
    expect(target(fresh, buyer, { ...promo, purpose: "service" }, T).reason).toBe("");
    expect(target(fresh, people().find((p) => !p.orders.length)!, { ...promo, purpose: "service" }, T).reason).toBe("Has no ticket for this event");
  });
  it("joins two addresses only by hand, keeps their permissions, and can separate them", () => {
    const both = ok(signUp(SAMPLE_CONSENT, { email: "mira.second@example.com", phone: SAMPLE_CONSENT.contacts[0].phone || "+351910000001", channels: ["email"], scope: E, source: "Form" }, act));
    const last = both.contacts.at(-1)!;
    const first = both.contacts[0];
    expect(people(both, fresh).length).toBe(both.contacts.length);
    const joined = ok(merge(fresh, first.id, last.id, "Showed one passport", act));
    expect(people(both, joined).find((p) => p.id === first.id)!.contacts).toHaveLength(2);
    expect(maybeSame(joined, people(both, joined)).some(([a, b]) => [a.id, b.id].includes(last.id))).toBe(false);
    // Leaving with one address counts for the person.
    const left = ok(withdraw(both, last.id, "email", "Unsubscribed", { ...act, at: "2026-12-24T13:00:00.000Z" }));
    expect(target(joined, people(left, joined).find((p) => p.id === first.id)!, promo, T).reason).toBe("Left Email messages");
    expect(people(both, ok(undoMerge(joined, joined.merges[0].id, "Two people", act))).length).toBe(both.contacts.length);
  });
  it("reviews the version that was read, and makes one list", () => {
    expect(reviewMessage(SAMPLE_AUDIENCE, "l2", 0, true, "", act)).toBe("Version 1 is newer. Read that one.");
    const s = ok(reviewMessage(SAMPLE_AUDIENCE, "l2", 1, true, "", act));
    const edited = ok(saveMessage(s, { ...s.messages[1], text: "Other" }));
    expect(makeList(edited, people(), "l2", T, act)).toBe("The message is not approved yet.");
    const made = makeList(s, people(), "l2", T, act);
    if (typeof made !== "string") expect(typeof makeList(made, people(), "l2", T, act)).toBe("string");
  });
  it("refuses WhatsApp without an approved text", () => {
    const m = { ...emptyMessage(E, "marketing-lead"), name: "Hi", campaignId: "c1", segmentId: "s1", channel: "whatsapp" as const, text: "Hello" };
    const s = ok(saveMessage(SAMPLE_AUDIENCE, m));
    expect(markTested(s, "l3", act)).toBe("WhatsApp has not approved this text.");
    expect(messageProblem(s, { ...m, template: true })).toBe("");
  });
});

describe("journeys", () => {
  const v = lastVersion(SAMPLE_AUDIENCE.journeys[0]);
  const noon = Date.parse("2027-01-11T12:00:00Z");
  const results = (t: Partial<typeof HAPPY>) => rehearse(v, { ...HAPPY, ...t }, noon, "Europe/Lisbon").map((x) => x.result);
  it("ends reminders for somebody who bought just before, and still helps buyers", () => {
    expect(results({})).toEqual(["send", "send", "skip"]);
    expect(results({ buysAfter: 47 })).toEqual(["send", "exit", "send"]);
  });
  it("uses another channel only when the first cannot reach the person", () => {
    expect(rehearse(v, { ...HAPPY, phone: "none" }, noon, "Europe/Lisbon")[1]).toMatchObject({ result: "send", channel: "email" });
    expect(results({ phone: "no" })[1]).toBe("held");
    expect(results({ leavesAfter: 1 })[1]).toBe("held");
    expect(rehearse({ ...v, steps: v.steps.map((x) => ({ ...x, template: false, fallback: "" as const })) }, HAPPY, noon, "Europe/Lisbon")[1].reason).toBe("WhatsApp has not approved this text");
  });
  it("waits for the morning, and an edit needs a new approval", () => {
    expect(new Date(wakeTime(Date.parse("2027-01-11T23:30:00Z"), "Europe/Lisbon", 21, 9)).toISOString()).toBe("2027-01-12T09:00:00.000Z");
    const j = SAMPLE_AUDIENCE.journeys[0];
    const next = ok(saveJourney(SAMPLE_AUDIENCE, { ...emptyJourney(E, "marketing-lead"), id: j.id, name: j.name, segmentId: v.segmentId, goal: "Other goal", steps: v.steps }, act)).journeys[0];
    expect(next.versions.map((x) => !!x.approved)).toEqual([true, false]);
  });
});

describe("press", () => {
  it("counts one story with its copy, and one address once", () => {
    const ours = ok(editCoverage(SAMPLE_PRESS, "c2", { state: "ours" }));
    expect(families(ours.coverage).map((f) => f.copies.length)).toEqual([1]);
    const c1 = ours.coverage[0];
    expect(addCoverage(ours, { ...c1, url: `${c1.url}?utm_source=x`, originId: "" }, T, act)).toMatch(/already here/);
  });
  it("does not write twice, and knows who has the old version", () => {
    expect(addPitch(SAMPLE_PRESS, "j1", "r1", false, T, act)).toBe("Somebody already wrote to this person about this story.");
    expect(addPitch(SAMPLE_PRESS, "j2", "r1", false, T, act)).toMatch(/asked not to be contacted/);
    let s = ok(changeFact(SAMPLE_PRESS, "r1", "f1", "Tickets are on sale since 17 December", "Ticket shop"));
    expect([s.releases[0].correction !== "", toCorrect(s, s.releases[0]).length]).toEqual([true, 1]);
    s = confirmFact(s, "r1", "f1", act);
    s = ok(askReview(s, "r1", NOBODY, T));
    expect(issue({ ...s, releases: s.releases.map((r) => ({ ...r, review: "approved" as const })) }, "r1", NOBODY, T, act)).toMatch(/still says the old fact/);
  });
  it("does not let a release name an artist early", () => {
    const names = { bookings: SAMPLE_ARTISTS.bookings, cases: SAMPLE_CASES };
    const artist = names.bookings.find((x) => x.scope === E)!.artist;
    const s = ok(saveRelease(SAMPLE_PRESS, { ...SAMPLE_PRESS.releases[0], text: `${artist} plays` }));
    expect(releaseProblem(s.releases[0], names, T)).toContain("may not be named yet");
  });
});

describe("visitor service", () => {
  const { knowledge } = SAMPLE_SETTINGS;
  const open = knowledge.map((k) => (k.id === "k-entry" ? { ...k, released: { title: k.title, text: "Use the side door.", version: 1 } } : k));
  const guest = (text: string, id = "") => ({ id, scope: E, guest: "", inbox: "Website live chat", text });
  it("answers only with released public facts", () => {
    expect(answerFor(knowledge, E, "Is there a step-free entrance?").source).toBeNull();
    expect(answerFor(open, E, "Is there a step-free entrance?")).toMatchObject({ text: "Use the side door.", source: { id: "k-entry", version: 1 } });
    expect(answerFor(open, E, "Refund my step-free entrance ticket")).toMatchObject({ source: null, topic: "Refund" });
  });
  it("hands over once, and the assistant stays out after that", () => {
    let s = ok(ask(SAMPLE_SERVICE, open, guest("I want a refund"), act));
    const id = s.conversations.at(-1)!.id;
    expect(queueOf(s.conversations.at(-1)!)).toBe("new");
    s = assign(s, id, "marketing-lead");
    s = ok(ask(s, open, guest("Is there a step-free entrance?", id), act));
    expect([s.conversations.at(-1)!.lines.filter((l) => l.from === "assistant").length, s.conversations.length]).toEqual([1, 2]);
  });
  it("talks about an order only after a check", () => {
    const say = (s: typeof SAMPLE_SERVICE) => reply(s, "v1", "Order T-1002 is fine.", ["T-1002"], "", act);
    expect(say(SAMPLE_SERVICE)).toBe("Check first that order T-1002 belongs to this guest.");
    const s = ok(checkOrder(SAMPLE_SERVICE, "v1", "T-1002", "Wrote from the address of the order", ["T-1002"], act));
    expect(queueOf(ok(say(s)).conversations[0])).toBe("waiting");
  });
});
