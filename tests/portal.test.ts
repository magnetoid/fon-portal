import { describe, expect, it } from "vitest";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { decide, finish, PARTY, SAMPLE_CASES, submit, type Case } from "@/data/cases";
import { SAMPLE_COMMERCIAL } from "@/data/commercial-sample";
import { SAMPLE_FINANCE } from "@/data/finance-sample";
import { SAMPLE_HIRING } from "@/data/hiring";
import { accessesOf, activate, arrivalKey, arrivalList, arrivalOf, confirmRead, endAccess, fromLocalHero, invite, inviteAgain, planOf, portalSteps, portalView, recordsFor, stateOf, writeArrival, type InviteInput, type Portal, type R, type Sources } from "@/data/portal";
import { SAMPLE_PORTAL } from "@/data/portal-sample";
import { SAMPLE_PRODUCTION } from "@/data/production-sample";
import { SAMPLE_PURCHASING } from "@/data/purchases";
import { SAMPLE_SETUP } from "@/data/setup";

const today = "2026-12-24";
const now = "2026-12-24T10:00:00.000Z";
const staff = { by: "production-lead", at: now };
const them = { by: PARTY, at: now };
const base: Sources = { portal: SAMPLE_PORTAL, cases: SAMPLE_CASES, hiring: SAMPLE_HIRING, artists: SAMPLE_ARTISTS, purchasing: SAMPLE_PURCHASING, commercial: SAMPLE_COMMERCIAL, production: SAMPLE_PRODUCTION, finance: SAMPLE_FINANCE, episodes: SAMPLE_SETUP.episodes };
const ok = (r: R): Sources => { if (typeof r === "string") throw new Error(r); return { ...base, portal: r }; };
const okCase = (r: Case | string): Case => { if (typeof r === "string") throw new Error(r); return r; };
const withCase = (id: string, change: (c: Case) => Case | string, d = base): Sources => ({ ...d, cases: d.cases.map((c) => (c.id === id ? okCase(change(c)) : c)) });
const access = (name: string, d = base) => { const k = d.portal.contacts.find((c) => c.name.startsWith(name))!; return d.portal.accesses.filter((a) => a.contactId === k.id); };
const see = (name: string, i = 0, d = base) => { const a = access(name, d)[i]; return portalView(d, a.id, a.contactId, today, now)!; };

