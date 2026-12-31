import { describe, expect, it } from "vitest";
import { addTest, draftOf, isTest, mayBeTest, testFrom, type Ai, type Run } from "@/data/ai";
import { SAMPLE_AI } from "@/data/ai-sample";
import { decide, openCase, PARTY, say, submit, type Act, type Case, type Result } from "@/data/cases";
import { saveScope, scopeChanges, scopeVersions } from "@/data/episode-scope";
import { appById, candidateView, moveTo, SAMPLE_HIRING, write, type Hiring } from "@/data/hiring";
import { MODULE_NAMES, connectionGaps, connectionKey, DEFAULT_RULES, EMPTY_CONNECTION, FUNCTIONS, SAMPLE_SETTINGS, simulateDue, type Connection, type Message } from "@/data/settings";
import { byModule, MODULE_STEPS, OUTSIDE_STEPS } from "@/data/role-guides";
import { changesOf, linesFor, toSettingsLines } from "@/data/settings-changes";
import { nextTemplate, SAMPLE_EPISODES, SAMPLE_TEMPLATES, taskId, wordingOf } from "@/data/setup";
import { isRecordInput, settingsEntries } from "@/data/shared-records";
import { caseMessages, caseRule, hiringMessages, stepProblem, tryAgain } from "@/data/step-mail";
import { isStaff, ROLES } from "@/data/dashboard";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const staff: Act = { by: "artist-liaison", at: "2026-12-20T10:00:00.000Z" }, them: Act = { by: PARTY, at: "2026-12-21T10:00:00.000Z" };
const post = { defaults: { ...SAMPLE_SETTINGS.defaults, sender: "hello@example.com" }, rules: DEFAULT_RULES, messages: [] as Message[], episode: () => "Lis Be Freaks" };
const opened = (contact = "Agency"): Case => ok(openCase([], { typeId: "artist", scope: "s2-e03", party: "Nova Test", contact, ownerId: "artist-liaison" }, staff) as Result);
const send = (c: Case, n: number, act: Act, text = "Text") => ok(submit(c, c.items[n].id, c.items[n].revisions.length, { text, link: "" }, act));

describe("steps of a case in the outbox", () => {
  it("writes one message for each step, to the right side", () => {
    const a = opened(), b = send(a, 0, staff), c = send(b, 1, them);
    const [offer] = caseMessages([a], [b], post);
    expect([offer.ruleId, offer.to, offer.sender]).toEqual(["Artist offer issued", "Nova Test (Agency)", "hello@example.com"]);
    expect(offer.body).toContain("Lis Be Freaks");
    expect(caseMessages([a], [b], { ...post, messages: [offer] })).toEqual([]);
    expect(caseMessages([b], [c], post).map((m) => [m.ruleId, m.to])).toEqual([["Artist offer acknowledged", "Artist liaison"]]);
  });
  it("stays quiet when the outbox or the rule is off, or no rule belongs to the step", () => {
    const a = opened(), b = send(a, 0, staff);
    expect(caseMessages([a], [b], { ...post, defaults: { ...post.defaults, queue: false } })).toEqual([]);
    expect(caseMessages([a], [b], { ...post, rules: DEFAULT_RULES.map((r) => ({ ...r, enabled: false })) })).toEqual([]);
    expect(caseMessages([b], [ok(say(b, "notes", "Slow agent", staff))], post)).toEqual([]);
    expect(caseMessages([b], [ok(say(b, "messages", "Hello", staff))], post)).toEqual([]);
  });
  it("points only at rules that exist and address the same side", () => {
    for (const typeId of ["crew", "vendor", "artist", "partner", "local-hero", "sponsor"]) {
      const c = ok(openCase([], { typeId, scope: "s2-e03", party: "X", contact: "Y", ownerId: "people-lead" }, staff) as Result);
      for (const item of c.items) for (const [text, side] of [[`Sent “${item.title}”, version 1.`, item.side === "fon" ? "them" : "fon"], [`Accepted “${item.title}”, version 1`, "them"], [`Asked for changes to “${item.title}”, version 1`, "them"]] as const) {
        const id = caseRule(c, { id: "h", ...staff, text, notify: side });
        const rule = DEFAULT_RULES.find((r) => r.id === id);
        if (id) expect([typeId, text, rule?.recipient]).toEqual([typeId, text, side === "them" ? "external" : "staff"]);
      }
    }
  });
  it("drops a reminder after an answer, and says why a message is blocked", () => {
    const rules = DEFAULT_RULES.map((r) => ({ ...r, followUp: 60 }));
    const a = opened(""), b = send(a, 0, staff), c = send(b, 1, them);
    const [first, reminder] = caseMessages([a], [b], { ...post, rules });
    expect(reminder.reminder).toBe(true);
    expect(stepProblem(first, [b], [])).toEqual({ outcome: "Blocked", reason: "The record has no contact outside FoN" });
    expect(stepProblem(reminder, [c], [])?.reason).toBe("They already answered");
    const blocked = simulateDue([first], rules, Date.parse("2026-12-22T00:00:00Z"), (m) => stepProblem(m, [b], []))[0];
    expect(blocked.outcome).toBe("Blocked");
    const again = tryAgain(blocked, "new@example.com", "2026-12-23T00:00:00.000Z", "Nova Test (Agency)");
    expect([again.outcome, again.sender, again.to, again.tries?.length, again.body]).toEqual([null, "new@example.com", "Nova Test (Agency)", 1, first.body]);
    const newer = send(b, 0, staff, "Better");
    expect(stepProblem(again, [newer], [])?.reason).toBe("A newer step replaced this one");
    expect(stepProblem(again, [], [])?.outcome).toBe("Skipped");
    expect(tryAgain({ ...first, outcome: "Simulated" }, "x", "y", "z").outcome).toBe("Simulated");
  });
  it("keeps an accepted version in force while a new one waits", () => {
    let c = send(send(opened(), 0, staff), 1, them);
    c = ok(decide(c, c.items[1].id, 1, "accepted", "", staff));
    c = send(c, 1, them, "Changed");
    expect(c.items[1].revisions.map((r) => r.decisions.at(-1)?.kind)).toEqual(["accepted", undefined]);
  });
});

