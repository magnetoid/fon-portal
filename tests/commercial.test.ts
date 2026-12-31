import { describe, expect, it } from "vitest";
import { SAMPLE_CASES as C, type Act } from "@/data/cases";
import { placeProgress, placeRows, placesCsv, acceptIntake, addOpportunity, addProof, addProposal, answerProof, checkProof, CHECKS, claim, commercialSteps, drift, dutiesFromSetup, endDeal, editOpportunity, handOffAccount, holdPlaces, isSigned, opportunity, paymentState, plainName, proposalState, relatedCompanies, requestDeck, reviewProposal, saveAccount, savePlacement, saveScope, scopeChanges, sendProposal, setStage, sponsorView, stockOf, stop, submitIntake, totals, waiveBenefit, win, type Commercial } from "@/data/commercial";
import { SAMPLE_COMMERCIAL as S } from "@/data/commercial-sample";
import { mayReceive, SAMPLE_CONSENT as K, saveWording, signUp, withdraw } from "@/data/consent";
import { SAMPLE_EPISODES } from "@/data/setup";
import type { WorkItem } from "@/data/work";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const T = "2026-12-24";
const E = "s2-e03";
const act: Act = { by: "creative-lead", at: "2026-12-24T12:00:00.000Z" };
const o = (s: Commercial, id: string) => opportunity(s, id);

describe("one company, one owner", () => {
  it("finds the same company under another spelling, name or website", () => {
    expect([plainName("Sunny Drinks, Lda."), plainName("SUNNY-DRINKS")]).toEqual(["sunnydrinks", "sunnydrinks"]);
    expect(claim(S, "Sunny-Drinks Ltd", E, act)).toBe("Sunny Drinks is already here. Commercial lead owns the relationship.");
    expect(claim(S, "sunny drinks iberia", E, act)).toMatch(/already here/);
    expect(saveAccount(S, { ...S.accounts[0], id: "", name: "Other", aliases: "", domain: "https://www.sunnydrinks.example/about" })).toMatch(/already here/);
    expect(relatedCompanies(S, "Rede").map((a) => a.name)).toEqual(["Tram Mobility"]);
    expect(plainName("The Group")).toBe("thegroup");
  });
  it("lets one company have several episodes, but not the same opportunity twice", () => {
    const s = ok(addOpportunity(S, { accountId: "a1", scope: "s2-demo", title: "Drinks partner" }, act));
    expect(addOpportunity(s, { accountId: "a1", scope: "s2-demo", title: "drinks partner" }, act)).toMatch(/already open: S-004/);
  });
  it("hands over the whole relationship with a reason", () => {
    expect(handOffAccount(S, "a3", "creative-lead", "", act)).toMatch(/Say why/);
    const s = ok(handOffAccount(S, "a3", "creative-lead", "Knows them", act));
    expect(s.accounts[2].ownerId).toBe("creative-lead");
    expect(o(s, "o3").notes.at(-1)!.text).toMatch(/Commercial lead handed .* Creative lead: Knows them/);
    expect(o(s, "o3").notes).toHaveLength(o(S, "o3").notes.length + 1);
  });
});

describe("the sale", () => {
  const input = { objective: "Show the night ride", due: "2027-01-08", ownerId: "creative-lead" };
  it("makes one Creative task for one deck request", () => {
    const first = ok(requestDeck(S, [], "o3", input, act));
    expect(first.task).toMatchObject({ department: "Creative", status: "requested", scope: E, title: "Sponsorship deck for Tram Mobility" });
    expect(o(first.commercial, "o3").stage).toBe("deck");
    expect(requestDeck(first.commercial, [first.task], "o3", input, act)).toBe("The deck was already requested. Creative lead has the task, due 8 Jan.");
    const done: WorkItem = { ...first.task, status: "done" };
    expect(ok(requestDeck(first.commercial, [done], "o3", input, act)).task.id).toBe("deck-o3-2");
  });
  it("sends only a reviewed version, and never the older one", () => {
    expect(sendProposal(S, "o2", 1, "a@example.com", T, act)).toMatch(/approve this version/);
    expect(reviewProposal(S, "o2", 1, true, CHECKS.slice(1), "", act)).toBe("Not checked yet: Names and event facts.");
    let s = ok(reviewProposal(S, "o2", 1, true, CHECKS, "", act));
    s = ok(sendProposal(s, "o2", 1, "a@example.com", T, act));
    expect(sendProposal(s, "o2", 1, "A@example.com", T, act)).toMatch(/already has/);
    const p = o(s, "o2").proposals[0];
    s = ok(addProposal(s, "o2", 1, { ...p, cash: 4000 }, act));
    expect(o(s, "o2").proposals[0]).toBe(p);
    expect(o(s, "o2").proposals.map((x) => proposalState(o(s, "o2"), x))).toEqual(["replaced", "review"]);
    expect(sendProposal(s, "o2", 1, "b@example.com", T, act)).toMatch(/newer version/);
    expect(addProposal(s, "o2", 1, p, act)).toMatch(/Version 2 was already added/);
  });
  it("keeps stages that follow from work out of reach", () => {
    expect(setStage(S, "o3", "won", act)).toMatch(/follows from/);
    expect(setStage(S, "o1", "backlog", act)).toMatch(/is won/);
    expect(stop(S, "o3", "paused", "January", T, T, act)).toMatch(/later day/);
  });
});

