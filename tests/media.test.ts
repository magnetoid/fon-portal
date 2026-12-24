import { describe, expect, it } from "vitest";
import type { Act } from "@/data/cases";
import { choose, compareLessons, decisionFor, EMPTY_CREATIVE, guideFile, handIn, issueGuide, makePieces, notReady, outdated, saveIdea, saveOutput, stillFine, usesOf, verifyLesson, type Creative } from "@/data/creative";
import { SAMPLE_CREATIVE as C } from "@/data/creative-sample";
import { acceptFile, addAsset, addNote, addToTask, addVersion, allowAgain, approved, assetById, block, declineFile, editAsset, EMPTY_MEDIA, emptyFile, emptyUse, filesOf, findAssets, heldBack, intakeView, latest, mediaSteps, newer, NO_FILTER, problemWith, putOnShelf, readTime, relink, resolveNote, review, revokeShare, saveFolder, saveShare, setUse, shareView, shelfOf, stateOf, submitFiles, takeOffShelf, versionOf, type Media } from "@/data/media";
import { SAMPLE_MEDIA as S } from "@/data/media-sample";
import type { Page } from "@/data/shared";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const T = "2026-12-24";
const E = "s2-e03";
const act: Act = { by: "creative-lead", at: "2026-12-24T12:00:00.000Z" };
const web = { ...emptyUse(), channels: ["Website"] };
const file = (name: string, use = web) => ({ ...emptyFile(), link: `https://example.com/${name}`, use, reviewerId: "creative-lead" });
const input = { name: "Graphic", kind: "image" as const, folderId: "", scope: "company", ownerId: "creative-lead", credit: "", description: "", tags: [] };
const one = ok(review(ok(addAsset(EMPTY_MEDIA, input, file("1.png"), act)), "a1", 1, "approved", "", act));
const two = ok(addVersion(one, "a1", file("2.png"), act));
const page = (pin: number | null): Page => ({ id: "p1", title: "Guide", scope: E, module: "Creative & Content", updatedAt: "", blocks: [{ id: "b", type: "image", text: "", assetId: "a1", pin }] });

describe("the library", () => {
  it("keeps one master for two shelves, as the guide asks", () => {
    const place = { assetId: "a1", collection: "Guide", note: "", pin: null };
    let m: Media = ok(putOnShelf(one, { ...place, scope: E, channel: "Website" }));
    m = ok(putOnShelf(m, { ...place, scope: "s2-demo", channel: "Print" }));
    expect(putOnShelf(m, { ...place, scope: E, channel: "Website" })).toMatch(/already there for the same use/);
    m = takeOffShelf(ok(editAsset(m, "a1", { ...input, name: "New name" }, act)), "i1");
    expect([m.assets.length, m.assets[0].name, shelfOf(m, E).length, shelfOf(m, "s2-demo").length]).toEqual([1, "New name", 0, 1]);
    expect(addAsset(m, { ...input, name: "Copy" }, file("1.png"), act)).toBe("This file is already in the library as New name.");
  });
  it("follows the approved version, or keeps the chosen one", () => {
    expect([versionOf(two, { assetId: "a1", pin: null })!.n, stateOf(two.assets[0], T)]).toEqual([1, "waiting"]);
    const m = ok(review(two, "a1", 2, "approved", "", act));
    expect([versionOf(m, { assetId: "a1", pin: null })!.n, versionOf(m, { assetId: "a1", pin: 1 })!.n, newer(m, { assetId: "a1", pin: 1 })]).toEqual([2, 1, 2]);
  });
  it("keeps notes and the review with their version", () => {
    let m = ok(addNote(two, "a1", 2, "Too dark", 65, act));
    expect(review(m, "a1", 2, "approved", "", act)).toMatch(/notes are still open/);
    m = ok(review(resolveNote(m, "a1", 2, "n1"), "a1", 2, "changes", "Lighter, please", act));
    m = ok(addVersion(m, "a1", file("3.png"), act));
    const a = assetById(m, "a1")!;
    expect([a.versions[1].notes[0].text, a.versions[1].review!.answer, latest(a).notes, latest(a).review, approved(a)!.n]).toEqual(["Too dark", "changes", [], null, 1]);
    expect(review(m, "a1", 2, "approved", "", act)).toBe("Version 3 is newer. Review that one.");
  });
  it("checks the permission for the place and the day", () => {
    const r = { assetId: "a1", pin: null };
    expect([problemWith(one, r, "Website", T), problemWith(one, r, "Paid ads", T)]).toEqual(["", "Not permitted for Paid ads."]);
    const wider = ok(setUse(one, "a1", { ...web, channels: ["Website", "Paid ads"] }, act));
    expect(problemWith(wider, r, "Paid ads", T)).toBe("No version is approved yet.");
    const shorter = ok(setUse(one, "a1", { ...web, until: "2026-12-20" }, act));
    expect([problemWith(shorter, r, "Website", T), stateOf(shorter.assets[0], T)]).toEqual(["The permission ended on 20 Dec.", "expired"]);
  });
  it("keeps the record when the original is gone", () => {
    const gone = ok(block(one, "a1", "missing", "Deleted", act));
    expect(problemWith(gone, { assetId: "a1", pin: null }, "", T)).toBe("The original is not available: Deleted");
    const back = ok(relink(gone, "a1", "https://example.com/again.png", "creative-lead", act));
    expect([stateOf(back.assets[0], T), back.assets[0].versions.length]).toEqual(["waiting", 1]);
    const off = ok(block(one, "a1", "withdrawn", "The person asked", act));
    expect(addVersion(off, "a1", file("9.png"), act)).toMatch(/withdrawn/);
    expect(stateOf(allowAgain(off, "a1", act).assets[0], T)).toBe("approved");
  });
  it("finds files by words, folder and state", () => {
    const names = (f: Partial<typeof NO_FILTER>) => findAssets(S, S.assets, { ...NO_FILTER, ...f }, T).map((a) => a.name);
    expect(names({ query: "mina archive" })).toEqual(["Crowd under pink light", "Old aftermovie"]);
    expect(names({ folderId: "f2" })).toEqual(["Announcement poster", "Doors open", "Painted street"]);
    expect([names({ state: "ending" }), names({ state: "missing" })]).toEqual([["Crowd under pink light"], ["Old aftermovie"]]);
    expect(saveFolder(S, { ...S.folders[1], parentId: "f3" })).toBe("A folder cannot be inside itself.");
    expect([readTime("1:05"), readTime(""), readTime("1:75")]).toEqual([65, null, undefined]);
  });
});

