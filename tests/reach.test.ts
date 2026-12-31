import { describe, expect, it } from "vitest";
import { agree, artistView, bookingById, emptyTrip, issue, lastRun, pickups, recordCue, respond, riderChanged, SAMPLE_ARTISTS, saveDraft, setDay, signerOf, swapSets, swapsFor, type Artists } from "@/data/artists";
import { EMPTY_AUDIENCE } from "@/data/audience";
import { PARTY, SAMPLE_CASES, type Act, type Case } from "@/data/cases";
import { SAMPLE_MARKETING, SAMPLE_PRESS } from "@/data/marketing-sample";
import { SAMPLE_MEDIA } from "@/data/media-sample";
import { SAMPLE_HIRING } from "@/data/hiring";
import { checkedRider, changedRiders, cuePack, release, releaseFile, timetable, type Production } from "@/data/production";
import { SAMPLE_PRODUCTION } from "@/data/production-sample";
import { oldFacts, reach, staleIn, type Old, type ReachData } from "@/data/reach";
import { deadlineOf, readinessSteps, saveDeadline } from "@/data/readiness";
import { moveDate, SAMPLE_EPISODES, type Episode } from "@/data/setup";
import { gateList, replacePass, rowsToExport, saveDeal, signOff, traderGaps } from "@/data/site";
import { takeDetails } from "@/data/website";
import { SAMPLE_WEBSITE } from "@/data/website-sample";

const TODAY = "2026-12-23", E = "s2-e03";
const act: Act = { by: "artist-liaison", at: "2026-12-23T10:00:00.000Z" };
const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const lisbon: Episode = { ...SAMPLE_EPISODES.find((e) => e.id === E)!, date: "2027-03-13" };
const time = (more: Partial<Old> = {}): Old => ({ kind: "time", old: "23:30", now: "00:15", name: "Nova Prado", onlyNamed: false, ...more });
const day: Old = { kind: "date", old: "2027-03-13", now: "2027-03-20", name: "Lisbon", onlyNamed: false };
/** Kilo Waves is agreed as well, so two sets can change places. */
function twoAgreed(): { s: Artists; cases: Case[] } {
  let s = ok(saveDraft(SAMPLE_ARTISTS, "b2", { ...bookingById(SAMPLE_ARTISTS, "b2").offers.at(-1)!.terms }));
  s = ok(issue(s, "b2", bookingById(s, "b2").offers.length, "", TODAY, act));
  const n = bookingById(s, "b2").offers.length;
  s = ok(respond(s, "b2", n, "accepted", {}, "", TODAY, { ...act, by: PARTY }, { name: " Kim Vale ", role: "Agent" }));
  const { artists, cases } = ok(agree(s, SAMPLE_CASES, "b2", n, act));
  return { s: artists, cases };
}
const data = (more: Partial<ReachData> = {}): ReachData => {
  const artists = more.artists ?? SAMPLE_ARTISTS, cases = more.cases ?? SAMPLE_CASES;
  return { production: SAMPLE_PRODUCTION, artists, cases, today: TODAY, hiring: SAMPLE_HIRING, website: SAMPLE_WEBSITE, marketing: SAMPLE_MARKETING, audience: EMPTY_AUDIENCE, press: SAMPLE_PRESS, work: [], around: { media: SAMPLE_MEDIA, press: SAMPLE_PRESS, names: { bookings: artists.bookings, cases }, today: TODAY }, ...more };
};

describe("old times and dates in a text", () => {
  it("are found however people write them", () => {
    for (const text of ["Nova at 23:30", "23h30 sharp", "from 11:30 pm", "11.30pm", "11:30 P.M."]) expect(staleIn(text, [time()]), text).toHaveLength(1);
    for (const text of ["13 March", "Sat 13th March", "March 13", "13 Mar", "13/03", "13.03.", "13.03.2027", "2027-03-13", "13 March 2027"]) expect(staleIn(text, [day]), text).toHaveLength(1);
    expect(staleIn("Doors 11 pm", [time({ old: "23:00" })])).toHaveLength(1);
    expect(staleIn("Nova at 23:30", [time()])).toEqual(["23:30 is the old time of Nova Prado. It is now 00:15."]);
  });
  it("are not seen in prices, other numbers, other years or other halves of the day", () => {
    for (const text of ["Tickets 23.30 euro", "11:30 am", "11:30", "123:30", "23:301"]) expect(staleIn(text, [time()]), text).toEqual([]);
    for (const text of ["113 March", "13 March 2026", "3 March", "13 May", "13/03/2026", "March 130"]) expect(staleIn(text, [day]), text).toEqual([]);
  });
  it("are fine when the new one is there too, and need the name when something else has that time", () => {
    expect(staleIn("Moved from 23:30 to 00:15", [time()])).toEqual([]);
    expect(staleIn("Kilo Waves 23:30", [time({ onlyNamed: true })])).toEqual([]);
    expect(staleIn("NOVA PRADO 23:30", [time({ onlyNamed: true })])).toHaveLength(1);
  });
});

