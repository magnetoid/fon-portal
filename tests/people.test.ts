import { describe, expect, it } from "vitest";
import { itemState, PARTY, SAMPLE_CASES, type Act, type Case } from "@/data/cases";
import { addSlot, answerOffer, appById, apply, book, candidateView, currentOffer, decideHours, endEngagement, enterHours, hiringSteps, hoursRows, isOpen, makeOffer, momentOf, moveTo, newVacancy, placesHeld, publicJob, readiness, review, SAMPLE_HIRING, saveShift, saveVacancy, slotOf, workedHours, workerOn, type Hiring, type NewApplication, type Shift } from "@/data/hiring";
import { addPerson, changePerson, leaveChart, newPerson, phoneDigits, placeIn, SAMPLE_PEOPLE, setPlace, teamCard } from "@/data/people";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const staff: Act = { by: "people-lead", at: "2026-12-23T10:00:00.000Z" };
const them: Act = { by: PARTY, at: "2026-12-23T11:00:00.000Z" };
const H = SAMPLE_HIRING;
const TODAY = "2026-12-23";
const form = (change: Partial<NewApplication> = {}): NewApplication => ({ vacancyId: "v2", name: "Nina Cole", email: "nina@example.com", phone: "", availability: "All dates", experience: "", portfolio: "", answers: [], ...change });
const terms = { start: "2027-03-10", end: "2027-03-14", fee: 200, per: "day" as const, terms: "Paid in 14 days." };
const place = (managerId: string | null, assistant = false, scope = "company") => ({ scope, managerId, assistant });

describe("the chart", () => {
  it("refuses a circle, also through other people", () => {
    expect(setPlace(SAMPLE_PEOPLE, "production-lead", place("crew-booker"))).toMatch(/circle/);
    expect(setPlace(SAMPLE_PEOPLE, "director", place("artist-liaison"))).toMatch(/circle/);
    expect(setPlace(SAMPLE_PEOPLE, "director", place("director"))).toMatch(/circle/);
  });
  it("does not let an assistant lead people", () => {
    expect(setPlace(SAMPLE_PEOPLE, "illustrator", place("director-assistant"))).toMatch(/assistant/);
    expect(setPlace(SAMPLE_PEOPLE, "creative-lead", place("director", true))).toMatch(/Move them first/);
  });
  it("keeps the company and each episode apart", () => {
    const moved = ok(setPlace(SAMPLE_PEOPLE, "artist-liaison", place("creative-lead", false, "s2-e03")));
    const person = moved.find((p) => p.id === "artist-liaison")!;
    expect(placeIn(person, "s2-e03")!.managerId).toBe("creative-lead");
    expect(placeIn(person, "company")!.managerId).toBe("production-lead");
  });
  it("does not remove somebody who still leads people", () => {
    expect(leaveChart(SAMPLE_PEOPLE, "production-lead", "company")).toMatch(/2 people report/);
    expect(ok(leaveChart(SAMPLE_PEOPLE, "illustrator", "company"))).toHaveLength(SAMPLE_PEOPLE.length);
  });
  it("adds a named person or an open position", () => {
    expect(addPerson(SAMPLE_PEOPLE, newPerson("x"), place(null))).toBe("Enter a name.");
    expect(ok(addPerson(SAMPLE_PEOPLE, { ...newPerson("x"), name: " Runner ", vacant: true }, place("production-lead"))).at(-1)!.name).toBe("Runner");
  });
  it("shows colleagues only what the person shares", () => {
    const p = { ...newPerson("x"), name: "X", email: "x@example.com", whatsapp: "+351 912 345 678" };
    expect(teamCard(p)).toMatchObject({ email: "", whatsapp: "" });
    expect(teamCard({ ...p, shareWhatsapp: true }).whatsapp).toBe("351912345678");
    expect(phoneDigits("0912 345")).toBe("");
    expect(changePerson(SAMPLE_PEOPLE, "creative-lead", { shareEmail: true })).toMatch(/before you share/);
  });
});

describe("open roles", () => {
  it("opens only when it is complete, and closes by date", () => {
    const v = { ...newVacancy(H, "s2-e03", "people-lead"), title: "Runner" };
    expect(saveVacancy(H, { ...v, state: "open" })).toBe("Before it opens, add a description, the working dates, a closing date, the fee.");
    expect(isOpen(H.vacancies[1], "2027-02-01")).toBe(true);
    expect(isOpen(H.vacancies[1], "2027-02-02")).toBe(false);
    expect(apply(H, form(), "2027-02-02", them)).toMatch(/does not take/);
    expect(apply(H, form({ vacancyId: "v3" }), TODAY, them)).toMatch(/does not take/);
  });
  it("does not go below the places already taken", () => {
    expect(saveVacancy(H, { ...H.vacancies[1], places: 1 })).toBe("2 places are already taken.");
  });
  it("does not publish staff fields", () => {
    expect(publicJob(H.vacancies[0])).not.toHaveProperty("ownerId");
  });
});