describe("what one person sees", () => {
  it("never shows the name of another party", () => {
    const names = { "Local lead": "Casa do Cais", "Ana Vale": "Ana Vale", "Tomas Reed": "Tomas Reed", "Leo Marsh": "Leo Marsh", "Hire desk": "Riverside Sound Hire", "Paper Tide": "Paper Tide Print", "Booking agent": "Nova Prado", "Programme manager": "Harbour Arts Collective", "Brand manager": "Sunny Drinks" };
    for (const [who, own] of Object.entries(names)) {
      const text = JSON.stringify(see(who));
      for (const other of new Set([...Object.values(names), "Bright Rig", "Mira Sol"])) if (other !== own) expect(text, `${who} sees ${other}`).not.toContain(other);
      // Who inside FoN did something is not for them.
      expect(text).not.toMatch(/ownerId|"by":"(?!party)/);
    }
  });
  it("is the same nothing for somebody else's link, an ended one and one that does not exist", () => {
    const [hero] = access("Local lead");
    const [ana] = access("Ana Vale");
    expect(portalView(base, hero.id, ana.contactId, today, now)).toBeNull();
    expect(portalView(base, "e999", ana.contactId, today, now)).toBeNull();
    expect(portalView(ok(endAccess(base.portal, ana.id, "Left", staff)), ana.id, ana.contactId, today, now)).toBeNull();
  });
  it("keeps two events of one person apart, also after one ends", () => {
    const [porto, demo] = access("Local lead");
    expect(see("Local lead", 0).work!.code).not.toBe(see("Local lead", 1).work!.code);
    const d = ok(endAccess(base.portal, porto.id, "Another partner took over", staff));
    expect(portalView(d, porto.id, porto.contactId, today, now)).toBeNull();
    expect(portalView(d, demo.id, demo.contactId, today, now)).not.toBeNull();
    expect(accessesOf(d, demo.contactId, today)).toHaveLength(1);
  });
  it("hides money, press and messages from a tour manager with three parts", () => {
    const v = see("Tour manager");
    expect(v.artist!.offer).toBeNull();
    expect(v.artist!.approvals).toEqual([]);
    expect(v.artist!.paid).toEqual([]);
    expect(v.work!.items.map((i) => i.title)).not.toEqual(expect.arrayContaining(["Signed contract"]));
    expect(v.work!.items.map((i) => i.title)).toContain("Travel and transfers");
    expect(v.work!).toMatchObject({ messages: [], documents: [], progress: null, talks: false });
    expect(see("Booking agent").artist!.offer).not.toBeNull();
  });
  it("shows the same progress as the staff case, and the nearest deadline first", () => {
    const v = see("Local lead");
    expect(v.work!.progress).toEqual({ accepted: 2, needed: 7, waived: 0 });
    const due = v.todo.map((t) => t.due ?? "9999");
    expect(due).toEqual([...due].sort());
    expect(v.todo[0].text).toBe("Correct: Venue and access plan");
  });
  it("keeps finished work readable but asks for nothing", () => {
    const d = withCase("c1", (c) => finish(c, "cancelled", "Programme changed", staff));
    const v = see("Programme manager", 0, d);
    expect(v).toMatchObject({ closed: true, todo: [], arrival: null });
    expect(portalSteps(d, today, "").map((s) => s.text)).toContain("The work is finished. End the access");
  });
});

describe("invitations", () => {
  const input: InviteInput = { name: "Stage lead", email: " LEAD@example.com ", role: "partner", scope: "s2-e03", ref: "c1", sections: [] };
  it("gives the same email one more place instead of a second person", () => {
    const d = ok(invite(base, input, today, staff));
    expect(d.portal.contacts).toHaveLength(base.portal.contacts.length);
    expect(access("Local lead", d)).toHaveLength(3);
    expect(invite(d, input, today, staff)).toMatch(/already has this access/);
  });
  it("works once, only the newest one, and only for seven days", () => {
    let d = ok(invite(base, { ...input, email: "new@example.com" }, today, staff));
    const id = d.portal.accesses.at(-1)!.id;
    expect(activate(d.portal, id, 1, "2027-01-01", them)).toMatch(/expired/);
    d = ok(inviteAgain(d.portal, id, "2027-01-01", staff));
    expect(activate(d.portal, id, 1, "2027-01-01", them)).toMatch(/newer invitation/);
    d = ok(activate(d.portal, id, 2, "2027-01-01", them));
    expect(activate(d.portal, id, 2, "2027-01-01", them)).toMatch(/already used/);
    expect(stateOf(d.portal.accesses.at(-1)!, today)).toBe("active");
  });
  it("shows nothing before the invitation is accepted, and tells staff when it was not used", () => {
    const [rig] = access("Bright Rig");
    expect(stateOf(rig, today)).toBe("expired");
    expect(portalView(base, rig.id, rig.contactId, today, now)).toBeNull();
    expect(portalSteps(base, today, "").map((s) => s.text)).toContain("An invitation was not used in time");
  });
  it("sends a candidate only to the address from the application", () => {
    expect(invite(base, { ...input, role: "candidate", ref: "a1" }, today, staff)).toMatch(/email from the application/);
  });
  it("offers only open work of the right kind in that episode", () => {
    expect(recordsFor(base, "local-hero", "s2-e03").map((r) => r.id)).toEqual(["c6"]);
    expect(invite(base, { ...input, role: "sponsor", scope: "s2-demo", ref: "o1" }, today, staff)).toBe("Choose what this person may see.");
  });
});

describe("arrival", () => {
  const plan = base.cases.find((c) => c.id === "c6")!.items[2];
  /** The Local Hero sends the corrected plan and FoN accepts it. */
  const newPlan = () => withCase("c6", (c) => decide(okCase(submit(c, plan.id, 2, { text: "Turning point marked", link: "" }, them)), plan.id, 3, "accepted", "", staff));
  it("keeps the accepted plan in force while a newer one was returned", () => {
    expect(planOf(base.cases, "s2-e03")!.n).toBe(1);
    expect(fromLocalHero(base.cases, "s2-e03")[0]).toMatchObject({ state: "returned", accepted: { n: 1 } });
    expect(planOf(newPlan().cases, "s2-e03")!.n).toBe(3);
  });
  it("asks everybody again after a new plan, and points them to it", () => {
    const [ana] = access("Ana Vale");
    expect(see("Ana Vale").arrival!.confirmed).not.toBe("");
    const d = newPlan();
    const v = see("Ana Vale", 0, d);
    expect(v.arrival).toMatchObject({ confirmed: "", plan: { n: 3 } });
    expect(v.todo.map((t) => t.id)).toContain("arrival");
    expect(arrivalList(d, "s2-e03").every((x) => !x.at)).toBe(true);
    expect(portalSteps(d, today, "").map((s) => s.text)).toContain("The venue plan changed. Check what people were told");
    expect(confirmRead(d, ana.id, see("Ana Vale").arrival!.key, them)).toMatch(/changed in the meantime/);
    const done = { ...d, portal: confirmRead(d, ana.id, v.arrival!.key, them) as Portal };
    expect(see("Ana Vale", 0, done).arrival!.confirmed).toBe(now);
    expect(confirmRead(done, ana.id, v.arrival!.key, them)).toMatch(/already confirmed/);
  });
  it("asks the Local Hero to confirm the arrival times too", () => {
    const [hero] = access("Local lead");
    expect(arrivalList(base, "s2-e03").map((x) => x.access.id)).toContain(hero.id);
    const v = see("Local lead");
    expect(v.todo.map((t) => t.id)).toContain("arrival");
    expect(typeof confirmRead(base, hero.id, v.arrival!.key, them)).toBe("object");
  });
  it("does not overwrite a version somebody else issued", () => {
    const d = ok(writeArrival(base, "s2-e03", 1, "Use the north gate.", staff));
    expect(writeArrival(d, "s2-e03", 1, "Use the south gate.", staff)).toMatch(/Version 2/);
    expect(arrivalKey(arrivalOf(d.portal, "s2-e03")!, planOf(d.cases, "s2-e03"))).not.toBe(see("Ana Vale").arrival!.key);
  });
  it("does not ask a candidate who was not hired, or anybody of another event", () => {
    expect(see("Tomas Reed").arrival).toBeNull();
    expect(arrivalList(base, "s2-e03").every((x) => x.access.scope === "s2-e03")).toBe(true);
  });
});
