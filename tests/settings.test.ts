import { isRecordInput } from "@/data/shared-records";
import { describe, expect, it } from "vitest";
import { accessFor, checkDefaults, checkUser, connectionStatus, DEFAULT_RULES, EMPTY_CONNECTION, fillIn, FUNCTIONS, grantKey, isSecretRef, lookUp, MODULE_NAMES, PROVIDERS, SAMPLE_SETTINGS, simulateDue, unknownVariables, type Grants, type Knowledge, type Message } from "@/data/settings";

const fn = (name: string) => FUNCTIONS.find((f) => f.name === name)!;
const user = SAMPLE_SETTINGS.users.find((u) => u.id === "production-lead")!;
const who = { presetId: "creative", user };
const show = fn("Show day");

it("matches the guide's counts", () => {
  expect([MODULE_NAMES.length, PROVIDERS.length, DEFAULT_RULES.length]).toEqual([12, 26, 55]);
  expect(new Set(FUNCTIONS.map((f) => f.name)).size).toBe(FUNCTIONS.length);
  expect(new Set(DEFAULT_RULES.map((r) => r.id)).size).toBe(55);
});

describe("permissions", () => {
  const role: Grants = { [grantKey("s2-e03", "role:creative", show, "edit")]: "allow" };
  it("puts the person before the role, and the role before the preset", () => {
    expect(accessFor({}, "s2-e03", who, show, "edit")).toEqual({ allowed: false, source: "Role preset" });
    expect(accessFor(role, "s2-e03", who, show, "edit")).toEqual({ allowed: true, source: "Role in this episode" });
    const both: Grants = { ...role, [grantKey("s2-e03", "person:production-lead", show, "edit")]: "deny" };
    expect(accessFor(both, "s2-e03", who, show, "edit")).toEqual({ allowed: false, source: "Person" });
  });
  it("keeps a grant inside its own episode", () => {
    expect(accessFor(role, "s2-demo", who, show, "edit").allowed).toBe(false);
  });
  it("needs Read for financial details, and never infers them", () => {
    const money: Grants = { [grantKey("s2-e03", "person:production-lead", fn("Budgets, cash & settlements"), "finance")]: "allow" };
    expect(accessFor(money, "s2-e03", who, fn("Budgets, cash & settlements"), "finance").source).toBe("Needs Read");
    expect(accessFor({}, "s2-e03", who, fn("Episode DNA"), "finance").allowed).toBe(false);
  });
  it("gives nothing to a disabled user or outside their episodes", () => {
    expect(accessFor({}, "s2-e03", { ...who, user: { ...user, active: false } }, show, "read").allowed).toBe(false);
    expect(accessFor({}, "s2-e03", { ...who, user: { ...user, scopes: ["s2-demo"] } }, show, "read").allowed).toBe(false);
  });
  it("cannot lock out full access", () => {
    expect(accessFor({ [grantKey("company", "role:full", show, "read")]: "deny" }, "company", { presetId: "full" }, show, "read").allowed).toBe(true);
  });
});

describe("emails", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const message = (extra: Partial<Message> = {}): Message => ({ id: "m", ruleId: "Offer ready", subject: "", body: "", sender: "a@b.co", dueAt: "2026-12-23T11:00:00Z", outcome: null, reason: "", ...extra });
  const outcome = (m: Message, rules = DEFAULT_RULES) => simulateDue([m], rules, now)[0].outcome;
  it("delivers only what is due, and says why it did not", () => {
    expect(outcome(message())).toBe("Simulated");
    expect(outcome(message({ dueAt: "2026-12-23T13:00:00Z" }))).toBeNull();
    expect(outcome(message({ sender: "" }))).toBe("Blocked");
    expect(outcome(message(), DEFAULT_RULES.map((r) => ({ ...r, enabled: false })))).toBe("Skipped");
  });
  it("does not replay a skipped message when the rule is switched on again", () => {
    expect(outcome(message({ outcome: "Skipped" }))).toBe("Skipped");
  });
  it("fills in known names and reports the others", () => {
    expect(fillIn("Hi {{ recipient }}", { recipient: "Ana" })).toBe("Hi Ana");
    expect(unknownVariables("{{recipient}} {{fee amount}}")).toEqual(["fee amount"]);
  });
});

describe("knowledge", () => {
  const record: Knowledge = { id: "k", scope: "s2-e03", access: "public", rights: "cleared", owner: "", source: "", reviewBy: null, title: "Doors", text: "Doors open at 20:00", version: 2, released: { title: "Doors", text: "Doors open at 19:00", version: 1 } };
  const ask = (k: Partial<Knowledge>, audience: "staff" | "public", scope: "s2-e03" | "s2-demo" = "s2-e03") => lookUp([{ ...record, ...k }], "When do doors open?", scope, audience);
  it("shows visitors the released text, and staff the draft", () => {
    expect(ask({}, "public")[0]).toMatchObject({ text: "Doors open at 19:00", draft: false });
    expect(ask({}, "staff")[0]).toMatchObject({ text: "Doors open at 20:00", draft: true });
  });
  it("hides unreleased, internal and other episodes' text from visitors", () => {
    expect(ask({ released: null }, "public")).toEqual([]);
    expect(ask({ access: "staff" }, "public")).toEqual([]);
    expect(ask({ rights: "hold" }, "public")).toEqual([]);
    expect(ask({}, "public", "s2-demo")).toEqual([]);
  });
});

describe("checks", () => {
  it("accepts a place for a secret, not the secret", () => {
    expect(isSecretRef("vault/gmail/staging")).toBe(true);
    for (const bad of ["sk-proj-abc123", "AIzaSyExample", "ya29.a0/Xy", ""]) expect(isSecretRef(bad)).toBe(false);
  });
  it("never calls a filled-in form connected", () => {
    expect(connectionStatus()).toBe("Missing configuration");
    expect(connectionStatus({ ...EMPTY_CONNECTION, account: "a", owner: "b", secretRef: "vault/a" })).toBe("Configured, not connected");
  });
  it("checks defaults and users", () => {
    const d = SAMPLE_SETTINGS.defaults;
    const sent = (data: object) => isRecordInput({ kind: "defaults", recordId: "workspace", scope: "company", version: 0, data });
    expect([sent({ ...d }), sent({ ...d, quiet: 5, above: 1 }), sent({ ...d, quiet: 0 }), sent({ ...d, above: "2" }), sent({ ...d, other: 1 })]).toEqual([true, true, false, false, false]);
    expect(checkDefaults(d)).toBe("");
    expect(checkDefaults({ ...d, timeZone: "Lisbon" })).toMatch(/time zone/);
    expect(checkDefaults({ ...d, delay: -1 })).toMatch(/delay/);
    const [admin, first, second] = SAMPLE_SETTINGS.users;
    expect(checkUser({ ...admin, active: false }, [])).toMatch(/administrator/);
    expect(checkUser({ ...first, email: "A@b.co" }, [{ ...second, email: "a@b.co" }])).toMatch(/already/);
  });
});
