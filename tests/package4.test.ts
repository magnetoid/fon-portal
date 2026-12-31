import { expect, it } from "vitest";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { artistProblem, artistUses } from "@/data/artist-use";
import { SAMPLE_CASES } from "@/data/cases";
import { removeAccount, saveAccount, unlisted, during, compareModels, type Account } from "@/data/marketing-more";
import { SAMPLE_FINANCE } from "@/data/finance-sample";
import { saveTouchpoint } from "@/data/marketing";
import { SAMPLE_MARKETING, SAMPLE_PRESS } from "@/data/marketing-sample";
import { assetById } from "@/data/media";
import { filesCsv, folderTree, moveMany, sortAssets, tagMany } from "@/data/media-many";
import { SAMPLE_MEDIA as M } from "@/data/media-sample";
import { addPitch, answerPitch, approveVoice, editCoverage, followUps, pressSteps, reportOf, saveVoice, voiceOf, type Press } from "@/data/press";
import { SAMPLE_PRODUCTION } from "@/data/production-sample";
import { SAMPLE_EPISODES } from "@/data/setup";
import { bySlug, catalogue, factsOf, planPost, publish, readAnswer, saveDraft, saveRecording, websiteSteps, type Around, type EventContent, type Website } from "@/data/website";
import { compareContent, versionsOf } from "@/data/website-more";
import { SAMPLE_WEBSITE as W } from "@/data/website-sample";

const today = "2026-12-24";
const act = { by: "creative-lead", at: "2026-12-24T10:00:00.000Z" };
const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const around: Around = { media: M, press: SAMPLE_PRESS, names: { bookings: SAMPLE_ARTISTS.bookings, cases: SAMPLE_CASES }, today };
const night = (s: Website) => s.events.find((d) => d.draft.name === "Harbour Night")!;
const edit = (s: Website, change: Partial<EventContent>) => ok(saveDraft(s, "events", night(s).id, { ...night(s).draft, ...change }, act));

it("changes every chosen file or none", () => {
  const moved = ok(moveMany(M, ["a1", "a2"], "f4", act));
  expect(["a1", "a2"].map((id) => assetById(moved, id)!.folderId)).toEqual(["f4", "f4"]);
  expect(typeof moveMany(M, [], "f4", act)).toBe("string");
  expect(moveMany(M, ["a1", "gone"], "f4", act)).toMatch(/not in the library/);
  const once = ok(tagMany(M, ["a1"], "Lisbon, lisbon-new", act)), twice = ok(tagMany(once, ["a1"], "LISBON", act));
  expect(assetById(twice, "a1")!.tags).toEqual(assetById(once, "a1")!.tags);
});

it("sorts files, keeps the folders above a match, and never lists the address of a file that cannot be used", () => {
  expect(sortAssets(M.assets, "").map((a) => a.name)).toEqual(M.assets.map((a) => a.name).toSorted((a, b) => a.localeCompare(b)));
  expect(folderTree(M, "artwork").map((x) => [x.folder.id, x.depth])).toEqual([["f2", 0], ["f3", 1]]);
  const missing = assetById(M, "a5")!, line = filesCsv(M, ["a5"], today);
  expect(line).toContain("Not available");
  for (const v of missing.versions) expect(line).not.toContain(v.link);
});

it("finds what an artist said about a file, and says when they saw another one", () => {
  const a = SAMPLE_ARTISTS.approvals[0], seen = a.versions.at(-1)!;
  const file = (link: string) => ({ versions: [{ ...assetById(M, "a1")!.versions[0], link }], approvalIds: [a.id] });
  expect(artistUses(SAMPLE_ARTISTS, file(seen.link), { link: seen.link }, today)[0].other).toBe(false);
  expect(artistProblem(SAMPLE_ARTISTS, file("https://example.com/other"), { link: "https://example.com/other" }, "", today)).toMatch(/another file/);
  expect(artistUses(SAMPLE_ARTISTS, { versions: assetById(M, "a1")!.versions }, assetById(M, "a1")!.versions[0], today)).toEqual([]);
});

