import { describe, expect, it } from "vitest";
import { paperOf, agree, announcement, answerApproval, approvalState, artistSteps, artistView, askApproval, bookingById, caseOf, clashes, cueState, daySheet, editBooking, endBooking, issue, passCue, payments, placeHold, respond, revoke, SAMPLE_ARTISTS, saveCue, saveDraft, saveOutput, setDay, sheetState, startBooking, statusOf, whyNot, type Artists, type Terms } from "@/data/artists";
import { decide, isPrivate, itemNamed, itemState, PARTY, SAMPLE_CASES, submit, type Act, type Case } from "@/data/cases";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const TODAY = "2026-12-23";
const staff: Act = { by: "artist-liaison", at: "2026-12-23T10:00:00.000Z" };
const them: Act = { by: PARTY, at: "2026-12-23T11:00:00.000Z" };
const S = SAMPLE_ARTISTS;
const status = (s: Artists, id: string, cases: Case[] = SAMPLE_CASES, day = TODAY) => statusOf(bookingById(s, id), cases, day);
const terms: Terms = { ...S.bookings[0].offers[0].terms, fee: 1000, deposit: 400 };
const offer = (s: Artists, id: string, t = terms) => ok(issue(ok(saveDraft(s, id, t)), id, bookingById(s, id).offers.length, "Letter", TODAY, staff));

describe("holds", () => {
  it("never look confirmed, and end on their day", () => {
    expect(status(S, "b3")).toBe("hold");
    expect(status(S, "b3", SAMPLE_CASES, "2027-01-11")).toBe("hold-expired");
    expect(announcement(bookingById(S, "b3"), SAMPLE_CASES, "2027-03-01")).toMatch(/signed contract/);
  });
  it("show who else wants the time, with one priority each", () => {
    expect(clashes(S, bookingById(S, "b3")).map((b) => b.artist)).toEqual(["Oto Marin"]);
    expect(placeHold(S, "b4", { priority: 1, expires: "2027-01-10" }, TODAY, SAMPLE_CASES, staff)).toMatch(/Dasha Lune already has priority 1/);
    expect(placeHold(S, "b4", { priority: 1, expires: "2026-01-10" }, TODAY, SAMPLE_CASES, staff)).toMatch(/not passed/);
  });
});

describe("offers", () => {
  it("keeps the letterhead of every version, also after the letterhead changed", () => {
    const old = { company: "Old", identity: "", header: "", footer: "", pages: "of" as const }, next = { ...old, company: "New" };
    const send = (x: Artists, paper: typeof old) => ok(issue(ok(saveDraft(x, "b3", terms)), "b3", bookingById(x, "b3").offers.length, "Letter", TODAY, staff, paper));
    const n = bookingById(S, "b3").offers.length, sent = send(send(send(S, old), { ...old }), next), { offers } = bookingById(sent, "b3");
    expect([1, 2, 3].map((k) => paperOf(offers, n + k)?.company)).toEqual(["Old", "Old", "New"]);
    // The same letterhead is not kept twice.
    expect(offers.slice(n).map((o) => !!o.paper)).toEqual([true, false, true]);
    expect(artistView(sent, bookingById(sent, "b3")).offer?.paper?.company).toBe("New");
  });

  it("need complete terms and a set", () => {
    const s = ok(startBooking(S, { ...S.bookings[2], artist: "New Act", slot: { stage: "", start: "", end: "", zone: "Europe/Lisbon" } }, staff));
    expect(issue(ok(saveDraft(s, "b5", terms)), "b5", 0, "", TODAY, staff)).toMatch(/stage and the time/);
    expect(issue(ok(saveDraft(S, "b3", { ...terms, deposit: 2000 })), "b3", 0, "", TODAY, staff)).toMatch(/between 0 and the fee/);
    expect(issue(ok(saveDraft(S, "b3", { ...terms, expires: "2026-12-01" })), "b3", 0, "", TODAY, staff)).toMatch(/has passed/);
  });
  it("bind only the newest version", () => {
    const s = offer(offer(S, "b3"), "b3", { ...terms, fee: 1100 });
    expect(respond(s, "b3", 1, "accepted", {}, "", TODAY, them)).toMatch(/version 2 replaced/);
    expect(status(ok(respond(s, "b3", 2, "accepted", {}, "", TODAY, them)), "b3")).toBe("answered");
    expect(respond(s, "b3", 2, "accepted", {}, "", "2027-02-01", them)).toMatch(/expired/);
    expect(status(s, "b3", SAMPLE_CASES, "2027-02-01")).toBe("offer-expired");
  });
  it("keep the old terms readable after a counteroffer", () => {
    const b = bookingById(S, "b2");
    expect(b.offers.map((o) => [o.from, o.terms.fee, o.answer])).toEqual([["fon", 2400, "countered"], ["them", 2800, null]]);
    expect(respond(S, "b2", 2, "accepted", {}, "", TODAY, them)).toMatch(/already answered/);
  });
  it("do not overwrite a counteroffer nobody read", () => {
    expect(issue(ok(saveDraft(S, "b2", terms)), "b2", 1, "", TODAY, staff)).toMatch(/arrived in the meantime/);
  });
  it("become one deal with one case and one payment schedule", () => {
    expect(agree(offer(S, "b3"), SAMPLE_CASES, "b3", 1, staff)).toMatch(/has not accepted/);
    const r = ok(agree(S, SAMPLE_CASES, "b2", 2, staff));
    expect(r.cases).toHaveLength(SAMPLE_CASES.length + 1);
    const c = r.cases.at(-1)!;
    expect(c).toMatchObject({ typeId: "artist", party: "Kilo Waves", stage: 1 });
    expect(JSON.stringify(c)).not.toMatch(/2800|2,800|€/);
    expect(payments(bookingById(r.artists, "b2")).map((p) => p.amount)).toEqual([1200, 1600]);
    expect(agree(r.artists, r.cases, "b2", 2, staff)).toMatch(/already agreed/);
    expect(status(r.artists, "b2", r.cases)).toBe("contracting");
  });
  it("cannot sell the same time twice", () => {
    let s = ok(respond(offer(S, "b3"), "b3", 1, "accepted", {}, "", TODAY, them));
    s = ok(respond(offer(s, "b4"), "b4", 1, "accepted", {}, "", TODAY, them));
    const first = ok(agree(s, SAMPLE_CASES, "b3", 1, staff));
    expect(agree(first.artists, first.cases, "b4", 1, staff)).toMatch(/Dasha Lune already has this time/);
    const moved = { ...bookingById(S, "b1").slot, start: "2027-03-13T22:00" };
    const second = ok(agree(S, SAMPLE_CASES, "b2", 2, staff));
    expect(editBooking(second.artists, "b1", { slot: moved }, staff)).toMatch(/Kilo Waves already has this time/);
  });
  it("are withdrawn when the set moves before a deal", () => {
    const s = ok(editBooking(offer(S, "b3"), "b3", { slot: { ...bookingById(S, "b3").slot, stage: "Tent" } }, staff));
    expect(respond(s, "b3", 1, "accepted", {}, "", TODAY, them)).toMatch(/no offer/);
  });
});

