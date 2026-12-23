import { describe, expect, it } from "vitest";
import { acceptedRevision, blockers, CASE_TYPES, decide, editItem, finish, itemState, moveStage, nextSteps, openCase, outsideView, PARTY, progress, reopen, SAMPLE_CASES, say, shareDocument, addDocument, submit, waive, type Case, type Result } from "@/data/cases";
import { mayUseCase } from "@/data/cases-store";
import { FUNCTIONS, SAMPLE_SETTINGS } from "@/data/settings";
import { PEOPLE } from "@/data/work";

const staff = { by: "commercial-lead", at: "2026-12-23T10:00:00.000Z" };
const party = { ...staff, by: PARTY };
const ok = (r: Result): Case => { if (typeof r === "string") throw new Error(r); return r; };
const fresh = (typeId = "partner") => ok(openCase([], { typeId, scope: "s2-e03", party: "Test Party", contact: "", ownerId: "commercial-lead" }, staff));
const send = (c: Case, i: number, by = party) => ok(submit(c, c.items[i].id, c.items[i].revisions.length, { text: "file", link: "" }, by));
const answer = (c: Case, i: number, kind: "accepted" | "returned") => ok(decide(c, c.items[i].id, c.items[i].revisions.length, kind, "note", staff));
/** A partner case in Delivery with three files sent. */
function threeFiles() {
  let c = answer(send(send(fresh(), 0, staff), 1), 1, "accepted");
  c = ok(moveStage(c, 1, staff));
  c = { ...c, items: c.items.map((i) => ({ ...i, stage: Math.min(i.stage, 1) })) };
  return send(send(send(c, 2), 3), 4);
}

describe("sending", () => {
  it("makes one version and one review when the same form is sent twice", () => {
    const start = send(send(fresh(), 0, staff), 1);
    const again = submit(start, start.items[1].id, 0, { text: "file", link: "" }, party);
    expect(again).toMatch(/Nothing was sent twice/);
    expect(start.items[1].revisions).toHaveLength(1);
    expect(nextSteps(start).filter((s) => s.text.startsWith("Review"))).toHaveLength(1);
  });
  it("keeps the notice when no email can go out", () => {
    const c = send(send(fresh(), 0, staff), 1);
    expect(c.history.at(-1)).toMatchObject({ notify: "fon", text: expect.stringContaining("Receipt C-001/2/1") });
  });
  it("refuses unsafe links, empty sends and items that wait for another", () => {
    const c = fresh();
    expect(submit(c, c.items[0].id, 0, { text: "", link: "javascript:alert(1)" }, staff)).toMatch(/https/);
    expect(submit(c, c.items[0].id, 0, { text: " ", link: "" }, staff)).toMatch(/Write a note/);
    expect(submit(c, c.items[1].id, 0, { text: "x", link: "" }, party)).toMatch(/accepted first/);
  });
});

describe("deciding", () => {
  it("gives three items three separate states", () => {
    const c = answer(answer(threeFiles(), 2, "accepted"), 3, "returned");
    expect(c.items.slice(2).map(itemState)).toEqual(["accepted", "returned", "submitted"]);
    expect(nextSteps(c).map((s) => s.side).sort()).toEqual(["fon", "them"]);
  });
  it("reopens one accepted item and leaves the others accepted", () => {
    let c = threeFiles();
    for (const i of [2, 3, 4]) c = answer(c, i, "accepted");
    expect(progress(c)).toEqual({ accepted: 5, needed: 5, waived: 0 });
    c = answer(c, 3, "returned");
    expect(progress(c)).toEqual({ accepted: 4, needed: 5, waived: 0 });
    expect([itemState(c.items[2]), itemState(c.items[4])]).toEqual(["accepted", "accepted"]);
    expect(c.items[3].revisions[0].decisions.map((d) => d.kind)).toEqual(["accepted", "returned"]);
  });
  it("decides only on the newest version, and only once", () => {
    const c = send(threeFiles(), 2);
    expect(decide(c, c.items[2].id, 1, "accepted", "", staff)).toMatch(/Version 2 arrived/);
    const done = answer(c, 2, "accepted");
    expect(decide(done, done.items[2].id, 2, "accepted", "", staff)).toMatch(/already accepted/);
    expect(decide(done, done.items[2].id, 2, "returned", " ", staff)).toMatch(/what needs to change/);
  });
  it("knows which version is in force while a newer one waits", () => {
    const c = send(answer(threeFiles(), 2, "accepted"), 2);
    expect(itemState(c.items[2])).toBe("submitted");
    expect(acceptedRevision(c.items[2])?.n).toBe(1);
  });
  it("moves the one open review to a new reviewer and keeps who decided before", () => {
    let c = send(answer(threeFiles(), 2, "returned"), 2);
    c = ok(editItem(c, c.items[2].id, { ownerId: "creative-lead" }, staff));
    expect(nextSteps(c).filter((s) => s.itemId === c.items[2].id)).toMatchObject([{ personId: "creative-lead" }]);
    expect(c.items[2].revisions[0].decisions[0].by).toBe("commercial-lead");
  });
});

