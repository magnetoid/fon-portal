import { describe, expect, it } from "vitest";
import { editBooking, SAMPLE_ARTISTS as A, bookingById, type Artists } from "@/data/artists";
import { SAMPLE_CASES as C, type Act } from "@/data/cases";
import { acknowledge, affected, conflicts, conflictText, handOver, inControl, lastRelease, nowAndNext, openIncident, openIncidents, pendingHandover, recallHandover, release, releaseFile, removeBlock, saveBlock, showDay, shiftTime, takeOver, timetable, unreleased, updateIncident, waitingAcks, type Production } from "@/data/production";
import { SAMPLE_PRODUCTION as S } from "@/data/production-sample";
import { addUsual, cleared, decideGate, endsSoon, gateState, readinessSteps, reviewEvidence, sendEvidence, stateOf, unwaive, waive } from "@/data/readiness";
import { chargeOf, correctPass, decidePass, emptyDeal, endDeal, exportBatch, batchCsv, holdPlot, namesToAdd, nominate, recordAnswer, rowsToExport, saveCategory, saveDeal, saveOrganisation } from "@/data/site";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const TODAY = "2026-12-23";
const E = "s2-e03";
const by = (id: string): Act => ({ by: id, at: "2026-12-23T12:00:00.000Z" });
const me = by("production-lead");
const items = (s: Production, a: Artists = A) => timetable(s, a, C, TODAY, E);
const move = (id: string, stage: string, start: string, end: string) => ok(editBooking(A, id, { slot: { stage, start, end, zone: "Europe/Lisbon" } }, me));

describe("timetable", () => {
  it("reads sets from the bookings, also after midnight", () => {
    const all = items(S);
    expect(all.find((x) => x.id === "b1")).toMatchObject({ title: "Nova Prado", tentative: false, start: "2027-03-13T23:30" });
    expect(all.find((x) => x.id === "b1-change")).toMatchObject({ start: "2027-03-13T23:00", end: "2027-03-13T23:30" });
    expect(all.find((x) => x.id === "b3")!.tentative).toBe(true);
    expect(showDay("2027-03-14T00:30")).toBe("2027-03-13");
    expect(shiftTime("2027-03-14T00:10", -30)).toBe("2027-03-13T23:40");
  });
  it("names stage, curfew, person and equipment conflicts", () => {
    const texts = conflicts(items(S)).map(conflictText);
    expect(texts).toEqual(["Creative lead is needed at Soundcheck, Nova Prado and Screen test", "Dasha Lune and Oto Marin overlap on Garden stage", "Production lead is needed at Dasha Lune and Oto Marin"].filter((t) => texts.includes(t)));
    expect(texts).toHaveLength(2);
    const late = conflicts(items(S, move("b1", "Main stage", "2027-03-14T00:30", "2027-03-14T02:15"))).filter((c) => c.blocks);
    expect(late.map((c) => c.why)).toEqual(["curfew"]);
  });
  it("stops a release while two agreed things share a stage", () => {
    const s = ok(saveBlock(S, { ...S.blocks[3], id: "", stage: "main stage ", start: "2027-03-13T15:15" }));
    expect(release(s, E, items(s), 1, "", me)).toMatch(/overlap on Main stage\. Solve/);
  });
  it("releases only what changed, and asks the people it touches once", () => {
    expect(unreleased(S, items(S), E)).toEqual([{ id: "k2", title: "Doors open", text: ["Time: 13 Mar, 17:30 to 13 Mar, 18:00"], people: ["production-lead"] }]);
    const a = move("b1", "Garden stage", "2027-03-14T00:15", "2027-03-14T01:15");
    const before = lastRelease(S, E)!;
    const s = ok(release(S, E, items(S, a), 1, "", by("creative-lead")));
    const now = lastRelease(s, E)!;
    expect(now.changes.find((c) => c.id === "b1")!.text).toEqual(["Time: 13 Mar, 23:30 to 01:00 to 14 Mar, 00:15 to 01:15", "Stage: Main stage to Garden stage"]);
    expect(s.releases[0]).toBe(before);
    // The operator of a visual cue has to know about a new time as well.
    expect(affected(now)).toEqual(["production-lead", "creative-lead"]);
    const read = ok(acknowledge(s, now.id, me));
    expect(waitingAcks(lastRelease(read, E)!)).toEqual([]);
    expect(acknowledge(read, now.id, me)).toMatch(/Nothing here waits/);
    expect(acknowledge(read, before.id, me)).toMatch(/newer version/);
    expect(release(s, E, items(S, a), 1, "", me)).toMatch(/Version 2 was already released/);
    expect(release(s, E, items(S, a), 2, "", me)).toMatch(/Nothing changed/);
  });
  it("leaves holds out of a release and escapes names in the file", () => {
    expect(lastRelease(S, E)!.items.some((x) => x.tentative)).toBe(false);
    const r = lastRelease(S, E)!;
    const file = releaseFile({ ...r, items: [{ ...r.items[0], title: "<script>x</script>" }] }, "Lis & co");
    expect(file).not.toContain("<script>");
    expect(file).toContain("version 1");
  });
  it("shows what runs now and what is next", () => {
    const at = nowAndNext(items(S), Date.parse("2027-03-13T23:45:00Z"));
    expect(at.current.map((x) => x.id)).toEqual(["b1"]);
    expect(at.next!.title).toBe("Curfew");
    expect(nowAndNext(items(S), 0)).toEqual({ current: [], next: undefined });
  });
  it("refuses blocks that end before they start", () => {
    expect(saveBlock(S, { ...S.blocks[0], end: "2027-03-12T07:00" })).toMatch(/ends before/);
    expect(removeBlock(S, "k1").blocks).toHaveLength(5);
  });
});