describe("what a candidate sees", () => {
  const steps = (h: Hiring, id: string) => candidateView(h, appById(h, id), "2026-12-24T00:00:00Z").steps.map((s) => `${s.label} ${s.state}`);
  const id = SAMPLE_HIRING.applications.find((a) => a.stage === "received")!.id;
  it("shows how far it is, and never that somebody was selected before the offer", () => {
    expect(steps(SAMPLE_HIRING, id)).toEqual(["Received now", "In review next", "Interview next", "Offer next", "Accepted next"]);
    const listed = ok(moveTo(SAMPLE_HIRING, id, "shortlist", staff));
    const one = { ...listed, vacancies: listed.vacancies.map((v) => ({ ...v, places: 9 })) };
    expect(steps(ok(moveTo(one, id, "selected", staff)), id)).toEqual(steps(one, id));
    expect(steps(ok(moveTo(listed, id, "declined", staff)), id)).toEqual(["Received done"]);
  });
  it("shares messages, not reviews", () => {
    const h = ok(write(ok(write(SAMPLE_HIRING, id, "Thank you", staff)), id, "Glad to", them));
    const seen = candidateView(h, appById(h, id), "2026-12-24T00:00:00Z");
    expect(seen.messages.map((m) => [m.us, m.text])).toEqual([[false, "Thank you"], [true, "Glad to"]]);
    expect(JSON.stringify(seen)).not.toContain("artist-liaison");
    expect(write(h, id, " ", staff)).toBe("Write a message.");
    expect(hiringMessages(SAMPLE_HIRING, h, post)).toEqual([]);
  });
});