describe("links and contributors", () => {
  it("shows a recipient only the chosen files, until the link ends", () => {
    const x = S.shares[0];
    expect(shareView(S, x, T).files.map((f) => [f.name, f.n])).toEqual([["Announcement poster", 1], ["Crowd under pink light", 1]]);
    expect(shareView(S, { ...x, download: false }, T).files.every((f) => !f.link)).toBe(true);
    const less = ok(block(S, "a4", "withdrawn", "The person asked", act));
    expect([shareView(less, x, T).files.length, heldBack(less, x, T)]).toEqual([1, [{ name: "Crowd under pink light", why: "Withdrawn: The person asked" }]]);
    expect(shareView(S, x, "2027-03-15")).toEqual({ open: false, title: "", files: [] });
    const off = revokeShare(S, x.id, act);
    expect(shareView(off, off.shares[0], T).open).toBe(false);
    expect(saveShare(off, x.id, x, T, act)).toMatch(/switched off/);
    expect(saveShare(S, "", { ...x, refs: [{ assetId: "a5", pin: null }] }, T, act)).toMatch(/^Old aftermovie: The original is not available/);
  });
  it("names every file in the receipt, and takes a replacement as a new version", () => {
    const send = (files: { name: string; link: string; replaces?: string }[]) => ({ credit: "Mina Kos", declared: true, files: files.map((f) => ({ kind: "image" as const, replaces: "", ...f })) });
    expect(submitFiles(S, "r1", send([{ name: "Again", link: "https://example.com/in/doors.jpg" }]), act.at)).toMatch(/already came in/);
    expect(submitFiles(S, "r1", { ...send([{ name: "A", link: "https://example.com/a.jpg" }]), declared: false }, act.at)).toMatch(/^Confirm/);
    let m = ok(submitFiles(S, "r1", send([{ name: "Doors, sharper", link: "https://example.com/in/doors2.jpg", replaces: "x1" }]), act.at));
    expect(m.intakes[0].receipts.map((r) => [r.code, r.files.length])).toEqual([["RC-001", 2], ["RC-002", 1]]);
    m = ok(acceptFile(m, "r1", "x3", "", "marketing-lead", act));
    const a = assetById(m, filesOf(m.intakes[0])[0].assetId)!;
    expect([a.name, a.versions.length, m.assets.length]).toEqual(["Doors open", 2, S.assets.length]);
    m = ok(declineFile(m, "r1", "x2", "Out of focus"));
    expect(JSON.stringify(intakeView(m.intakes[0]))).not.toMatch(/assetId|a6/);
    expect(mediaSteps(m, T, "creative-lead").map((x) => x.text)).toEqual(["Review a file", "Find the original"]);
  });
});