describe("confirmed sets", () => {
  it("are announced only after the contract and the agreed day", () => {
    const b = bookingById(S, "b1");
    expect(status(S, "b1")).toBe("confirmed");
    expect(announcement(b, SAMPLE_CASES, TODAY)).toBe("From 20 Jan 2027.");
    expect(announcement(b, SAMPLE_CASES, "2027-01-20")).toEqual({ artist: "Nova Prado", stage: "Main stage", date: "2027-03-13" });
    const c = caseOf(b, SAMPLE_CASES)!;
    const reopened = ok(decide(c, itemNamed(c, "Signed contract")!.id, 1, "returned", "A page is missing", staff));
    expect(status(S, "b1", [reopened])).toBe("contracting");
    const ended = ok(endBooking(S, SAMPLE_CASES, "b1", "Illness", staff));
    expect(announcement(bookingById(ended.artists, "b1"), ended.cases, "2027-02-01")).toBe("This booking has ended.");
    expect(payments(bookingById(ended.artists, "b1"))).toEqual([]);
    expect(ended.cases.find((x) => x.id === "c3")!.outcome!.kind).toBe("cancelled");
  });
  it("mark the day sheet as old when the set or the travel changes, and nothing else", () => {
    let s = ok(setDay(S, "b1", { pickup: "18:00", loadIn: "19:00", soundcheck: "20:00", contact: "Stage manager" }, staff));
    let c = caseOf(bookingById(s, "b1"), SAMPLE_CASES)!;
    const item = (t: string) => itemNamed(c, t)!;
    const travel = (text: string) => { const n = item("Travel and transfers").revisions.length; c = ok(submit(c, item("Travel and transfers").id, n, { text, link: "" }, them)); c = ok(decide(c, item("Travel and transfers").id, n + 1, "accepted", "", staff)); };
    c = ok(decide(c, item("Technical rider and stage plot").id, 1, "accepted", "", staff));
    travel("Terminal 1.");
    c = ok(submit(c, item("Day sheet").id, 0, { text: daySheet(bookingById(s, "b1"), c), link: "" }, staff));
    expect(sheetState(bookingById(s, "b1"), c)).toBe("current");
    travel("New flight.");
    expect(sheetState(bookingById(s, "b1"), c)).toBe("old");
    expect(itemState(item("Technical rider and stage plot"))).toBe("accepted");
    c = ok(submit(c, item("Day sheet").id, 1, { text: daySheet(bookingById(s, "b1"), c), link: "" }, staff));
    s = ok(editBooking(s, "b1", { slot: { ...bookingById(s, "b1").slot, end: "2027-03-14T01:30" } }, staff));
    expect(sheetState(bookingById(s, "b1"), c)).toBe("old");
    expect(daySheet(bookingById(s, "b1"), c)).toContain("23:30 to 01:30 next day");
  });
  it("keep contracts and travel private in the case", () => {
    const c = SAMPLE_CASES.find((x) => x.id === "c3")!;
    expect(c.items.filter((i) => isPrivate(c, i)).map((i) => i.title)).toEqual(["Signed contract", "Travel and transfers", "Touring party and rooms", "Hospitality", "Final invoice"]);
  });
});