describe("show day", () => {
  it("moves control only when the next person takes it", () => {
    const h = pendingHandover(S, E)!;
    expect(inControl(S, E)).toBe("production-lead");
    expect(takeOver(S, h.id, by("finance-lead"))).toMatch(/for Creative lead/);
    const s = ok(takeOver(S, h.id, by("creative-lead")));
    expect(inControl(s, E)).toBe("creative-lead");
    expect(openIncidents(s, E)[0].ownerId).toBe("creative-lead");
    expect(handOver(s, E, "finance-lead", "x", me)).toMatch(/Creative lead has control/);
    expect(inControl(ok(recallHandover(S, h.id, me)), E)).toBe("production-lead");
  });
  it("keeps every decision about an incident", () => {
    const one = ok(updateIncident(S, "i1", "Ask for a second bay.", "commercial-lead", false, me));
    expect(one.incidents[0].updates[0].text).toBe("Ask for a second bay. Now with Commercial lead.");
    expect(updateIncident(one, "i1", " ", "commercial-lead", true, me)).toMatch(/how it was solved/);
    const done = ok(updateIncident(one, "i1", "We have bay 2.", "commercial-lead", true, me));
    expect(openIncidents(done, E)).toHaveLength(0);
    expect(updateIncident(done, "i1", "More", "x", false, me)).toMatch(/closed/);
    expect(openIncident(S, { scope: E, title: "Rain", stage: "", ownerId: "production-lead", seen: "2027-01-01T10:00", zone: "Europe/Lisbon" }, me)).toMatch(/not come yet/);
  });
});

describe("readiness", () => {
  const id = (title: string) => S.requirements.find((r) => r.title === title)!.id;
  const get = (s: Production, title: string) => s.requirements.find((r) => r.id === id(title))!;
  const permit = "Event permit";
  const send = (s: Production, until: string | null) => ok(sendEvidence(s, id(permit), get(s, permit).evidence.length, { link: "https://example.com/p", until }, me));
  const review = (s: Production, yes: boolean) => reviewEvidence(s, id(permit), get(s, permit).evidence.length, yes, yes ? "" : "Wrong address", TODAY, me);
  it("clears only after a review, for a document that covers the event", () => {
    const sent = send(S, "2027-06-01");
    expect(stateOf(get(sent, permit), TODAY)).toBe("submitted");
    expect(cleared(get(sent, permit), TODAY)).toBe(false);
    expect(cleared(get(ok(review(sent, true)), permit), TODAY)).toBe(true);
    expect(review(send(S, "2027-03-01"), true)).toMatch(/too early/);
  });
  it("keeps the valid document while its replacement waits, and both versions", () => {
    let s = ok(review(send(S, "2027-03-20"), true));
    expect(endsSoon(get(s, permit), "2027-03-01")).toBe(true);
    s = send(s, "2028-03-20");
    expect(cleared(get(s, permit), TODAY)).toBe(true);
    s = ok(review(s, false));
    expect(stateOf(get(s, permit), TODAY)).toBe("returned");
    s = ok(review(send(s, "2028-03-20"), true));
    expect(endsSoon(get(s, permit), "2027-03-01")).toBe(false);
    expect(get(s, permit).evidence).toHaveLength(3);
    expect(gateState(s, "s2-demo", "doors", TODAY).total).toBe(0);
  });
  it("opens a gate only when nothing is open, and takes the yes back when a document ends", () => {
    expect(decideGate(S, E, "show", true, "", TODAY, me)).toMatch(/Still open: Sound limit agreed/);
    const w = ok(waive(S, id("Sound limit agreed"), "Indoor event", me));
    const go = ok(decideGate(w, E, "show", true, "", TODAY, me));
    expect(gateState(go, E, "show", TODAY)).toMatchObject({ stale: false, open: [] });
    expect(gateState(unwaive(go, id("Sound limit agreed")), E, "show", TODAY).stale).toBe(true);
    expect(decideGate(S, "s2-demo", "show", true, "", TODAY, me)).toMatch(/Add what/);
  });
  it("adds the usual list once and gives one next action", () => {
    expect(addUsual(S, E)).toMatch(/already on the list/);
    expect(ok(addUsual(S, "s2-demo")).requirements).toHaveLength(24);
    expect(readinessSteps(S, TODAY).map((x) => [x.text, x.ownerId])).toEqual([["Send a corrected document", "production-lead"], ["Review a document", "people-lead"]]);
  });
});