describe("applications", () => {
  it("keeps one active application for a role, and one person for two roles", () => {
    const once = ok(apply(H, form(), TODAY, them));
    expect(apply(once, form({ email: "NINA@example.com" }), TODAY, them)).toMatch(/already applied/);
    const twice = ok(apply(once, form({ vacancyId: "v1", answers: ["Pencil"] }), TODAY, them));
    expect(twice.candidates).toHaveLength(H.candidates.length + 1);
    const [a, b] = twice.applications.slice(-2);
    const moved = ok(moveTo(ok(moveTo(twice, a.id, "declined", staff)), b.id, "interview", staff));
    expect(candidateView(moved, appById(moved, a.id), staff.at).status).toBe("Not selected");
    expect(candidateView(moved, appById(moved, b.id), staff.at).status).toBe("Interview");
  });
  it("books one time, moves it, and gives it back on withdrawal", () => {
    let h = ok(moveTo(H, "a1", "interview", staff));
    h = ok(book(h, "a1", "s1", them));
    expect(book(h, "a2", "s1", them)).toMatch(/just taken/);
    h = ok(book(h, "a1", "s2", them));
    expect(h.slots.filter((s) => s.applicationId)).toEqual([expect.objectContaining({ id: "s2", applicationId: "a1" })]);
    h = ok(moveTo(h, "a1", "withdrawn", them));
    expect(slotOf(h, "a1")).toBeUndefined();
    expect(moveTo(h, "a1", "shortlist", staff)).toMatch(/apply again/);
  });
  it("refuses a time that has passed or is already listed", () => {
    expect(addSlot(H, "v1", "2026-12-01T10:00:00.000Z", staff)).toMatch(/not passed/);
    expect(addSlot(H, "v1", H.slots[0].at, staff)).toMatch(/already on the list/);
  });
  it("never shows reviews, other people or a hidden selection to the candidate", () => {
    const h = ok(review(ok(moveTo(H, "a1", "selected", staff)), "a1", 5, "SECRET", staff));
    const seen = candidateView(h, appById(h, "a1"), staff.at);
    expect(JSON.stringify(seen)).not.toMatch(/SECRET|Tomas|creative-lead/);
    expect(seen.status).toBe("In review");
  });
});

describe("offers", () => {
  it("does not promise the last place twice", () => {
    expect(placesHeld(H, "v2")).toBe(2);
    expect(moveTo(H, "a5", "selected", staff)).toMatch(/All 2 places are taken/);
  });
  it("answers only the newest version", () => {
    const h = ok(makeOffer(H, "a4", terms, staff));
    expect(answerOffer(h, SAMPLE_CASES, "a4", 1, "accepted", "", them)).toMatch(/version 2 replaced/);
    expect(currentOffer(appById(h, "a4"))!.fee).toBe(200);
  });
  it("opens one case without the fee, and refuses a second acceptance", () => {
    const first = ok(answerOffer(H, SAMPLE_CASES, "a4", 1, "accepted", "", them));
    expect(first.cases).toHaveLength(SAMPLE_CASES.length + 1);
    const c = first.cases.at(-1)!;
    expect(c).toMatchObject({ typeId: "crew", party: "Leo Marsh", contact: "Stage hand", stage: 1 });
    expect(c.items.slice(0, 3).map(itemState)).toEqual(["accepted", "accepted", "requested"]);
    expect(c.items[0].revisions[0].text).toContain("A-004, version 1");
    expect(JSON.stringify(c)).not.toMatch(/€|180/);
    expect(appById(first.hiring, "a4")).toMatchObject({ stage: "hired", caseId: c.id });
    expect(answerOffer(first.hiring, first.cases, "a4", 1, "accepted", "", them)).toMatch(/already accepted/);
    expect(moveTo(first.hiring, "a4", "declined", staff)).toMatch(/End the engagement/);
  });
  it("opens a second case when the person already works in the episode", () => {
    const h = ok(apply(H, form({ vacancyId: "v1", name: "Ana Vale", email: "ana.vale@example.com", answers: ["Ink"] }), TODAY, them));
    const id = h.applications.at(-1)!.id;
    const offered = ok(makeOffer(ok(moveTo(h, id, "selected", staff)), id, terms, staff));
    expect(ok(answerOffer(offered, SAMPLE_CASES, id, 1, "accepted", "", them)).cases.at(-1)!.party).toBe("Ana Vale (A-006)");
  });
  it("frees the place when the offer is declined or the person leaves", () => {
    const declined = ok(answerOffer(H, SAMPLE_CASES, "a4", 1, "declined", "", them));
    expect(placesHeld(declined.hiring, "v2")).toBe(1);
    const left = ok(endEngagement(H, SAMPLE_CASES, "a3", "Moved away", staff));
    expect(placesHeld(left.hiring, "v2")).toBe(1);
    expect(left.cases.find((c) => c.id === "c5")!.outcome!.kind).toBe("cancelled");
    expect(workerOn(left.hiring.shifts[0], left.cases)).toBeUndefined();
  });
  it("cannot revive an offer after the selection changed", () => {
    const h = ok(moveTo(ok(moveTo(H, "a4", "reserve", staff)), "a4", "selected", staff));
    expect(answerOffer(h, SAMPLE_CASES, "a4", 1, "accepted", "", them)).toMatch(/no offer/);
  });
});