describe("creative work", () => {
  const idea = (s: Creative, scope: string, title: string) => ok(saveIdea(s, { id: "", scope, stepId: "name", title, text: "", link: "", assetId: "" }, act));
  it("keeps two episodes apart, as the guide asks", () => {
    let s = idea(idea(idea(EMPTY_CREATIVE, E, "One"), E, "Other"), "s2-demo", "Two");
    s = ok(choose(ok(choose(s, "i1", "episode", "", act)), "i3", "episode", "", act));
    for (const [scope, quantity] of [[E, 2], ["s2-demo", 3]] as const) s = ok(saveOutput(s, { id: "", scope, title: "Poster", templateId: "hero", quantity, channel: "Print", size: "", format: "", follows: ["name"] }));
    const first = makePieces(s, [], "o1");
    const second = makePieces(first.state, first.items, "o2");
    expect([first.items.length, second.items.length, decisionFor(s, E, "name")!.title, decisionFor(s, "s2-demo", "name")!.title]).toEqual([2, 3, "One", "Two"]);
    expect(makePieces(second.state, [...first.items, ...second.items], "o1")).toEqual({ state: second.state, items: [] });
    expect(saveOutput(second.state, { ...s.outputs[0], quantity: 1 })).toBe("2 are already in Projects & Tasks.");
    expect(choose(second.state, "i2", "episode", "", act)).toMatch(/^Say why/);
    const changed = ok(choose(second.state, "i2", "episode", "Taken by another event", act));
    expect([changed.ideas.length, changed.pieces.filter((p) => outdated(changed, p).length).map((p) => p.scope)]).toEqual([3, [E, E]]);
    expect(outdated(changed, stillFine(changed, "cr-o1-1").pieces[0])).toEqual([]);
  });
  it("accepts one exact version and says why it is not ready", () => {
    const { state } = makePieces(C, [], "o1");
    const s = ok(handIn(state, S, "cr-o1-1", "a3"));
    expect([s.pieces[0].result, notReady(s, S, s.pieces[0], T)]).toEqual([{ assetId: "a3", pin: 2 }, "Version 2 is not approved."]);
    expect(notReady(s, ok(review(resolveNote(S, "a3", 2, "n1"), "a3", 2, "approved", "", act)), s.pieces[0], T)).toBe("");
  });
  it("issues a guide that later changes do not touch", () => {
    const s = ok(issueGuide(EMPTY_CREATIVE, one, page(null), "", T, act));
    const html = guideFile(s.guides[0], "Lisbon");
    expect(html).toContain("https://example.com/1.png");
    const m = ok(review(two, "a1", 2, "approved", "", act));
    expect([guideFile(s.guides[0], "Lisbon") === html, issueGuide(s, m, page(1), "", T, act)]).toEqual([true, "Nothing changed since version 1."]);
    const next = ok(issueGuide(s, m, page(null), "", T, act));
    expect(next.guides.map((g) => g.files[0].n)).toEqual([1, 2]);
    expect(next.guides[0]).toBe(s.guides[0]);
    expect(usesOf("a1", ok(addToTask(m, { scope: E, workId: "w", assetId: "a1", pin: null })), next, [page(1)], []).map((x) => [x.note, x.ref.pin, x.out])).toEqual([["Task", null, false], ["Page", 1, false], ["Issued guide", 1, true], ["Issued guide", 2, true]]);
    expect(issueGuide(EMPTY_CREATIVE, two, page(2), "", T, act)).toBe("Graphic: Version 2 is not approved.");
  });
  it("confirms a lesson only with enough comparable results", () => {
    const [a, b] = C.lessons;
    expect(compareLessons(a, b)).toEqual({ sure: true, text: "Crowd photo did better: 4.5% against 2.4%." });
    expect(compareLessons(a, { ...b, market: "Porto" }).text).toBe("Cannot be compared: different market.");
    expect(compareLessons({ ...a, results: 9 }, b).text).toMatch(/Not enough/);
    expect(compareLessons({ ...a, results: 105 }, b).text).toMatch(/too small/);
    expect(verifyLesson(C, "l1", "l2", "", act)).toBe("Write what we learned.");
    expect(ok(verifyLesson(C, "l1", "l2", "Show people", act)).lessons[0].verified!.againstId).toBe("l2");
  });
});