describe("site", () => {
  const name = () => "Oak & Canvas";
  it("lets only one trader have a plot at a time", () => {
    const s = ok(saveDeal(S, { ...emptyDeal(E, "v3"), rent: 300, agreed: true }));
    expect(holdPlot(s, "d2", { plotId: "p3", from: "2027-03-14", to: "2027-03-15" }, name)).toBe("Oak & Canvas has this plot from 12 Mar to 14 Mar.");
    expect(ok(holdPlot(s, "d2", { plotId: "p3", from: "2027-03-15", to: "2027-03-16" }, name)).deals[1].hold).toBeTruthy();
    expect(ok(holdPlot(ok(endDeal(s, "d1", "Withdrew")), "d2", { plotId: "p3", from: "2027-03-14", to: "2027-03-15" }, name)).deals[1].hold).toBeTruthy();
    expect(holdPlot(ok(saveDeal(S, emptyDeal(E, "v3"))), "d2", { plotId: "p1", from: "2027-03-14", to: "2027-03-15" }, name)).toMatch(/Agree the terms/);
  });
  it("charges the larger of the minimum and the share", () => {
    const d = S.deals[0];
    expect(chargeOf(d)).toBeNull();
    expect(chargeOf({ ...d, sales: 7000 })).toBe(700);
    expect(chargeOf({ ...d, sales: 3000, expenses: 900 })).toBe(500);
    expect(chargeOf({ ...d, sales: 7000, rent: 100 })).toBe(800);
    expect(ok(saveDeal(S, { ...d, share: 12 })).deals[0].agreed).toBe(false);
  });
});

describe("accreditation", () => {
  it("skips doubled names and keeps to the quota", () => {
    expect(namesToAdd(S, "o1", "ana  vale\nKim Oro\nkim oro\n")).toEqual({ fresh: ["Kim Oro"], doubled: 2 });
    expect(nominate(S, "o1", "Ana Vale", "")).toMatch(/already sent/);
    expect(decidePass(S, "n4", 1, "approved", "")).toMatch(/already uses every pass it has \(1\)/);
    expect(saveOrganisation(S, { ...S.organisations[1], quota: 0 })).toMatch(/1 passes are already approved/);
  });
  it("sends again only the row that was corrected", () => {
    expect(rowsToExport(S, E)).toEqual([]);
    let s = ok(correctPass(S, "n1", { name: "Ana Vale", role: "Stage hand" }));
    expect(rowsToExport(s, E)).toEqual([]);
    s = ok(decidePass(s, "n1", 2, "approved", ""));
    expect(rowsToExport(s, E).map((r) => r.key)).toEqual(["n1-z2"]);
    s = ok(exportBatch(s, E, me));
    expect(exportBatch(s, E, me)).toMatch(/already has everything/);
    s = ok(recordAnswer(s, "b2", ["n1-z2"], "accepted", ""));
    expect(recordAnswer(s, "b2", ["n1-z2"], "accepted", "")).toMatch(/already have an answer/);
    expect(s.batches[0].rows.find((r) => r.key === "n1-z2")!.answer).toBe("rejected");
  });
  it("tells the provider about a pass that ended, and about a changed name", () => {
    const gone = ok(decidePass(S, "n3", 1, "revoked", "Does not travel"));
    expect(rowsToExport(gone, E).map((r) => [r.key, r.action])).toEqual([["n3-z1", "revoke"]]);
    const other = ok(decidePass(ok(correctPass(S, "n3", { name: "Nova P. Prado", role: "" })), "n3", 2, "approved", ""));
    expect(rowsToExport(other, E).map((r) => [r.key, r.action, r.name])).toEqual([["n3-z1", "issue", "Nova P. Prado"]]);
  });
  it("does not widen approved passes, and exports only what the gate needs", () => {
    const s = ok(saveCategory(S, { ...S.categories[0], zoneIds: ["z1", "z2", "z3"] }));
    expect(s.nominations[0].zoneIds).toEqual(["z1", "z2"]);
    expect(JSON.stringify(batchCsv(S.batches[0]))).not.toMatch(/Booking agent|People lead/);
    expect(batchCsv(S.batches[0])[1].slice(0, 2)).toEqual(["ACC-001", 3]);
  });
});