describe("shifts and hours", () => {
  const shift = (change: Partial<Shift>): Shift => ({ ...H.shifts[1], ...change });
  it("refuses two shifts at once and a person without an agreement here", () => {
    expect(ok(saveShift(H, SAMPLE_CASES, shift({ caseId: "c5" }))).shifts[1].caseId).toBe("c5");
    expect(saveShift(H, SAMPLE_CASES, shift({ caseId: "c5", start: "2027-03-12T15:00" }))).toMatch(/already works then/);
    expect(saveShift(H, SAMPLE_CASES, shift({ caseId: "c5", scope: "s2-demo" }))).toMatch(/no active agreement/);
    expect(saveShift(H, SAMPLE_CASES, shift({ end: "2027-03-12T10:00" }))).toMatch(/ends before/);
  });
  it("counts real hours when the clock changes in the night", () => {
    const night = { start: "2027-03-27T22:00", end: "2027-03-28T06:00", pause: 0 };
    expect(workedHours(night, "Europe/Lisbon")).toBe(7);
    expect(workedHours({ start: "2027-10-30T22:00", end: "2027-10-31T06:00", pause: 30 }, "Europe/Lisbon")).toBe(8.5);
    expect(momentOf("2027-07-01T12:00", "Europe/Lisbon")).toBe(Date.parse("2027-07-01T11:00Z"));
  });
  it("keeps one payable row for a shift after a correction", () => {
    const input = { start: "2027-03-12T08:00", end: "2027-03-12T17:00", pause: 60, expenses: 0, receipt: "", note: "" };
    let h: Hiring = ok(enterHours(H, SAMPLE_CASES, "t1", input, staff));
    expect(hoursRows(h, SAMPLE_CASES, "all")).toHaveLength(1);
    h = ok(decideHours(h, "t1", 1, "approved", ""));
    expect(enterHours(h, SAMPLE_CASES, "t1", input, staff)).toMatch(/Return them first/);
    h = ok(decideHours(h, "t1", 1, "returned", "One hour less"));
    h = ok(enterHours(h, SAMPLE_CASES, "t1", { ...input, end: "2027-03-12T16:00" }, staff));
    expect(decideHours(h, "t1", 1, "approved", "")).toMatch(/changed in the meantime/);
    h = ok(decideHours(h, "t1", 2, "approved", ""));
    const rows = hoursRows(h, SAMPLE_CASES, "s2-e03");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual(expect.arrayContaining(["Ana Vale", 7, "€180 per day"]));
    expect(enterHours(H, SAMPLE_CASES, "t1", { ...input, expenses: 12 }, staff)).toMatch(/receipt/);
  });
  it("shows each part of the preparation by itself", () => {
    const c = SAMPLE_CASES.find((x) => x.id === "c5") as Case;
    expect(readiness(c, H).filter((r) => r.done).map((r) => r.label)).toEqual(["Badge", "Shift"]);
  });
});

it("tells the owner what waits, until it is done", () => {
  expect(hiringSteps(H, "creative-lead").map((s) => s.text)).toEqual(["1 new application to review"]);
  expect(hiringSteps(ok(moveTo(H, "a1", "shortlist", staff)), "creative-lead")).toEqual([]);
});