describe("places", () => {
  it("counts proposed, held and sold apart", () => {
    expect(stockOf(S, "p1", T)).toEqual({ proposed: 1, held: 1, sold: 1, delivered: 0, available: 0 });
    expect(stockOf(S, "p1", "2027-02-01")).toMatchObject({ held: 0, available: 1 });
    expect(savePlacement(S, { ...S.placements[0], total: 1 }, T)).toBe("2 are already held or sold.");
  });
  const third = (s: Commercial, category = "", exclusive = false) => {
    const next = ok(editOpportunity(s, "o3", { category, exclusive }, T));
    return ok(addProposal(next, "o3", 0, { link: "https://example.com/d", lines: [{ placementId: "p1", quantity: 1 }], cash: 100, contra: 0, inKind: 0, validUntil: null }, act));
  };
  it("does not hold more than there is, and gives places back when a deal is lost", () => {
    const s = third(S);
    expect(holdPlaces(s, "o3", "2027-01-10", T, act)).toBe("Bar signage, Main bar: only 0 left.");
    const lost = ok(stop(s, "o2", "lost", "No budget", null, T, act));
    expect(ok(holdPlaces(lost, "o3", "2027-01-10", T, act)).opportunities[2].hold).toBeTruthy();
  });
  it("respects exclusivity from both sides", () => {
    const free = ok(savePlacement(S, { ...S.placements[0], total: 5 }, T));
    expect(holdPlaces(third(free, "soft drinks"), "o3", "2027-01-10", T, act)).toMatch(/Sunny Drinks already has a place for soft drinks/);
    expect(holdPlaces(third(free, "Beer", true), "o3", "2027-01-10", T, act)).toMatch(/Hoply Brewing already has/);
    expect(typeof holdPlaces(third(free, "Beer"), "o3", "2027-01-10", T, act)).toBe("object");
  });
  it("ends a hold when the package changes", () => {
    const s = ok(addProposal(S, "o2", 1, { ...o(S, "o2").proposals[0], lines: [{ placementId: "p3", quantity: 1 }] }, act));
    expect(o(s, "o2").hold).toBeNull();
  });
});