describe("what a change still has to reach", () => {
  const post = (caption: string, more: object = {}) => ({ ...SAMPLE_MARKETING, placements: [{ ...SAMPLE_MARKETING.placements[0], id: "x1", kind: "post" as const, scope: E, caption, title: "Doors", alt: "", state: "live" as const, ...more }] });
  it("names the unreleased timetable and a public post, and leaves other events alone", () => {
    const d = data({ marketing: post("Doors open at 17:30") });
    const list = reach(d, lisbon);
    expect(list.find((x) => x.where === "Timetable")?.title).toMatch(/not released/);
    expect(list.find((x) => x.where === "Post")).toMatchObject({ out: true, href: "/posts?post=x1", text: "17:30 is the old time of doors. It is now 18:00." });
    expect(reach({ ...d, marketing: post("Doors open at 18:00") }, lisbon).some((x) => x.where === "Post")).toBe(false);
    for (const e of SAMPLE_EPISODES.filter((x) => x.id !== E)) expect(reach(d, e).some((x) => x.where === "Post")).toBe(false);
  });
  it("lists what stays on the old date when the event moves", () => {
    expect(moveDate(lisbon, "2027-03-20", " ", act)).toBe("Say why the event moves.");
    const moved: Episode = { ...lisbon, ...(moveDate(lisbon, "2027-03-20", "The venue is closed", act) as Partial<Episode>) };
    expect(moved.moves).toEqual([{ from: "2027-03-13", to: "2027-03-20", reason: "The venue is closed", ...act }]);
    expect(oldFacts(data(), moved)).toContainEqual({ kind: "date", old: "2027-03-13", now: "2027-03-20", name: lisbon.name, onlyNamed: false });
    const where = new Set(reach(data({ marketing: post("See you on 13 March", { state: "draft" }) }), moved).map((x) => x.where));
    for (const x of ["Set", "Zone", "Plot", "Post", "Timetable"]) expect(where, x).toContain(x);
  });
});

describe("sets, travel and signers", () => {
  it("two agreed sets change places in one step, and the released timetable stays", () => {
    const { s, cases } = twoAgreed(), [a, b] = ["b1", "b2"].map((id) => bookingById(s, id));
    expect(swapsFor(s, a).map((x) => x.id)).toEqual(["b2"]);
    expect(swapSets(s, "b1", "b3", act)).toMatch(/Only two agreed sets/);
    const next = ok(swapSets(s, "b1", "b2", act));
    expect([bookingById(next, "b1").slot, bookingById(next, "b2").slot]).toEqual([b.slot, a.slot]);
    expect(bookingById(next, "b1").history.at(-1)).toMatchObject({ swap: "b2" });
    const p = ok(release(SAMPLE_PRODUCTION, E, timetable(SAMPLE_PRODUCTION, s, cases, TODAY, E), SAMPLE_PRODUCTION.releases.length, "Both sets", act));
    const before = JSON.stringify(p.releases);
    expect(reach(data({ production: p, artists: next, cases }), lisbon).find((x) => x.where === "Timetable")?.title).toMatch(/not released/);
    expect(JSON.stringify(p.releases)).toBe(before);
  });
  it("keeps who accepted, and asks for a name", () => {
    const { s } = twoAgreed(), n = bookingById(s, "b2").offers.length;
    expect(signerOf(bookingById(s, "b2"), n)).toMatchObject({ name: "Kim Vale", role: "Agent" });
    const open = ok(issue(ok(saveDraft(SAMPLE_ARTISTS, "b2", bookingById(SAMPLE_ARTISTS, "b2").offers.at(-1)!.terms)), "b2", 2, "", TODAY, act));
    expect(typeof respond(open, "b2", 3, "accepted", {}, "", TODAY, act, { name: " ", role: "" })).toBe("string");
  });
  it("puts journeys in the order of their pickup", () => {
    const one = { ...emptyTrip([]), by: "Flight", place: "LIS", at: "2027-03-13T14:00", pickup: "2027-03-13T14:40", people: 2 };
    const two = { ...emptyTrip([one]), by: "Flight", place: "LIS", at: "2027-03-13T11:00", pickup: "2027-03-13T11:40", people: 1 };
    const s = ok(setDay(SAMPLE_ARTISTS, "b1", { ...bookingById(SAMPLE_ARTISTS, "b1").day, trips: [one, two] }, act));
    expect(pickups(s, E).map((x) => x.trip.pickup.slice(11))).toEqual(["11:40", "14:40"]);
    expect(pickups(SAMPLE_ARTISTS, E)).toEqual([]);
  });
  it("says when a rider is newer than the one that was looked at", () => {
    expect([riderChanged(2, 1), riderChanged(2, 2), riderChanged(1, undefined), riderChanged(2, undefined), riderChanged(0, 0)]).toEqual([true, false, false, true, false]);
    const rider = (n: number) => SAMPLE_CASES.map((c) => (c.id === "c3" ? { ...c, items: c.items.map((i) => (i.title === "Technical rider and stage plot" ? { ...i, revisions: Array.from({ length: n }, (_, k) => ({ n: k + 1, ...act, text: "Rider", link: "", decisions: [] })) } : i)) } : c)) as Case[];
    expect(changedRiders(SAMPLE_PRODUCTION, SAMPLE_ARTISTS, rider(1), E)).toEqual([]);
    const [x] = changedRiders(SAMPLE_PRODUCTION, SAMPLE_ARTISTS, rider(2), E);
    expect(x).toMatchObject({ n: 2, seen: 1, ownerId: "production-lead" });
    expect(changedRiders(ok(checkedRider(SAMPLE_PRODUCTION, "b1", 2) as Production | string), SAMPLE_ARTISTS, rider(2), E)).toEqual([]);
  });
});