it("keeps a list of accounts, and does not lose one that is in use", () => {
  const names = unlisted(SAMPLE_MARKETING).map((x) => x.name);
  expect(names).toContain("@fon.sample");
  const channel = SAMPLE_MARKETING.placements.find((p) => p.account === "@fon.sample")!.channel;
  const account = { id: "", name: "@fon.sample", channel, kind: "social", ownerId: "marketing-lead", formats: "", inboxId: "", covers: "", currency: "", zone: "" } as unknown as Account;
  const s = ok(saveAccount(SAMPLE_MARKETING, account));
  expect(unlisted(s).map((x) => x.name)).not.toContain("@fon.sample");
  expect(removeAccount(s, s.accounts![0].id)).toMatch(/stays on the list/);
  expect(saveAccount(s, account)).toMatch(/already on the list/);
});

it("counts only the days that were asked for, and every rule shares the same sales", () => {
  expect(during(SAMPLE_MARKETING, { from: "2026-12-18", to: null }).ads.map((x) => x.day)).toEqual(["2026-12-18", "2026-12-18"]);
  expect(during(SAMPLE_MARKETING, { from: null, to: null })).toBe(SAMPLE_MARKETING);
  const { totals } = compareModels(SAMPLE_MARKETING, SAMPLE_FINANCE.sales, "s2-e03", 30);
  expect(totals.length).toBeGreaterThan(0);
  for (const t of totals) for (const value of Object.values(t.values)) expect(value).toBeCloseTo(t.sales, 2);
});

it("does not call a problem checked without a proof", () => {
  const t = SAMPLE_MARKETING.touchpoints[0];
  const input = { ...t, friction: "People miss the button", proof: "checked" as const };
  expect(typeof saveTouchpoint(SAMPLE_MARKETING, { ...input, evidence: "" })).toBe("string");
  expect(typeof saveTouchpoint(SAMPLE_MARKETING, { ...input, evidence: "Five test visits" })).toBe("object");
});

it("reminds the person who wrote to a journalist, but never about somebody who said stop", () => {
  expect(answerPitch(SAMPLE_PRESS, "p1", "answered", "Later", act, "2026-12-01")).toMatch(/not passed/);
  const s = ok(answerPitch(SAMPLE_PRESS, "p1", "answered", "Later", act, "2026-12-28"));
  expect(followUps(s, "2026-12-27")).toEqual([]);
  expect(followUps(s, "2026-12-28").map((p) => p.id)).toEqual(["p1"]);
  expect(pressSteps(s, "2026-12-28").find((x) => x.id === "follow p1")).toMatchObject({ ownerId: "marketing-lead", scope: "s2-e03" });
  expect(ok(answerPitch(s, "p1", "declined", "No", act, "2026-12-29")).pitches[0].nextAt).toBeNull();
  const stopped: Press = { ...s, journalists: s.journalists.map((j) => ({ ...j, declined: { scope: "company", reason: "Stop" } })) };
  expect(followUps(stopped, "2026-12-28")).toEqual([]);
  // Writing again is the follow-up, so the old day is done.
  expect(ok(addPitch(s, "j1", "r1", true, today, act)).pitches.map((p) => p.nextAt ?? null)).toEqual([null, null]);
});

it("reports only checked and chosen articles, and counts a copy as the same story", () => {
  const before = reportOf(SAMPLE_PRESS, "s2-e03");
  expect([before.rows.length, before.waiting]).toEqual([1, 1]);
  const s = ok(editCoverage(ok(editCoverage(SAMPLE_PRESS, "c2", { state: "ours" }, act)), "c2", { inReport: true }, act));
  const r = reportOf(s, "s2-e03");
  expect([r.rows.length, r.stories, r.outlets, r.waiting, r.from, r.to]).toEqual([2, 1, 2, 0, "2026-12-19", "2026-12-20"]);
  expect(r.rows[1].checked).toEqual(act);
  expect(reportOf(s, "s2-demo").rows).toEqual([]);
});