describe("the deal", () => {
  const ready = ok(sendProposal(ok(reviewProposal(S, "o2", 1, true, CHECKS, "", act)), "o2", 1, "a@example.com", T, act));
  const pay = (amount: number) => ({ due: null, payments: [{ label: "All", amount, when: "delivered" as const, due: null }] });
  it("opens the case and the benefits from the sent version", () => {
    expect(win(S, C, "o2", 1, pay(5000), T, act)).toMatch(/not received/);
    expect(win(ready, C, "o2", 1, pay(4999), T, act)).toBe("The payments have to add up to 5000 EUR.");
    const r = ok(win(ready, C, "o2", 1, pay(5000), T, act));
    expect(r.cases.at(-1)).toMatchObject({ typeId: "sponsor", party: "Hoply Brewing" });
    expect(o(r.commercial, "o2").deal!.benefits.map((b) => [b.title, b.quantity])).toEqual([["Bar signage, Main bar", 1], ["Screen rotation, Main stage", 2]]);
    expect(stockOf(r.commercial, "p1", T)).toMatchObject({ held: 0, sold: 2, available: 0 });
    expect(win(r.commercial, r.cases, "o2", 1, pay(5000), T, act)).toBe("This deal is won. Changes go through its case.");
  });
  it("asks for money only after the signature and the last benefit", () => {
    const deal = o(S, "o1").deal!;
    expect(isSigned(o(S, "o1"), C)).toBe(true);
    expect(deal.payments.map((p) => paymentState(o(S, "o1"), p, C, T).text)).toEqual(["Ready to invoice", "Waits for 3 benefits"]);
    expect(paymentState(o(S, "o1"), deal.payments[0], [], T).ready).toBe(false);
    let s = S;
    for (const id of ["b1", "b3"]) { s = ok(addProof(s, "o1", id, "https://example.com/x", act)); const n = o(s, "o1").deal!.benefits.find((b) => b.id === id)!.proofs.length; expect(answerProof(s, "o1", id, n, "accepted", "", act)).toMatch(/not seen/); s = ok(answerProof(ok(checkProof(s, "o1", id, n, act)), "o1", id, n, "accepted", "", act)); }
    expect(paymentState(o(s, "o1"), deal.payments[1], C, T).text).toBe("Waits for 1 benefit");
    s = ok(waiveBenefit(s, "o1", "b2", "Two more posts instead", act));
    expect(paymentState(o(s, "o1"), deal.payments[1], C, T).ready).toBe(true);
  });
  it("shows the sponsor only checked proofs, and no prices or notes", () => {
    const s = ok(addProof(S, "o1", "b1", "https://example.com/secret", act));
    const text = JSON.stringify(sponsorView(s, o(s, "o1")));
    expect(text).not.toMatch(/secret|4000|1500|Won|handed/);
    expect(text).toMatch(/first-post/);
  });
  it("ends together with its case and frees the places", () => {
    expect(endDeal(S, C, "o1", "", act)).toMatch(/Say why/);
    const r = ok(endDeal(S, C, "o1", "They withdrew", act));
    expect(r.cases.find((c) => c.id === "c4")!.outcome).toMatchObject({ kind: "cancelled", reason: "They withdrew" });
    expect(stockOf(r.commercial, "p1", T)).toMatchObject({ sold: 0, available: 1 });
    expect(paymentState(o(r.commercial, "o1"), o(r.commercial, "o1").deal!.payments[0], r.cases, T).ready).toBe(false);
    expect(commercialSteps(r.commercial, T, "marketing-lead")).toEqual([]);
    expect(totals(r.commercial.opportunities)[0].cash).toBe(0);
  });
  it("keeps money, contra and services apart", () => {
    expect(totals(S.opportunities)).toEqual([{ currency: "EUR", open: 9000, cash: 4000, contra: 1500, inKind: 0 }]);
  });
});

describe("partners", () => {
  const v1 = S.agreements[0].versions[0];
  const next = { name: v1.name, from: v1.from, share: 10, duties: [], extra: "One shared workshop\nPosters", decides: v1.decides };
  it("keeps the earlier scope and lists the differences", () => {
    expect(saveScope(S, "c1", 0, next, act)).toMatch(/Version 1 was already saved/);
    const s = ok(saveScope(S, "c1", 1, next, act));
    expect(s.agreements[0].versions[0]).toBe(v1);
    expect(scopeChanges(v1, s.agreements[0].versions[1])).toEqual(["Added: Posters", "Removed: Joint promotion in their newsletter", "Removed: Step-free entrance for the workshop", "Revenue share changed"]);
  });
  it("reads duties from Setup and reports when Setup changed later", () => {
    const e = { ...SAMPLE_EPISODES[1], holders: { "Site & technical production": "Local Hero" as const, Merchandise: "FoN" as const } };
    expect(dutiesFromSetup(e, "local-hero")).toEqual(["Site & technical production"]);
    expect(dutiesFromSetup(e, "partner")).toEqual([]);
    expect(drift({ ...v1, duties: ["Merchandise"] }, ["Site & technical production"])).toEqual({ added: ["Site & technical production"], removed: ["Merchandise"] });
  });
  it("answers a form once", () => {
    const again = { scope: E, organisation: "BAIRRO radio", email: "x@example.com", duties: [], text: "" };
    expect(submitIntake(S, again, act)).toMatch(/already have your form/);
    const r = ok(acceptIntake(S, C, "i1", "partner", "commercial-lead", act));
    expect(r.cases.at(-1)).toMatchObject({ party: "Bairro Radio", typeId: "partner" });
    expect(acceptIntake(r.commercial, r.cases, "i1", "partner", "commercial-lead", act)).toMatch(/already answered/);
  });
  it("lists one step for each thing that waits", () => {
    expect(commercialSteps(S, T, "").map((x) => [x.text, x.ownerId])).toEqual([["Correct a delivered benefit", "marketing-lead"], ["Review a proposal", "commercial-lead"], ["Call about night rides", "commercial-lead"], ["Answer a partner form", "commercial-lead"], ["Answer a guest access request", "production-lead"]]);
  });
});