describe("show day, readiness, passes and traders", () => {
  it("writes down what a cue did, and puts it in the offline file", () => {
    expect(typeof recordCue(SAMPLE_ARTISTS, "q1", "fallback", " ", act)).toBe("string");
    const s = ok(recordCue(ok(recordCue(SAMPLE_ARTISTS, SAMPLE_ARTISTS.cues[0].id, "released", "", act)), SAMPLE_ARTISTS.cues[0].id, "played", "", act));
    expect(lastRun(s.cues[0])).toMatchObject({ what: "played", fileVersion: s.cues[0].fileVersion });
    const r = SAMPLE_PRODUCTION.releases[0], file = releaseFile(r, "Lisbon", cuePack(s, r.items));
    expect(file).toContain("Opening loop");
    expect(file).toContain("Still image with the FoN pattern");
    expect(releaseFile(r, "Lisbon")).not.toContain("Opening loop");
  });
  it("asks for a decision a week before its day", () => {
    const s = ok(saveDeadline(SAMPLE_PRODUCTION, { scope: E, gate: "doors", by: "2026-12-30", ownerId: "people-lead" }) as Production | string);
    expect(deadlineOf(s, E, "doors")).toMatchObject({ by: "2026-12-30" });
    const asks = (today: string) => readinessSteps(s, today).filter((x) => x.text === "Decide on an opening").map((x) => x.ownerId);
    expect([asks("2026-12-22"), asks(TODAY)]).toEqual([[], ["people-lead"]]);
  });
  it("stops a replaced pass at the gate at once", () => {
    const n = SAMPLE_PRODUCTION.nominations.find((x) => x.name === "Ana Vale")!;
    expect(gateList(SAMPLE_PRODUCTION, E).find((x) => x.name === "Ana Vale" && x.zone.id === "z1")?.answer).toBe("yes");
    expect(replacePass(SAMPLE_PRODUCTION, n.id, n.version, { name: "Leo Marsh", role: "" }, "Ill")).toBe("This name was already sent.");
    const s = ok(replacePass(SAMPLE_PRODUCTION, n.id, n.version, { name: "Rui Costa", role: "Stage hand" }, "Ill"));
    expect(gateList(s, E).filter((x) => x.name === "Ana Vale").map((x) => x.answer)).toEqual(["no", "no"]);
    expect(gateList(s, E).some((x) => x.name === "Rui Costa")).toBe(false);
    expect(JSON.stringify(gateList(s, E))).not.toContain("Ill");
    expect(s.nominations.at(-1)).toMatchObject({ name: "Rui Costa", state: "submitted", replaces: n.id });
    expect(rowsToExport(s, E).filter((x) => x.name === "Ana Vale").map((x) => x.action)).toContain("revoke");
  });
  it("signs a trader off only when everything is there, and again after new terms", () => {
    expect(signOff(SAMPLE_PRODUCTION, "d1", "", act)).toMatch(/nobody answers on the site, no passes are linked/);
    const s = ok(saveDeal(SAMPLE_PRODUCTION, { ...SAMPLE_PRODUCTION.deals[0], contact: "Rui", organisationId: "o1" }));
    expect(traderGaps(s, s.deals[0])).toEqual([]);
    const signed = ok(signOff(s, "d1", "Clean stand", act));
    expect(signed.deals[0].signed).toMatchObject({ note: "Clean stand" });
    expect(ok(saveDeal(signed, { ...signed.deals[0], phone: "123" })).deals[0].signed).toBeTruthy();
    expect(ok(saveDeal(signed, { ...signed.deals[0], share: 12 })).deals[0].signed).toBeFalsy();
  });
  it("takes the new date from Setup into the draft of the page only", () => {
    const d = SAMPLE_WEBSITE.events.find((x) => x.draft.start)!, e = { ...lisbon, id: d.scope, date: "2027-05-01", venue: "New hall" };
    const next = ok(takeDetails(SAMPLE_WEBSITE, d.id, e, act)).events.find((x) => x.id === d.id)!;
    expect(next.draft).toMatchObject({ start: "2027-05-01", venue: "New hall", name: d.draft.name });
    expect(next.releases).toEqual(d.releases);
    expect(takeDetails(ok(takeDetails(SAMPLE_WEBSITE, d.id, e, act)), d.id, e, act)).toMatch(/already has/);
  });
});