describe("progress and stages", () => {
  it("counts a waived item separately, and counts it again when it is needed", () => {
    const c = threeFiles();
    const without = ok(waive(c, c.items[2].id, "They have no logo", staff));
    expect(progress(without)).toMatchObject({ needed: 4, waived: 1 });
    expect(progress(ok(waive(without, c.items[2].id, "", staff)))).toMatchObject({ needed: 5, waived: 0 });
  });
  it("does not leave a stage with open items, or close early", () => {
    const c = fresh();
    expect(moveStage(c, 1, staff)).toMatch(/Still open: Agreed scope/);
    expect(finish(c, "completed", "", staff)).toMatch(/Still open/);
    expect(finish(c, "cancelled", "", staff)).toMatch(/why/);
    expect(moveStage(c, -1, staff)).toMatch(/no further stage/);
    expect(blockers(c)).toHaveLength(2);
  });
  it("changes nothing in a closed case until it is reopened", () => {
    const closed = ok(finish(fresh(), "cancelled", "No budget", staff));
    expect(nextSteps(closed)).toEqual([]);
    expect(submit(closed, closed.items[0].id, 0, { text: "x", link: "" }, staff)).toMatch(/closed/);
    expect(ok(reopen(closed, staff)).outcome).toBeNull();
  });
  it("always has a next step in an open case", () => {
    for (const type of CASE_TYPES) expect(nextSteps(fresh(type.id)).length).toBeGreaterThan(0);
  });
});

describe("what the party sees", () => {
  it("leaves out notes, waiver reasons, reviewers, private documents and history", () => {
    let c = ok(say(fresh(), "notes", "SECRET note", staff));
    c = ok(waive(c, c.items[2].id, "SECRET reason", staff));
    c = ok(addDocument(c, "SECRET file", "https://example.com/a", staff));
    c = ok(say(c, "messages", "Hello", staff));
    const seen = JSON.stringify(outsideView(c));
    expect(seen).not.toContain("SECRET");
    expect(seen).not.toContain("ownerId");
    expect(seen).toContain("Hello");
    expect(outsideView(ok(shareDocument(c, "d1", true, staff))).documents).toHaveLength(1);
  });
  it("does not show our own items before we send them", () => {
    expect(outsideView(fresh()).items.map((i) => i.title)).not.toContain("Agreed scope and exclusions");
  });
});

describe("opening", () => {
  const input = { typeId: "partner", scope: "s2-e03", party: " test party ", contact: "", ownerId: "commercial-lead" };
  it("refuses a second open case for the same party and episode, not for another episode", () => {
    expect(openCase([fresh()], input, staff)).toMatch(/already has an open case.*C-001/);
    expect(ok(openCase([fresh()], { ...input, scope: "s2-demo" }, staff)).code).toBe("C-002");
  });
  it("uses only real people, functions and earlier items in the templates", () => {
    for (const type of CASE_TYPES) {
      expect(FUNCTIONS.map((f) => f.name)).toContain(type.fn);
      for (const [, id] of type.stages) expect(PEOPLE.map((p) => p.id)).toContain(id);
      type.items.forEach(([title, stage, , , after], i) => {
        expect(type.stages[stage], title).toBeTruthy();
        if (after !== undefined) expect(after < i && type.items[after][1] <= stage, title).toBe(true);
      });
    }
  });
  it("shows a role only the cases of functions it may read", () => {
    const seen = SAMPLE_CASES.filter((c) => mayUseCase(SAMPLE_SETTINGS.grants, "creative", c, "read")).map((c) => c.typeId);
    expect(seen.sort()).toEqual(["artist", "vendor"]);
    expect(mayUseCase(SAMPLE_SETTINGS.grants, "creative", SAMPLE_CASES[1], "edit")).toBe(false);
  });
});