describe("approvals", () => {
  const poster = S.approvals[1];
  it("count for one version, its channels and its dates", () => {
    const photo = S.approvals[0];
    expect(whyNot(S, photo, "Website", TODAY)).toBe("");
    expect(whyNot(S, photo, "Paid ads", TODAY)).toBe("Not approved for Paid ads.");
    expect(whyNot(S, photo, "Website", "2027-05-01")).toMatch(/Only until/);
    expect(approvalState(photo, "2027-05-01")).toBe("expired");
    const again = ok(askApproval(S, { ...photo, seen: 1, link: "https://example.com/recut", use: photo.versions[0].use }, staff));
    expect(whyNot(again, again.approvals[0], "Website", TODAY)).toMatch(/not approved this version/);
    expect(answerApproval(again, "p1", 1, "approved", "")).toMatch(/Version 2 replaced/);
    expect(whyNot(S, ok(revoke(S, "p1", "Asked by the artist")).approvals[0], "Website", TODAY)).toMatch(/ended/);
  });
  it("end with a cancelled booking", () => {
    const { artists } = ok(endBooking(S, SAMPLE_CASES, "b1", "Illness", staff));
    expect(whyNot(artists, artists.approvals[0], "Website", TODAY)).toBe("The booking has ended.");
  });
  it("need a reason when they are sent back", () => {
    expect(answerApproval(S, poster.id, 1, "changes", " ")).toBe("Say what should change.");
    const s = ok(answerApproval(S, poster.id, 1, "changes", "Bigger name"));
    expect(artistSteps(s, SAMPLE_CASES, TODAY, "artist-liaison").map((x) => x.text)).toContain("Change what the artist sent back");
  });
});

describe("visuals", () => {
  it("need a new test when the file or the screens change", () => {
    let s = ok(passCue(S, "q1", staff));
    expect(cueState(s, s.cues[0])).toBe("ready");
    const same = ok(saveCue(s, { ...s.cues[0], title: "Opening" }));
    expect(cueState(same, same.cues[0])).toBe("ready");
    const file = ok(saveCue(s, { ...s.cues[0], link: "https://example.com/loop-2" }));
    expect(cueState(file, file.cues[0])).toBe("again");
    s = ok(saveOutput(s, { ...s.outputs[0], map: "Two side screens" }));
    expect(cueState(s, s.cues[0])).toBe("again");
  });
  it("need a fallback and a known screen", () => {
    expect(passCue(ok(saveCue(S, { ...S.cues[0], fallback: "" })), "q1", staff)).toMatch(/if this file fails/);
    const s = ok(saveCue(S, { ...S.cues[0], id: null, bookingId: "b3" }));
    expect(cueState(s, s.cues[1])).toBe("no-output");
  });
});

it("shows the artist one booking and nothing from the staff", () => {
  const seen = JSON.stringify(artistView(S, bookingById(S, "b3")));
  expect(seen).not.toMatch(/First choice|Oto|priority/);
  expect(artistView(ok(saveDraft(S, "b3", terms)), bookingById(S, "b3")).offer).toBeNull();
  expect(JSON.stringify(artistView(S, bookingById(S, "b1")))).not.toMatch(/Kilo|2800/);
});
it("shows the artist the new time after an agreed set moves", () => {
  const b = bookingById(S, "b1"), before = artistView(S, b);
  const s = ok(editBooking(S, "b1", { slot: { ...b.slot, end: "2027-03-14T01:30" } }, staff));
  const after = artistView(s, bookingById(s, "b1"));
  expect(before.moved).toBe("");
  expect(after.set).toContain("01:30");
  expect(after.moved).toBe(before.set);
});
it("tells the owner what waits", () => {
  expect(artistSteps(S, SAMPLE_CASES, TODAY, "").map((x) => `${x.artist}: ${x.text}`)).toEqual(["Kilo Waves: Answer the counteroffer"]);
});