describe("history and versions", () => {
  it("says what changed in a setting, and only that", () => {
    expect(changesOf({ sender: "", delay: 0, version: 1 }, { sender: "a@b.pt", delay: 0, version: 2 })).toEqual(["Sender: nothing → a@b.pt"]);
    expect(changesOf({ body: "x" }, { body: "y".repeat(80) })).toEqual(["Message changed"]);
    const before = settingsEntries(SAMPLE_SETTINGS);
    const now = settingsEntries({ ...SAMPLE_SETTINGS, teams: [...SAMPLE_SETTINGS.teams.slice(1), { id: "new", name: "New team", description: "" }] });
    expect(linesFor(before, now, { by: "Ana", at: staff.at }).map((l) => [l.did, l.name])).toEqual([["added", "New team"], ["removed", SAMPLE_SETTINGS.teams[0].name]]);
    expect(linesFor(before, before, { by: "Ana", at: staff.at })).toEqual([]);
  });
  it("reads the lines of the database", () => {
    const row = (data: object) => ({ data: data as Record<string, unknown> });
    const lines = toSettingsLines([{ id: 7, at: staff.at, person_id: null, scope_id: "company", kind: "team", record_id: "t", before: row({ id: "t", name: "A" }), after: row({ id: "t", name: "B" }) }]);
    expect([lines[0].name, lines[0].changes]).toEqual(["B", ["Name: A → B"]]);
  });
  it("keeps every version of the work list", () => {
    const e = SAMPLE_EPISODES[0];
    const [first, ...rest] = e.scope;
    expect(saveScope(e, e.scope, "", staff)).toBe("Nothing changed in the list.");
    const next = { ...e, ...ok(saveScope(e, rest, " Smaller ", staff)) };
    expect(scopeVersions(next).map((v) => [v.n, v.scope.length, v.note])).toEqual([[1, e.scope.length, ""], [2, rest.length, "Smaller"]]);
    expect(scopeChanges(e, rest, [{ id: taskId(e.id, first) }]).removed.map((x) => [x.id, x.task])).toEqual([[first, true]]);
  });
  it("keeps earlier versions of a template and checks blanks in the lines to sign", () => {
    const t = SAMPLE_TEMPLATES[0];
    const next = ok(nextTemplate(t, { ...t, body: "New", signers: [" For {{company}} ", ""] }, staff));
    expect([next.version, next.signers, next.past?.map((p) => [p.version, p.body])]).toEqual([2, ["For {{company}}"], [[1, t.body]]]);
    expect(wordingOf(next)).toBe("New\nFor {{company}}");
    expect(nextTemplate(t, { ...t, signers: ["{{two words}}"] }, staff)).toMatch(/^Write each blank/);
  });
});

describe("integrations, tests from corrections, guides", () => {
  it("accepts the fuller record and refuses a pasted live secret", () => {
    const data: Connection = { ...EMPTY_CONNECTION, account: "test", secretRef: "vault/gmail/staging", liveAccount: "live", liveSecretRef: "vault/gmail/live", events: "bounce", fallback: "By hand", reconciler: "Finance lead", checkedOn: "2026-12-20", checkNote: "Fine" };
    const input = (d: object) => ({ kind: "connection", recordId: connectionKey("company", "Gmail"), scope: "company", version: 0, data: d });
    expect(isRecordInput(input(data))).toBe(true);
    expect(isRecordInput(input(EMPTY_CONNECTION))).toBe(true);
    expect(isRecordInput(input({ ...data, liveSecretRef: "not a place" }))).toBe(false);
    expect(isRecordInput(input({ ...data, extra: "x" }))).toBe(false);
    expect(connectionGaps(data)).toEqual(["Name an owner", "Write the permissions it needs"]);
    expect(connectionGaps({ ...data, liveSecretRef: data.secretRef })).toContain("Test and live use the same secret");
  });
  it("turns a corrected draft into one test of the next version", () => {
    const key = SAMPLE_AI.posts.find((p) => p.active)!.key;
    const [roleId, scope] = key.split("|");
    const run: Run = { id: "r9", key, roleId, scope, version: 1, placeId: "", item: { id: "i", title: "Rider", text: "Check it", href: "/", ownerId: null, due: null }, text: "Ask first.", was: "Done.", state: "corrected", note: "", toId: "", taskId: "", read: { as: "corrected", ...staff }, ...staff };
    const s: Ai = { ...SAMPLE_AI, runs: [...SAMPLE_AI.runs, run] };
    const next = ok(addTest(s, "r9", testFrom(run)));
    expect(draftOf(next, roleId, scope).config.tests.at(-1)).toMatchObject({ question: "Check it: Rider", expected: "Ask first." });
    expect(next.versions).toBe(s.versions);
    expect(isTest(next, run)).toBe(true);
    expect(addTest(next, "r9", testFrom(run))).toBe("This is already a test.");
    expect(mayBeTest({ ...run, read: { as: "good", ...staff } })).toBe(false);
    expect(addTest(s, "r9", { ...testFrom(run), expected: "" })).toBe("Write the question and the right answer.");
  });
  it("has a guide for every module and every role outside", () => {
    expect(MODULE_NAMES.filter((m) => !MODULE_STEPS[m]?.length)).toEqual([]);
    expect(ROLES.filter((r) => !isStaff(r.id) && !OUTSIDE_STEPS[r.id]?.length)).toEqual([]);
    expect(byModule(FUNCTIONS.filter((f) => f.module === "Finance")).map((m) => m.module)).toEqual(["Finance"]);
  });
});