it("asks for a new approval when the words of an example change", () => {
  let s = ok(saveVoice(SAMPLE_PRESS, { id: "", title: "Opening", text: "One door is lit.", why: "" }, act));
  s = approveVoice(s, voiceOf(s)[0].id, act);
  expect(ok(saveVoice(s, { ...voiceOf(s)[0], why: "Short" }, act)).voice![0].approved).toEqual(act);
  expect(ok(saveVoice(s, { ...voiceOf(s)[0], text: "Two doors are lit." }, act)).voice![0].approved).toBeNull();
  expect(typeof saveVoice(s, { id: "", title: "", text: "x", why: "" }, act)).toBe("string");
});

it("reads facts in an answer from the same version of the page", () => {
  const faq = [{ id: "q1", q: "When does Mira Tal play?", a: "At {set:s1}. Doors open at {doors}." }];
  const s = ok(publish(edit(W, { faq }), "events", night(W).id, "Facts", around, act));
  const say = (x: Website) => factsOf(bySlug(x, "harbour-night", today)!).find((f) => f.id.endsWith("faq-q1"))!.text;
  expect(say(s)).toBe("At 19:30, Crane stage. Doors open at 18:00.");
  expect(catalogue(s, today)).not.toContain("{set:");
  // A new draft changes nothing for visitors until it is published, and then the answer follows.
  const later = edit(s, { sets: night(s).draft.sets.map((x) => (x.id === "s1" ? { ...x, start: "2027-04-10T20:00" } : x)) });
  expect(say(later)).toBe("At 19:30, Crane stage. Doors open at 18:00.");
  expect(say(ok(publish(later, "events", night(W).id, "Later", around, act)))).toContain("20:00");
  expect(readAnswer("{tickets}", { ...night(W).draft, news: "sold-out" }).text).toBe("sold out");
  expect(readAnswer("{tickets} {doors}", { ...night(W).draft, news: "cancelled" }).text).not.toMatch(/https|18:00/);
  expect(publish(edit(W, { faq: [{ ...faq[0], a: "At {set:s99}." }] }), "events", night(W).id, "Facts", around, act)).toMatch(/does not have/);
});

it("shows the old and the new words of two versions", () => {
  const d = night(W), [first, second] = d.releases;
  expect(versionsOf(d).map((x) => x.n)).toEqual([0, 2, 1]);
  const list = compareContent(first.content, second.content, M);
  expect(list.map((x) => x.label)).toEqual(["Lineup and times"]);
  expect([list[0].was.includes("19:00 · Mira Tal"), list[0].now.includes("19:30 · Mira Tal")]).toEqual([true, true]);
  expect(compareContent(first.content, first.content, M)).toEqual([]);
});

it("checks a recording again when the film changes, but not when another person looks after it", () => {
  const r = W.recordings[0];
  expect(ok(saveRecording(W, "r1", { ...r, ownerId: "creative-lead" }, today)).recordings[0]).toMatchObject({ ownerId: "creative-lead", verified: r.verified });
  expect(ok(saveRecording(W, "r1", { ...r, link: "https://example.com/watch/new" }, today)).recordings[0].verified).toBeNull();
  expect(saveRecording(W, "r1", { ...r, link: W.recordings[1].link }, today)).toMatch(/already/);
  expect(saveRecording(W, "r1", W.recordings[0], today)).toMatchObject({ recordings: { length: W.recordings.length } });
});

it("reminds on the planned day of an article that is not out yet", () => {
  const draft: Website = { ...W, posts: W.posts.map((p) => ({ ...p, releases: [], live: null })) };
  const steps = (s: Website) => websiteSteps(s, around, SAMPLE_PRODUCTION, SAMPLE_EPISODES).filter((x) => x.id === "web plan p1");
  expect(steps(planPost(draft, "p1", "2026-12-25"))).toEqual([]);
  expect(steps(planPost(draft, "p1", today))).toHaveLength(1);
  expect(steps(planPost(W, "p1", today))).toEqual([]);
});