describe("consent", () => {
  it("keeps one person with two interests, and withdraws one channel only", () => {
    const [mira] = K.contacts;
    expect(K.contacts).toHaveLength(2);
    expect(mira.interests.map((i) => i.scope)).toEqual(["s2-e03", "s2-demo"]);
    expect([mayReceive(mira, "email"), mayReceive(mira, "whatsapp"), mayReceive(mira, "sms")]).toEqual([true, false, false]);
    expect(withdraw(K, "k1", "whatsapp", "x", act)).toMatch(/no permission/);
    expect(mira.records.filter((r) => r.channel === "whatsapp").map((r) => r.granted)).toEqual([true, false]);
  });
  const form = { email: "mira.fan@example.com", phone: "", channels: ["photo" as const], scope: E, source: "Form" };
  it("does not read an empty box as a withdrawal", () => {
    expect(mayReceive(ok(signUp(K, form, act)).contacts[0], "email")).toBe(true);
    expect(signUp(K, { ...form, channels: ["sms"] }, act)).toMatch(/phone number/);
  });
  it("does not carry a permission to a new number", () => {
    const s = ok(signUp(K, { ...form, phone: "00351 910 000 001", channels: ["sms"] }, act));
    expect(mayReceive(s.contacts[0], "sms")).toBe(true);
    const moved = ok(signUp(s, { ...form, phone: "+351910000002" }, act));
    expect(mayReceive(moved.contacts[0], "sms")).toBe(false);
  });
  it("keeps the wording each person agreed to", () => {
    const s = ok(signUp(ok(saveWording(K, "email", "New sentence", act)), { ...form, email: "new@example.com", channels: ["email"] }, act));
    expect([s.contacts[0].records[0].wording, s.contacts[2].records[0].wording]).toEqual([1, 2]);
  });
});

describe("places across sponsors", () => {
  it("shows each place once for each sponsor, with its state", () => {
    const list = placeRows(S, T);
    expect(list.filter((x) => x.o.id === "o1").map((x) => x.quantity)).toHaveLength(o(S, "o1").deal!.benefits.length);
    expect(new Set(list.filter((x) => x.o.id === "o2").map((x) => x.state))).toEqual(new Set(["held"]));
    expect(new Set(placeRows({ ...S, opportunities: S.opportunities.map((x) => ({ ...x, hold: null })) }, T).filter((x) => x.o.id === "o2").map((x) => x.state))).toEqual(new Set(["proposed"]));
    expect(placesCsv(list, () => "E03").split("\n")[0]).toMatch(/Sponsor/);
  });
  it("counts what was delivered, without what was agreed instead", () => {
    expect(placeProgress([{ done: true, instead: "" }, { done: false, instead: "" }, { done: true, instead: "Posts" }])).toEqual({ accepted: 1, needed: 2, waived: 1 });
  });
  it("keeps what a reviewer looked at, and when the sponsor answered", () => {
    expect(o(ok(reviewProposal(S, "o2", 1, true, CHECKS, "", act)), "o2").proposals[0].review!.checks).toEqual(CHECKS);
    let s = ok(checkProof(S.opportunities[0].deal!.benefits[0].proofs.length ? S : ok(addProof(S, "o1", "b1", "https://example.com/x", act)), "o1", "b1", 1, act));
    s = ok(answerProof(s, "o1", "b1", 1, "accepted", "", { by: "party", at: "2026-12-25T09:00:00.000Z" }));
    expect(sponsorView(s, o(s, "o1")).benefits[0].proofs[0]).toMatchObject({ answeredAt: "2026-12-25T09:00:00.000Z", checkedBy: "Creative lead" });
  });
});
