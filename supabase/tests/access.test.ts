/** Signs in as real people through Supabase and checks what each of them can reach. */
import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { addNote, agree, emptyTerms, endBooking, issue, respond, saveDraft, startBooking, swapSets, type Artists, type Booking } from "@/data/artists";
import { CASE_TYPES, isPrivate, itemState, openCase, PARTY, type Act, type Case } from "@/data/cases";
import { emptyMessage, saveMessage, saveProfile, saveSegment, EMPTY_AUDIENCE, type Audience, type Message, type Run } from "@/data/audience";
import { acceptIntake, addNote as addSalesNote, addOpportunity, addProof, addProposal, checkProof, CHECKS as SEEN, emptyAccount, holdPlaces, joinAccounts, reviewProposal, saveAccount, savePlacement as savePlace, saveScope, sendProposal, submitIntake, win, type Commercial, type Opportunity } from "@/data/commercial";
import { EMPTY_COMMERCIAL } from "@/data/commercial-sample";
import { SAMPLE_CONSENT, signUp, withdraw, type Consent } from "@/data/consent";
import { decide, emptyCampaign, emptyPlacement, EMPTY_MARKETING, saveCampaign, savePlacement, type Marketing } from "@/data/marketing";
import { addPitch, EMPTY_PRESS, saveJournalist, saveOutlet, saveRelease, type Press } from "@/data/press";
import { isBusinessInput, whyNotSaved } from "@/data/shared-business";
import { growthEntries, toGrowth, wireOf, type Growth, type GrowthKind } from "@/data/shared-growth";
import { emptySheet, freezeAnnex, annexRows, addRows, saveParty, setRole, sheetOf } from "@/data/worksheet";
import { answerOffer, apply, makeOffer, moveTo, newVacancy, saveVacancy, type Hiring } from "@/data/hiring";
import { acceptBudget, addPaymentLink, addPayout, approveExpense, approveSettlement, assignBalance, calculate, closeEpisode, correctPayment, emptyExpense, EMPTY_FINANCE, importSales, linkTo, openDispute, openPoints, recordPayment, reopenEpisode, SALE_COLUMNS, saveExpense, saveSettlement, setRate, SETTLEMENT_CHECKS, TYPE_COLUMN, type Finance, type Sale } from "@/data/finance";
import { addHold, approveFix, balance, changeCondition, closeMerchandise, closeShift, emptyProduct, EMPTY_MERCHANDISE, explainShift, financeSales, importTill, openPoints as stockPoints, planTransfer, proposeFix, receiveGoods, receiveTransfer, reopenMerchandise, returnByHand, reverseMovement, reviewShift, saveCount, saveMatch, savePlace as saveStand, saveProduct, sellByHand, sendTransfer, setLevels, setPrice, settleMissing, shiftResult, startCount, TILL_COLUMNS, type Merchandise, type Shift } from "@/data/merchandise";
import { addEvent, addPost, addRecording, checkRecording, emptyEvent, EMPTY_WEBSITE, PAGES, planPost, publish, restore, saveDraft as saveDraftPage, saveSeason, setOwner, takeOffline, type Around, type EventContent, type Website } from "@/data/website";
import { EMPTY_PORTAL } from "@/data/portal-sample";
import { SAMPLE_WEBSITE } from "@/data/website-sample";
import { answerVisitor, toWebsite, type PublicSite } from "@/data/public-site";
import { WEB_KINDS } from "@/data/shared-website";
import { EMPTY_CREATIVE } from "@/data/creative";
import { EMPTY_MEDIA } from "@/data/media";
import { obligations, paidOn, type Sources } from "@/data/obligations";
import { newCost } from "@/data/plan";
import { EMPTY_SERVICE } from "@/data/service";
import { SAMPLE_EPISODES } from "@/data/setup";
import { MONEY_KINDS, type MoneyKind } from "@/data/shared-money";
import { signInAs } from "@/data/me";
import { nextId } from "@/data/numbering";
import type { Person } from "@/data/people";
import { release, saveBlock, timetable } from "@/data/production";
import { EMPTY_PRODUCTION } from "@/data/production-sample";
import { cancelInvoice, decideVendor, addInvoice, award, commitment, decidePurchase, emptyVendor, invite, receive, savePurchase, saveVendor, sendQuote, submitPurchase, type Order, type Purchase, type Purchasing } from "@/data/purchases";
import { emptyRequirement, reviewEvidence, saveRequirement, sendEvidence } from "@/data/readiness";
import { siteId } from "@/data/shared-production";
import { decidePass, emptyDeal, emptyPlot, emptyZone, exportBatch, nominate, replacePass, saveCategory, saveDeal, saveOrganisation, savePlot, saveZone } from "@/data/site";
import { accessFor, FUNCTIONS, grantKey, PRESETS, RIGHTS, type Grants } from "@/data/settings";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(claims: object, secret = JWT_SECRET) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ exp: Math.floor(Date.now() / 1000) + 600, ...claims })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}
const SERVICE = token({ role: "service_role" });

async function call(base: string, path: string, key: string, method = "GET", body?: unknown) {
  const r = await fetch(`${base}${path}`, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json", Prefer: "return=representation" }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}
const rest = (path: string, key: string, method?: string, body?: unknown) => call(REST_URL, `/${path}`, key, method, body);
async function must(path: string, key: string, method: string, body?: unknown) {
  const r = await rest(path, key, method, body);
  if (r.status >= 300) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
const password = randomUUID();
async function account(email: string, confirmed = true): Promise<string> {
  const r = await call(AUTH_URL, "/admin/users", SERVICE, "POST", { email, password, email_confirm: confirmed });
  if (r.status >= 300) throw new Error(JSON.stringify(r.data));
  return r.data.id;
}
async function signIn(email: string): Promise<string> {
  const r = await call(AUTH_URL, "/token?grant_type=password", "", "POST", { email, password });
  if (r.status !== 200) throw new Error(JSON.stringify(r.data));
  return r.data.access_token;
}
const addPerson = async (name: string, more: object = {}): Promise<string> => (await must("people", SERVICE, "POST", { name, email: `${name}@fon.test`, ...more }))[0].id;

const id: Record<string, string> = {};
const key: Record<string, string> = {};
beforeAll(async () => {
  for (let i = 0; i < 60; i++) { if ((await fetch(`${REST_URL}/`).catch(() => null))?.ok && (await fetch(`${AUTH_URL}/health`).catch(() => null))?.ok) break; await new Promise((r) => setTimeout(r, 500)); }
  await must("scopes", SERVICE, "POST", [{ id: "lisbon", name: "Lisbon" }, { id: "club", name: "Club" }]);
  id.boss = await addPerson("boss", { is_admin: true });
  id.ana = await addPerson("ana");
  id.ben = await addPerson("ben");
  await must("memberships", SERVICE, "POST", [
    { person_id: id.ana, scope_id: "lisbon", preset_id: "creative" }, { person_id: id.ana, scope_id: "club", preset_id: "local-hero" },
    { person_id: id.ben, scope_id: "club", preset_id: "full" },
  ]);
  for (const name of ["boss", "ana", "ben", "stranger"]) { await account(`${name}@fon.test`); key[name] = await signIn(`${name}@fon.test`); }
});

type Line = { scope_id: string; function_name: string; right: string };
const access = async (who: string) => new Set((await must("rpc/my_access", key[who], "POST") as Line[]).map((x) => `${x.scope_id}|${x.function_name}|${x.right}`));
/** What the portal's own rules say, for the same roles and exceptions. */
function expected(roles: Record<string, string>, grants: Grants, me: string) {
  const user = { id: me, name: "", email: "", title: "", teamId: "", presetId: "", scopes: Object.keys(roles), active: true };
  return new Set(Object.entries(roles).flatMap(([scope, presetId]) => FUNCTIONS.flatMap((fn) => RIGHTS.filter((r) => accessFor(grants, scope, { presetId, user }, fn, r.id).allowed).map((r) => `${scope}|${fn.name}|${r.id}`))));
}

describe("rights", () => {
  it("knows the same functions and roles as the portal", async () => {
    const names = (await must("portal_functions?select=name,module,area", SERVICE, "GET")) as { name: string }[];
    expect(new Set(names.map((x) => JSON.stringify(x)))).toEqual(new Set(FUNCTIONS.map(({ name, module, area }) => JSON.stringify({ name, module, area }))));
    expect((await must("presets?select=id,label&order=id", SERVICE, "GET"))).toEqual(PRESETS.toSorted((a, b) => a.id.localeCompare(b.id)));
  });

  it("gives every person exactly what the portal's rules give, event by event", async () => {
    expect(await access("ana")).toEqual(expected({ lisbon: "creative", club: "local-hero" }, {}, id.ana));
    expect(await access("ben")).toEqual(expected({ club: "full" }, {}, id.ben));
    expect((await access("boss")).size).toBe(4 * FUNCTIONS.length * RIGHTS.length);
  });

  it("follows exceptions the same way: person, then role, and nothing without Read", async () => {
    const [dna, offers, finance, show] = ["Episode DNA", "Offers", "Budgets, cash & settlements", "Show day"].map((n) => FUNCTIONS.find((f) => f.name === n)!);
    const rows = [
      { person: id.ana, fn: dna, right: "read", allowed: false }, // Edit falls away with Read.
      { preset: "creative", fn: offers, right: "approve", allowed: true },
      { person: id.ana, fn: finance, right: "finance", allowed: true }, // Useless without Read.
      { preset: "creative", fn: show, right: "read", allowed: false },
      { person: id.ana, fn: show, right: "read", allowed: true }, // The person wins over the role.
    ] as const;
    await must("grants", key.boss, "POST", rows.map((r) => ({ scope_id: "lisbon", person_id: "person" in r ? r.person : null, preset_id: "preset" in r ? r.preset : null, function_name: r.fn.name, right: r.right, allowed: r.allowed })));
    const grants: Grants = Object.fromEntries(rows.map((r) => [grantKey("lisbon", "person" in r ? `person:${r.person}` : `role:${r.preset}`, r.fn, r.right), r.allowed ? "allow" : "deny"]));
    const now = await access("ana");
    expect(now).toEqual(expected({ lisbon: "creative", club: "local-hero" }, grants, id.ana));
    expect([now.has("lisbon|Episode DNA|edit"), now.has("lisbon|Offers|approve"), now.has("lisbon|Show day|read"), now.has("lisbon|Budgets, cash & settlements|finance")]).toEqual([false, true, true, false]);
    await must("grants?scope_id=eq.lisbon", key.boss, "DELETE");
  });
});

describe("events", () => {
  const save = (who: string, more: object = {}) => rest("rpc/save_event", key[who], "POST", { event_id: "club", event_code: "S2/E11", event_name: "Club", is_archived: false, new_details: { city: "Porto" }, new_plan: { fee: 2 }, seen_version: 0, ...more });
  const history = async (who: string) => (await must("record_changes?record_id=eq.club&order=id", key[who], "GET")) as { person_id: string; before: { details: object } | null; after: { details: object } }[];

  it("lets the person who runs an event save it, and stops a change made on an old version", async () => {
    expect(await save("ben")).toEqual({ status: 200, data: 1 });
    expect((await save("boss", { new_details: { city: "Braga" } })).status).toBe(409);
    expect(await save("boss", { new_details: { city: "Braga" }, seen_version: 1 })).toEqual({ status: 200, data: 2 });
    expect((await must("events?select=details,version&scope_id=eq.club", key.ben, "GET"))).toEqual([{ details: { city: "Braga" }, version: 2 }]);
    const lines = await history("ben");
    expect(lines.map((x) => [x.person_id, x.before?.details ?? null, x.after.details])).toEqual([[id.ben, null, { city: "Porto" }], [id.boss, { city: "Porto" }, { city: "Braga" }]]);
  });

  it("keeps two people who save at the same moment from both winning", async () => {
    const both = await Promise.all([save("ben", { seen_version: 2 }), save("boss", { seen_version: 2 })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("shows staff the event without its money, and lets them change nothing", async () => {
    expect((await must("events?select=scope_id", key.ana, "GET"))).toEqual([{ scope_id: "club" }]);
    expect((await must("event_plans?select=scope_id", key.ana, "GET"))).toEqual([]);
    expect((await must("event_plans?select=scope_id", key.ben, "GET"))).toEqual([{ scope_id: "club" }]);
    expect(await history("ana")).toEqual([]);
    expect((await save("ana", { seen_version: 3 })).status).toBe(403);
    for (const who of ["ana", "ben", "boss"]) expect((await rest("events?scope_id=eq.club", key[who], "PATCH", { version: 9 })).status, who).toBe(403);
    expect((await save("stranger", { seen_version: 3 })).status).toBe(401);
    expect((await rest("events", token({ role: "anon" }))).status).toBeGreaterThanOrEqual(400);
  });

  it("lets only administrators create an event, and keeps every ID once and forever", async () => {
    const other = { event_id: "porto", event_name: "Porto" };
    expect((await save("ben", { ...other, event_code: "S2/E12" })).status).toBe(403);
    expect((await save("boss", other)).status).toBe(422);
    expect((await save("boss", { event_code: "S2/E13", seen_version: 3 })).status).toBe(422);
    expect((await save("boss", { event_id: "company", event_code: "S2/E14" })).status).toBe(403);
    expect((await must("scopes?id=eq.porto", key.boss, "GET"))).toEqual([]);
  });
});

describe("work", () => {
  const save = (who: string, work_id: string, more: object = {}) => rest("rpc/save_work", key[who], "POST", { work_id, work_scope: "club", work_kind: "task", work_project: null, work_title: "Book the hall", work_status: "backlog", work_due: null, work_owner: null, new_details: {}, seen_version: 0, ...more });
  const say = (who: string, on_work: string, comment_id: string = randomUUID(), comment_text = "Done?") => rest("rpc/add_work_comment", key[who], "POST", { comment_id, on_work, comment_text });
  const one = async (work_id: string) => (await must(`work?id=eq.${work_id}`, SERVICE, "GET"))[0];

  it("lets everybody in the event add and see work, and nobody else", async () => {
    expect(await save("ana", "hall")).toEqual({ status: 200, data: 1 });
    expect(await one("hall")).toMatchObject({ created_by: id.ana, updated_by: id.ana, owner_id: null, version: 1 });
    expect((await must("work?select=id", key.ben, "GET"))).toEqual([{ id: "hall" }]);
    await save("ana", "stage", { work_scope: "lisbon" });
    expect((await must("work?select=id", key.ben, "GET"))).toEqual([{ id: "hall" }]);
    expect((await must("work?id=eq.stage", key.ben, "GET"))).toEqual([]);
    expect((await save("ben", "other", { work_scope: "lisbon" })).status).toBe(403);
    expect((await save("ben", "stage", { work_scope: "lisbon", seen_version: 1 })).status).toBe(403);
    // Not even by claiming that it belongs to an event they do have.
    expect((await save("ben", "stage", { seen_version: 1 })).status).toBe(403);
    expect((await say("ben", "stage")).status).toBe(403);
    for (const table of ["work", "work_comments"]) {
      expect(await must(table, key.stranger, "GET"), table).toEqual([]);
      expect((await rest(table, token({ role: "anon" }))).status, table).toBeGreaterThanOrEqual(400);
    }
    expect((await save("stranger", "x")).status).toBe(401);
    expect((await rest("rpc/save_work", token({ role: "anon" }), "POST", {})).status).toBeGreaterThanOrEqual(400);
  });

  it("lets the owner, the maker and people with full access change it, and nobody else", async () => {
    // Ana is in the club, but without full access. Nobody owns this task: that must not open it to her.
    expect(await save("ben", "bar")).toEqual({ status: 200, data: 1 });
    expect((await save("ana", "bar", { work_status: "done", seen_version: 1 })).status).toBe(403);
    expect((await one("bar")).status).toBe("backlog");
    expect((await save("ben", "bar", { work_owner: id.ana, seen_version: 1 })).data).toBe(2);
    expect((await save("ana", "bar", { work_owner: id.ana, work_status: "done", seen_version: 2 })).data).toBe(3);
    // The maker keeps the right, and full access changes what somebody else made.
    expect((await save("ben", "hall", { work_owner: id.ben, seen_version: 1 })).data).toBe(2);
    expect((await save("ana", "hall", { work_owner: id.ben, work_title: "Book the big hall", seen_version: 2 })).data).toBe(3);
    // Whoever gives it away and did not make it loses the right.
    expect((await save("ana", "bar", { seen_version: 3 })).data).toBe(4);
    expect((await save("ana", "bar", { seen_version: 4 })).status).toBe(403);
    for (const who of ["ana", "ben", "boss"]) for (const method of ["PATCH", "DELETE"]) expect((await rest("work?id=eq.hall", key[who], method, method === "PATCH" ? { title: "x" } : undefined)).status, who).toBe(403);
  });

  it("stops a change on an old version, and lets only one of two win", async () => {
    expect((await save("ben", "hall", { seen_version: 1 })).status).toBe(409);
    expect((await save("ben", "hall")).status).toBe(409);
    expect((await save("ben", "never", { seen_version: 4 })).status).toBe(409);
    const both = await Promise.all([save("ben", "hall", { seen_version: 3 }), save("boss", "hall", { seen_version: 3 })]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const twice = await Promise.all([save("ben", "same"), save("boss", "same")]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("writes down every change, for those who run the event", async () => {
    const lines = await must("record_changes?kind=eq.work&record_id=eq.bar&order=id", key.ben, "GET") as { person_id: string; before: { status: string } | null; after: { status: string } }[];
    expect(lines.map((x) => [x.person_id, x.before?.status ?? null, x.after.status])).toEqual([[id.ben, null, "backlog"], [id.ben, "backlog", "backlog"], [id.ana, "backlog", "done"], [id.ana, "done", "backlog"]]);
    expect(await must("record_changes?kind=eq.work", key.ana, "GET")).toEqual([]);
  });

  it("keeps the tasks of a project with their project", async () => {
    expect((await save("ana", "t1", { work_project: "p1" })).status).toBe(424);
    await save("ana", "p1", { work_kind: "project" });
    await save("ana", "t1", { work_project: "p1", work_scope: "lisbon" });
    await save("ben", "t2", { work_project: "p1" });
    expect([(await one("t1")).scope_id, (await one("t2")).scope_id]).toEqual(["club", "club"]);
    expect((await save("ana", "t1", { seen_version: 1 })).status).toBe(422);
    expect((await save("ana", "p1", { work_kind: "project", work_scope: "lisbon", seen_version: 1 })).data).toBe(2);
    expect([await one("t1"), await one("t2")].map((t) => [t.scope_id, t.version, t.updated_by])).toEqual([["lisbon", 2, id.ana], ["lisbon", 2, id.ana]]);
    expect((await must("record_changes?record_id=eq.t2&order=id.desc&limit=1", SERVICE, "GET"))[0]).toMatchObject({ person_id: id.ana, before: { scope_id: "club" }, after: { scope_id: "lisbon" } });
    // Ben made t2, but it now belongs to an event he is not in.
    expect((await save("ben", "t2", { work_project: "p1", seen_version: 2 })).status).toBe(403);
    // A project moves while one of its tasks is saved: neither may block or undo the other.
    const both = await Promise.all([save("ana", "p1", { work_kind: "project", seen_version: 2 }), save("ana", "t1", { work_project: "p1", work_scope: "lisbon", work_status: "done", seen_version: 2 })]);
    expect(both[0].status).toBe(200);
    expect([200, 409]).toContain(both[1].status);
    expect([(await one("p1")).scope_id, (await one("t1")).scope_id]).toEqual(["club", "club"]);
  });

  it("lets anybody in the event take work without an owner, and nothing more", async () => {
    await save("ben", "free");
    for (const more of [{ work_title: "Other" }, { work_status: "done" }, { work_due: "2027-01-01" }, { work_owner: id.ben }, { work_scope: "lisbon" }, { new_details: { priority: "Urgent" } }])
      expect((await save("ana", "free", { work_owner: id.ana, seen_version: 1, ...more })).status, JSON.stringify(more)).toBe(403);
    expect(await save("ana", "free", { work_owner: id.ana, seen_version: 1 })).toEqual({ status: 200, data: 2 });
    // Now it is hers. Nobody else may take it, also not with an old copy.
    await save("ben", "role", { new_details: { role: "creative-lead" } });
    expect((await save("ana", "role", { work_owner: id.ana, new_details: { role: "creative-lead" }, seen_version: 1 })).status).toBe(403);
    await save("boss", "far", { work_scope: "lisbon" });
    expect((await save("ben", "far", { work_scope: "lisbon", work_owner: id.ben, seen_version: 1 })).status).toBe(403);
    expect((await save("stranger", "free", { work_owner: id.ana, seen_version: 2 })).status).toBe(401);
  });

  it("shows the history of a task to those who see the task", async () => {
    const history = async (who: string, on_work: string) => (await must("rpc/work_history", key[who], "POST", { on_work }) as { who: string; before: { owner_id: string | null } | null; after: { owner_id: string | null } }[]).map((l) => [l.who, l.before?.owner_id ?? null, l.after.owner_id]);
    expect(await history("ana", "free")).toEqual([["ana", null, id.ana], ["ben", null, null]]);
    expect(await history("ben", "stage")).toEqual([]);
    expect(await history("stranger", "free")).toEqual([]);
    expect((await rest("rpc/work_history", token({ role: "anon" }), "POST", { on_work: "free" })).status).toBeGreaterThanOrEqual(400);
    // t2 was in Lisbon for a while. Ben sees only what was written in the club.
    expect((await history("ben", "t2")).length).toBeLessThan((await history("boss", "t2")).length);
  });

  it("gives work only to people who can open it, in an event that exists", async () => {
    expect((await save("ana", "l1", { work_scope: "lisbon", work_owner: id.ben })).status).toBe(422);
    expect((await save("ana", "l1", { work_scope: "lisbon", work_owner: id.boss })).status).toBe(200);
    expect((await save("ana", "l2", { work_scope: "nowhere" })).status).toBe(424);
    expect((await save("ana", "l3", { work_title: " " })).status).toBe(400);
    expect((await save("ana", "l3", { work_status: "later" })).status).toBe(400);
  });

  it("lets everybody in the event comment once, under their own name", async () => {
    const comment = randomUUID();
    expect((await say("ana", "same", comment)).status).toBeLessThan(300);
    expect((await say("ana", "same", comment)).status).toBeLessThan(300);
    expect((await say("ben", "same", comment)).status).toBe(422);
    expect(await must("work_comments?select=id,author_id,text&work_id=eq.same", key.ben, "GET")).toEqual([{ id: comment, author_id: id.ana, text: "Done?" }]);
    expect((await one("same")).version).toBe(1);
    expect((await say("ana", "nothing")).status).toBe(424);
    for (const method of ["PATCH", "DELETE"]) expect((await rest(`work_comments?id=eq.${comment}`, key.ana, method, method === "PATCH" ? { text: "x" } : undefined)).status).toBe(403);
    expect((await rest("work_comments", key.ana, "POST", { id: randomUUID(), work_id: "same", author_id: id.ben, text: "Not Ben" })).status).toBe(403);
  });
});

describe("settings and company knowledge", () => {
  const save = (who: string, record_kind: string, record_id: string, new_data: object = {}, more: object = {}) => rest("rpc/save_record", key[who], "POST", { record_kind, record_id, record_scope: "company", new_data, seen_version: 0, ...more });
  const seen = async (who: string, kind: string) => ((await must(`records?select=id&kind=eq.${kind}&order=id`, key[who], "GET")) as { id: string }[]).map((r) => r.id);
  const one = async (record: string) => (await must(`records?id=eq.${record}`, SERVICE, "GET"))[0];
  const fact = (more: object = {}) => ({ access: "staff", rights: "internal", title: "Doors", text: "At ten", released: { title: "Doors", text: "At ten", version: 1 }, ...more });
  const idea = (more: object = {}) => ({ recordId: "", title: "Doors", text: "At nine", state: "waiting", until: null, reason: "", ...more });
  const club = { record_scope: "club" }, lisbon = { record_scope: "lisbon" };

  it("lets only those who run the company change its settings, and its staff read them", async () => {
    expect(await save("boss", "defaults", "workspace", { organisation: "FoN" })).toEqual({ status: 200, data: 1 });
    for (const who of ["ana", "ben"]) for (const kind of ["defaults", "team", "email-rule"]) expect((await save(who, kind, "workspace", {}, { seen_version: 1 })).status, `${who} ${kind}`).toBe(403);
    expect((await save("ben", "team", "bar", {}, club)).status).toBe(422);
    expect([await seen("ana", "defaults"), await seen("ben", "defaults"), await seen("stranger", "defaults")]).toEqual([["workspace"], ["workspace"], []]);
    expect((await save("boss", "defaults", "workspace")).status).toBe(409);
    expect((await save("stranger", "team", "x")).status).toBe(401);
    expect((await save("boss", "secret", "x")).status).toBe(400);
    for (const method of ["PATCH", "DELETE"]) expect((await rest("records?id=eq.workspace", key.boss, method, method === "PATCH" ? { version: 9 } : undefined)).status).toBe(403);
    expect((await rest("records", token({ role: "anon" }))).status).toBeGreaterThanOrEqual(400);
  });

  it("shows a connection only to those who run its event, and nobody fills in another event's", async () => {
    expect((await save("ben", "connection", "club|Gmail", { account: "x" }, club)).status).toBe(200);
    expect((await save("ben", "connection", "lisbon|Gmail", {}, club)).status).toBe(422);
    expect((await save("ben", "connection", "lisbon|Gmail", {}, lisbon)).status).toBe(403);
    expect([await seen("ana", "connection"), await seen("ben", "connection"), await seen("boss", "connection")]).toEqual([[], ["club|Gmail"], ["club|Gmail"]]);
  });

  it("keeps knowledge for administrators, on hold or of another event away from the rest", async () => {
    await save("boss", "knowledge", "c-staff", fact()); await save("boss", "knowledge", "c-admin", fact({ access: "admin" })); await save("boss", "knowledge", "c-hold", fact({ rights: "hold" }));
    await save("boss", "knowledge", "l-staff", fact(), lisbon); await save("ben", "knowledge", "x-club", fact(), club);
    expect(await seen("boss", "knowledge")).toEqual(["c-admin", "c-hold", "c-staff", "l-staff", "x-club"]);
    // Ana is staff in Lisbon, but only a Local Hero in the club.
    expect(await seen("ana", "knowledge")).toEqual(["c-staff", "l-staff"]);
    expect(await seen("ben", "knowledge")).toEqual(["c-staff", "x-club"]);
    expect((await save("ben", "knowledge", "l-staff", fact(), { ...club, seen_version: 1 })).status).toBe(403);
    expect(await must("record_changes?kind=eq.knowledge", key.ana, "GET")).toEqual([]);
  });

  it("lets those who run a place change its templates, and keeps every earlier version as it was", async () => {
    const text = (version: number, past: object[] = [], more: object = {}) => ({ id: "t1", name: "Offer", type: "Artist offer", body: `Words ${version}`, version, signers: [], past, ...more });
    const was = (version: number, who = "boss") => ({ name: "Offer", type: "Artist offer", body: `Words ${version}`, version, signers: [], by: id[who as keyof typeof id], at: "2026-12-30T10:00:00Z" });
    expect((await save("ana", "template", "t1", text(1))).status).toBe(403);
    expect((await save("ben", "template", "t1", text(1))).status).toBe(403);
    expect((await save("boss", "template", "t1", text(1))).status).toBe(200);
    expect((await save("ben", "template", "t-club", text(1, [], { id: "t-club" }), club)).status).toBe(200);
    // Ana is only a Local Hero in the club.
    expect([await seen("ana", "template"), await seen("ben", "template"), await seen("stranger", "template")]).toEqual([["t1"], ["t-club", "t1"], []]);
    const next = (data: object, seen_version = 1) => save("boss", "template", "t1", data, { seen_version });
    expect([(await next(text(2))).status, (await next(text(2, [{ ...was(1), body: "Other" }]))).status, (await next(text(2, [was(1, "ben")]))).status, (await next(text(3, [was(1)]))).status]).toEqual([422, 422, 422, 422]);
    expect((await next(text(2, [was(1)]))).status).toBe(200);
    // Two changes before the first was saved.
    expect((await next(text(4, [was(1), was(2), was(3)]), 2)).status).toBe(200);
    expect((await next(text(5, [{ ...was(1), at: "2026-12-31T10:00:00Z" }, was(2), was(3), was(4)]), 3)).status).toBe(422);
    expect((await next(text(5, [was(4)]), 3)).status).toBe(422);
  });

  it("keeps one letterhead and the design links for the company, and shows them to all staff", async () => {
    const paper = { company: "FoN", identity: "", header: "", footer: "", pages: "of" };
    for (const who of ["ana", "ben"]) expect((await save(who, "letterhead", "workspace", paper)).status).toBe(403);
    expect([(await save("boss", "letterhead", "workspace", paper)).status, (await save("boss", "letterhead", "other", paper)).status, (await save("boss", "letterhead", "workspace", paper, { ...club, seen_version: 1 })).status]).toEqual([200, 422, 422]);
    expect([(await save("boss", "figma", "photo", { url: "" })).status, (await save("ana", "figma", "video", { url: "" })).status, (await save("ben", "figma", "video", { url: "" }, club)).status]).toEqual([200, 403, 422]);
    expect([await seen("ana", "letterhead"), await seen("ben", "figma"), await seen("stranger", "letterhead")]).toEqual([["workspace"], ["photo"], []]);
  });

  it("shows drafts and ideas to their maker and to those who run the place, and keeps what a draft started with", async () => {
    const draft = (more: object = {}) => ({ title: "Offer", body: "{{fee}}", values: { fee: "900" }, version: 1, templateId: "t1", templateVersion: 1, stationery: { company: "FoN" }, ...more });
    expect([(await save("ana", "document", "d1", draft(), lisbon)).status, (await save("ana", "document", "d2", draft(), club)).status, (await save("ben", "document", "d3", draft(), club)).status]).toEqual([200, 403, 200]);
    expect([await seen("ana", "document"), await seen("ben", "document"), await seen("boss", "document")]).toEqual([["d1"], ["d3"], ["d1", "d3"]]);
    const change = (who: string, more: object, place: object = lisbon) => save(who, "document", "d1", draft({ version: 2, ...more }), { ...place, seen_version: 1 });
    expect([(await change("ben", {})).status, (await change("ana", { body: "Other" })).status, (await change("ana", { stationery: { company: "X" } })).status, (await change("boss", {}, club)).status]).toEqual([403, 422, 422, 422]);
    expect((await change("ana", { values: { fee: "950" } })).status).toBe(200);
    expect([(await save("ana", "idea", "i1", { id: "i1", name: "Beach" })).status, (await save("ana", "idea", "i2", {}, lisbon)).status, (await save("ben", "idea", "i1", {}, { seen_version: 1 })).status]).toEqual([200, 422, 403]);
    expect([await seen("ana", "idea"), await seen("ben", "idea"), await seen("boss", "idea")]).toEqual([["i1"], [], ["i1"]]);
    expect((await save("ana", "idea", "i1", { id: "i1", name: "Beach", removed: true }, { seen_version: 1 })).status).toBe(200);
    expect(await must("record_changes?kind=in.(document,idea)", key.ana, "GET")).toEqual([]);
  });

  it("lets staff write a draft of a fact, but not release or change it", async () => {
    expect((await save("ana", "knowledge", "draft", fact({ released: null }), lisbon)).status).toBe(200);
    expect((await save("ana", "knowledge", "draft", fact(), { ...lisbon, seen_version: 1 })).status).toBe(403);
    expect((await save("ana", "knowledge", "draft2", fact(), lisbon)).status).toBe(403);
    expect((await save("ana", "knowledge", "draft2", { title: "No word about release" }, lisbon)).status).toBe(403);
    expect((await save("ana", "knowledge", "draft2", fact({ released: null }), club)).status).toBe(403);
  });

  it("takes suggestions from staff, and a decision only from those who run the place", async () => {
    expect((await save("ana", "suggestion", "s1", idea({ recordId: "l-staff" }), lisbon)).status).toBe(200);
    expect((await save("ana", "suggestion", "s2", idea({ state: "approved" }), lisbon)).status).toBe(422);
    expect((await save("ana", "suggestion", "s2", idea({ recordId: "c-admin" }))).status).toBe(403);
    expect((await save("ana", "suggestion", "s2", idea({ recordId: "c-staff" }), lisbon)).status).toBe(403);
    expect((await save("ana", "suggestion", "s2", idea({ recordId: "nothing" }), lisbon)).status).toBe(424);
    expect((await save("ana", "suggestion", "s2", idea(), club)).status).toBe(403);
    expect((await save("ana", "suggestion", "s1", idea({ state: "rejected" }), { ...lisbon, seen_version: 1 })).status).toBe(403);
    expect([await seen("ana", "suggestion"), await seen("ben", "suggestion"), await seen("boss", "suggestion")]).toEqual([["s1"], [], ["s1"]]);
  });

  it("approves a suggestion only together with the knowledge, and decides once", async () => {
    const yes = idea({ recordId: "l-staff", state: "approved", title: "Other words" });
    expect((await save("boss", "suggestion", "s1", yes, { ...lisbon, seen_version: 1 })).status).toBe(422);
    await save("boss", "knowledge", "l-staff", fact({ text: "At nine", released: { title: "Doors", text: "At nine", version: 2 } }), { ...lisbon, seen_version: 1 });
    expect((await save("boss", "suggestion", "s1", { ...yes, recordId: "c-staff" }, { ...lisbon, seen_version: 1 })).status).toBe(422);
    expect((await save("boss", "suggestion", "s1", yes, { ...lisbon, seen_version: 1 })).data).toBe(2);
    expect((await one("s1"))).toMatchObject({ created_by: id.ana, data: { state: "approved", title: "Doors", decided: { by: id.boss } } });
    expect((await save("boss", "suggestion", "s1", idea({ state: "rejected" }), { ...lisbon, seen_version: 2 })).status).toBe(422);
  });
});

describe("feedback", () => {
  const f1 = randomUUID(), jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64");
  const save = (who: string, feedback_id: string, more: object = {}) => rest("rpc/save_feedback", key[who], "POST", { feedback_id, feedback_kind: "problem", feedback_text: "It broke", new_context: { person: "Somebody else", path: "/" }, is_done: false, seen_version: 0, ...more });
  const picture = (who: string, picture_base64: string, feedback_id = f1) => rest("rpc/add_feedback_picture", key[who], "POST", { feedback_id, picture_base64 });
  const seen = async (who: string) => (await must("feedback?select=id,has_picture,done,version,context", key[who], "GET"));

  it("shows a report to its writer and to those who run the company, under the real name", async () => {
    expect(await save("ana", f1)).toEqual({ status: 200, data: 1 });
    const line = { id: f1, has_picture: false, done: false, version: 1, context: { person: "ana", path: "/" } };
    // Ben runs an event, not the company.
    expect([await seen("ana"), await seen("ben"), await seen("boss"), await seen("stranger")]).toEqual([[line], [], [line], []]);
    expect((await save("stranger", randomUUID())).status).toBe(401);
  });

  it("takes one picture, only from the writer, and only a real one", async () => {
    expect((await picture("ana", jpeg, randomUUID())).status).toBe(424);
    expect((await picture("ben", jpeg)).status).toBe(403);
    expect((await picture("ana", Buffer.from("<svg>").toString("base64"))).status).toBe(400);
    for (let i = 0; i < 2; i++) expect((await picture("ana", jpeg)).status).toBeLessThan(300);
    expect((await picture("ana", Buffer.from([0xff, 0xd8, 0xff, 9]).toString("base64"))).status).toBe(422);
    expect((await must(`feedback?id=eq.${f1}&select=picture`, key.boss, "GET"))[0].picture).toBe("\\xffd8ffe00102");
    expect(await must(`feedback?id=eq.${f1}&select=picture`, key.ben, "GET")).toEqual([]);
  });

  it("is marked as done by those who run the company, and deleted by them or the writer", async () => {
    expect((await save("ana", f1, { is_done: true, seen_version: 1 })).status).toBe(403);
    expect((await save("boss", f1, { is_done: true, feedback_text: "Other words", seen_version: 1 })).data).toBe(2);
    expect((await must(`feedback?id=eq.${f1}&select=text,done`, key.ana, "GET"))).toEqual([{ text: "It broke", done: true }]);
    expect((await rest("rpc/remove_feedback", key.ben, "POST", { feedback_id: f1 })).status).toBe(403);
    expect((await rest(`feedback?id=eq.${f1}`, key.ana, "DELETE")).status).toBe(403);
    expect((await rest("rpc/remove_feedback", key.ana, "POST", { feedback_id: f1 })).status).toBeLessThan(300);
    expect(await seen("boss")).toEqual([]);
    expect((await must("record_changes?kind=eq.feedback&order=id.desc&limit=1", key.boss, "GET"))[0]).toMatchObject({ person_id: id.ana, record_id: f1, before: { created_by: id.ana }, after: null });
  });
});

describe("pages and dates", () => {
  const page = (who: string, page_id: string, more: object = {}) => rest("rpc/save_page", key[who], "POST", { page_id, page_scope: "club", page_title: "Handover", page_module: "", new_blocks: [], seen_version: 0, ...more });
  const say = (who: string, on_page: string, more: object = {}) => rest("rpc/save_page_comment", key[who], "POST", { comment_id: randomUUID(), on_page, on_block: null, quoted: "", reply_to: null, comment_text: "When?", is_resolved: false, seen_version: 0, ...more });
  const date = (who: string, date_id: string, more: object = {}) => rest("rpc/save_date", key[who], "POST", { date_id, date_scope: "club", date_kind: "hold", date_title: "Load-in", on_day: "2027-02-01", seen_version: 0, ...more });
  const ids = async (who: string, table: string) => (await must(`${table}?select=id&order=id`, key[who], "GET") as { id: string }[]).map((x) => x.id);

  it("shares them with the staff of the event, and with nobody else", async () => {
    // Ana is staff in Lisbon and a Local Hero in the club.
    expect([(await page("ben", "pg-club")).data, (await page("ana", "pg-lis", { page_scope: "lisbon" })).data, (await page("ana", "pg-co", { page_scope: "company" })).data]).toEqual([1, 1, 1]);
    expect([(await date("ben", "d-club")).data, (await date("ana", "d-lis", { date_scope: "lisbon" })).data]).toEqual([1, 1]);
    expect([await ids("ana", "pages"), await ids("ben", "pages"), await ids("boss", "pages"), await ids("stranger", "pages")]).toEqual([["pg-co", "pg-lis"], ["pg-club", "pg-co"], ["pg-club", "pg-co", "pg-lis"], []]);
    expect([await ids("ana", "calendar_dates"), await ids("ben", "calendar_dates")]).toEqual([["d-lis"], ["d-club"]]);
    expect([(await page("ana", "pg-club", { seen_version: 1 })).status, (await page("ana", "x")).status, (await page("ben", "pg-lis", { seen_version: 1 })).status, (await date("ben", "d-lis", { seen_version: 1 })).status, (await say("ana", "pg-club")).status]).toEqual([403, 403, 403, 403, 403]);
    // Nobody moves a page into an event that is not theirs.
    expect((await page("ben", "pg-club", { page_scope: "lisbon", seen_version: 1 })).status).toBe(403);
    expect([(await page("stranger", "x")).status, (await page("ben", "x", { page_scope: "nowhere" })).status]).toEqual([401, 424]);
    for (const table of ["pages", "page_comments", "calendar_dates", "chat_rooms", "chat_messages", "chat_seen"]) {
      expect((await rest(table, token({ role: "anon" }))).status, table).toBeGreaterThanOrEqual(400);
      // Not even an administrator writes past the functions.
      const column = table === "chat_seen" ? "room_id" : "id", none = randomUUID();
      for (const method of ["POST", "PATCH", "DELETE"]) expect((await rest(method === "POST" ? table : `${table}?${column}=eq.${none}`, key.boss, method, method === "DELETE" ? undefined : { [column]: none })).status, `${method} ${table}`).toBe(403);
    }
  });

  it("stops a change on an old version, and does not write the history once a second", async () => {
    expect((await page("ben", "pg-co", { page_scope: "company" })).status).toBe(409);
    for (const n of [1, 2, 3]) expect((await page("ana", "pg-co", { page_scope: "company", page_title: `Text ${n}`, seen_version: n })).data).toBe(n + 1);
    expect((await page("ben", "pg-co", { page_scope: "company", page_title: "Ben's", seen_version: 4 })).data).toBe(5);
    const lines = await must("record_changes?kind=eq.page&record_id=eq.pg-co&order=id", key.boss, "GET") as { person_id: string; before: { title: string } | null }[];
    expect(lines.map((x) => [x.person_id, x.before?.title ?? null])).toEqual([[id.ana, null], [id.ben, "Text 3"]]);
  });

  it("keeps who commented, lets staff resolve, and opens a thread again with an answer", async () => {
    const root = randomUUID(), answer = randomUUID();
    const one = async () => (await must(`page_comments?id=eq.${root}`, SERVICE, "GET"))[0];
    expect((await say("ana", "pg-co", { comment_id: root, on_block: "b1", quoted: "Doors" })).data).toBe(1);
    expect((await say("ana", "pg-co", { comment_id: root })).status).toBe(409);
    // The words stay, whatever is sent with the decision.
    expect((await say("ben", "pg-co", { comment_id: root, comment_text: "Other", is_resolved: true, seen_version: 1 })).data).toBe(2);
    expect(await one()).toMatchObject({ author_id: id.ana, text: "When?", resolved_by: id.ben, version: 2 });
    expect((await say("ana", "pg-co", { comment_id: answer, reply_to: root })).data).toBe(1);
    expect(await one()).toMatchObject({ resolved_by: null, resolved_at: null, version: 3 });
    expect([(await say("ana", "pg-co", { reply_to: answer })).status, (await say("ana", "pg-lis", { reply_to: root })).status, (await say("ana", "never")).status, (await say("ana", "never", { seen_version: 1 })).status]).toEqual([424, 424, 424, 410]);
    expect(await must("page_comments?select=id", key.stranger, "GET")).toEqual([]);
  });

  it("is deleted by its maker or by those who run the event, and says so to whoever still writes", async () => {
    const remove = (who: string, what: string, body: object) => rest(`rpc/remove_${what}`, key[who], "POST", body);
    expect((await remove("ben", "page", { page_id: "pg-co" })).status).toBe(403);
    // A page of another event looks the same as one that never was.
    expect([(await remove("ben", "page", { page_id: "pg-lis" })).status, (await remove("ben", "page", { page_id: "never" })).status]).toEqual([204, 204]);
    expect(await ids("ana", "pages")).toEqual(["pg-co", "pg-lis"]);
    expect((await remove("ana", "page", { page_id: "pg-co" })).status).toBe(204);
    expect([await ids("boss", "pages"), await ids("boss", "page_comments")]).toEqual([["pg-club", "pg-lis"], []]);
    expect((await must("record_changes?kind=eq.page&record_id=eq.pg-co&order=id.desc&limit=1", key.boss, "GET"))[0].before.comments).toHaveLength(2);
    expect((await page("ben", "pg-co", { page_scope: "company", seen_version: 5 })).status).toBe(410);
    expect((await date("ben", "d-club", { date_title: "Load-out", seen_version: 1 })).data).toBe(2);
    expect((await remove("boss", "date", { date_id: "d-club" })).status).toBe(204);
    expect((await date("ben", "d-club", { seen_version: 2 })).status).toBe(410);
  });
});

describe("chat", () => {
  const channel = (who: string, channel_id: string, channel_name: string, channel_scope = "club") => rest("rpc/open_channel", key[who], "POST", { channel_id, channel_name, channel_scope });
  const send = (who: string, to_room: string, more: object = {}) => rest("rpc/send_message", key[who], "POST", { message_id: randomUUID(), to_room, message_text: "Hello", reply_to: null, about_work: null, assets: [], ...more });
  const react = (who: string, message_id: string, is_on = true, emoji = "👍") => rest("rpc/react_to_message", key[who], "POST", { message_id, emoji, is_on });
  const rooms = async (who: string) => (await must("chat_rooms?select=id&order=id", key[who], "GET") as { id: string }[]).map((r) => r.id);
  const texts = async (who: string) => (await must("chat_messages?select=text&order=step", key[who], "GET") as { text: string }[]).map((m) => m.text);
  const direct = (a: string, b: string) => `dm:${[id[a], id[b]].sort().join(":")}`;

  it("lets the staff of an event use its channels, and nobody else", async () => {
    expect([(await channel("ben", "c-club", "bar")).status, (await channel("ana", "c-lis", "bar", "lisbon")).status, (await channel("ana", "c-co", "all", "company")).status]).toEqual([204, 204, 204]);
    expect((await channel("ben", "c-club", "bar")).status).toBe(204);
    expect([(await channel("boss", "c-club", "bar")).status, (await channel("boss", "c-2", "bar")).status, (await channel("ana", "c-3", "door")).status, (await channel("stranger", "c-4", "x")).status]).toEqual([422, 422, 403, 401]);
    expect([await rooms("ana"), await rooms("ben"), await rooms("stranger")]).toEqual([["c-co", "c-lis"], ["c-club", "c-co"], []]);
    await send("ben", "c-club", { message_text: "Club only" }); await send("ana", "c-co", { message_text: "Everybody" });
    expect([await texts("ana"), await texts("ben"), await texts("stranger")]).toEqual([["Everybody"], ["Club only", "Everybody"], []]);
    expect([(await send("ana", "c-club")).status, (await send("stranger", "c-co")).status, (await send("ana", "c-none")).status, (await send("ana", "c-co", { message_text: " " })).status]).toEqual([403, 401, 424, 400]);
  });

  it("keeps a direct conversation between its two people, also from administrators", async () => {
    const room = direct("ana", "ben"), message_id = randomUUID();
    expect((await send("boss", room)).status).toBe(403);
    expect((await send("ana", room, { message_id, message_text: "Between us" })).status).toBe(204);
    expect([(await rooms("ana")).includes(room), (await rooms("ben")).includes(room), (await rooms("boss")).includes(room)]).toEqual([true, true, false]);
    expect(await texts("boss")).toEqual(["Club only", "Everybody"]);
    expect(await must(`chat_messages?id=eq.${message_id}`, key.boss, "GET")).toEqual([]);
    expect([(await send("boss", room)).status, (await react("boss", message_id)).status, (await send("boss", room, { reply_to: message_id })).status]).toEqual([403, 422, 403]);
    expect(JSON.stringify([await must("record_changes", key.boss, "GET"), await must("access_changes", key.boss, "GET")])).not.toContain("Between us");
    // One conversation per pair, with two real members of staff.
    expect((await send("ana", `dm:${room.split(":").slice(1).reverse().join(":")}`)).status).toBe(403);
    expect([(await send("ana", `dm:${id.ana}:${id.ana}`)).status, (await send("ana", `dm:${[id.ana, randomUUID()].sort().join(":")}`)).status]).toEqual([403, 403]);
  });

  it("writes a message once, under the real name, and answers only in the same room", async () => {
    const message_id = randomUUID();
    for (let i = 0; i < 2; i++) expect((await send("ana", "c-co", { message_id, message_text: "Once" })).status).toBe(204);
    expect((await send("ben", "c-co", { message_id })).status).toBe(422);
    expect((await texts("ben")).filter((t) => t === "Once")).toHaveLength(1);
    expect((await must(`chat_messages?id=eq.${message_id}`, key.ben, "GET"))[0].author_id).toBe(id.ana);
    expect([(await send("ben", "c-co", { reply_to: message_id })).status, (await send("ben", "c-club", { reply_to: message_id })).status]).toEqual([204, 422]);
  });

  it("gives every message and reaction the next number, also when many write at once", async () => {
    const message_id = randomUUID(), steps = async () => (await must("chat_messages?select=id,step,reactions&order=step.desc", key.ben, "GET")) as { id: string; step: number; reactions: object }[];
    await send("ana", "c-co", { message_id });
    const before = (await steps())[0].step;
    await Promise.all([react("ana", message_id), react("ben", message_id), ...Array.from({ length: 6 }, () => send("ben", "c-co"))]);
    await react("ben", message_id);
    const now = await steps();
    expect(new Set(now.map((m) => m.step)).size).toBe(now.length);
    expect(now[0].id).toBe(message_id);
    expect(now[0].step).toBeGreaterThan(before + 6);
    expect((now[0].reactions as Record<string, string[]>)["👍"].toSorted()).toEqual([id.ana, id.ben].sort());
    await react("ana", message_id, false); await react("ben", message_id, false);
    expect((await steps())[0].reactions).toEqual({});
    expect((await react("ana", message_id, true, "x")).status).toBe(422);
  });

  it("remembers how far each person has read, only forwards and only for them", async () => {
    const seen = (who: string, seen_at: string, seen_room = "c-co") => rest("rpc/mark_seen", key[who], "POST", { seen_room, seen_at });
    await seen("ana", "2026-01-02T00:00:00Z"); await seen("ana", "2026-01-01T00:00:00Z"); await seen("ana", "2026-01-01T00:00:00Z", "c-club"); await seen("ana", "2999-01-01T00:00:00Z", "@me");
    const mine = await must("chat_seen?order=room_id", key.ana, "GET") as { room_id: string; at: string }[];
    expect(mine.map((x) => x.room_id).sort()).toEqual(["@me", "c-co"]);
    expect(new Date(mine.find((x) => x.room_id === "c-co")!.at).toISOString()).toBe("2026-01-02T00:00:00.000Z");
    expect(new Date(mine.find((x) => x.room_id === "@me")!.at).getFullYear()).toBeLessThan(2100);
    expect(await must("chat_seen", key.boss, "GET")).toEqual([]);
  });
});

describe("what people can reach", () => {
  it("shows only your events and your own record", async () => {
    expect((await must("scopes?select=id&order=id", key.ana, "GET"))).toEqual([{ id: "club" }, { id: "lisbon" }]);
    expect((await must("scopes?select=id", key.ben, "GET"))).toEqual([{ id: "club" }]);
    expect((await must("people?select=name", key.ana, "GET"))).toEqual([{ name: "ana" }]);
    expect((await must("memberships?select=person_id", key.ben, "GET"))).toEqual([{ person_id: id.ben }]);
    expect((await must("people?select=name", key.boss, "GET")).length).toBe(3);
  });

  it("tells staff the names of colleagues, and nothing more", async () => {
    expect(await must("rpc/colleagues", key.ana, "POST")).toEqual(["ana", "ben", "boss"].map((name) => ({ id: id[name], name, team: expect.any(String) })));
    expect(await must("rpc/colleagues", key.stranger, "POST")).toEqual([]);
    expect((await rest("rpc/colleagues", token({ role: "anon" }), "POST")).status).toBeGreaterThanOrEqual(400);
  });

  it("gives nothing to a sign-in that nobody added, and refuses visitors and false passes", async () => {
    for (const table of ["scopes", "people", "memberships", "grants", "access_changes", "portal_functions", "presets", "preset_rights"]) {
      expect((await must(table, key.stranger, "GET")), table).toEqual([]);
      expect((await rest(table, "")).status, table).toBe(401);
    }
    expect((await access("stranger")).size).toBe(0);
    expect((await rest("rpc/my_access", "", "POST")).status).toBe(401);
    expect((await rest("people", token({ role: "service_role" }, "another-secret-that-is-long-enough-to-use"))).status).toBe(401);
    expect((await rest("people", token({ role: "authenticated", sub: randomUUID(), exp: 1 }))).status).toBe(401);
  });

  it("does not let staff change their own rights, not even with full access in an event", async () => {
    for (const who of ["ana", "ben"]) {
      expect((await rest(`people?id=eq.${id[who]}`, key[who], "PATCH", { is_admin: true })).data).toEqual([]);
      expect((await rest(`memberships?person_id=eq.${id[who]}`, key[who], "PATCH", { preset_id: "full" })).data).toEqual([]);
      expect((await rest("memberships", key[who], "POST", { person_id: id[who], scope_id: "company", preset_id: "full" })).status).toBe(403);
      expect((await rest("grants", key[who], "POST", { scope_id: "club", person_id: id[who], function_name: "Offers", right: "approve", allowed: true })).status).toBe(403);
      expect((await rest("preset_rights", key[who], "POST", { preset_id: "creative", function_name: "Offers", right: "approve" })).status).toBe(403);
    }
    expect((await must(`people?id=eq.${id.ana}&select=is_admin`, SERVICE, "GET"))).toEqual([{ is_admin: false }]);
    expect((await must(`memberships?person_id=eq.${id.ana}&select=preset_id&order=preset_id`, SERVICE, "GET"))).toEqual([{ preset_id: "creative" }, { preset_id: "local-hero" }]);
  });

  it("keeps the rules' own functions and the join to a sign-in out of the API", async () => {
    expect((await rest("rpc/person_has_right", key.ana, "POST", { person: id.boss, scope: "club", fn: "Offers", wanted: "read" })).status).toBe(404);
    expect((await rest(`people?id=eq.${id.ben}`, key.boss, "PATCH", { user_id: null })).status).toBe(403);
  });
});

describe("managing people and rights", () => {
  const person = (who: string, target: string, seen_version: number, more: object = {}) => rest("rpc/save_person", key[who], "POST", { target, new_email: "fay@fon.test", new_name: "Fay", new_title: "", new_team: "", new_admin: false, new_active: true, places: {}, seen_version, ...more });
  const rights = (who: string, ...changes: object[]) => rest("rpc/save_rights", key[who], "POST", { changes: changes.map((c) => ({ scope: "lisbon", person: null, preset: "creative", fn: "Offers", right: "approve", was: null, allowed: true, ...c })) });
  const places = async (who: string) => Object.fromEntries((await must(`memberships?person_id=eq.${who}`, SERVICE, "GET") as { scope_id: string; preset_id: string }[]).map((m) => [m.scope_id, m.preset_id]));
  const fay = randomUUID();

  it("lets only administrators add a person, with a role in each place", async () => {
    for (const who of ["ana", "ben"]) expect((await person(who, fay, 0)).status, who).toBe(403);
    expect((await person("stranger", fay, 0)).status).toBe(401);
    expect((await rest("rpc/save_person", token({ role: "anon" }), "POST", {})).status).toBeGreaterThanOrEqual(400);
    expect(await person("boss", fay, 0, { new_email: " Fay@FoN.test ", places: { club: "creative", lisbon: "full" } })).toEqual({ status: 200, data: 1 });
    expect((await must(`people?id=eq.${fay}`, SERVICE, "GET"))[0]).toMatchObject({ email: "fay@fon.test", name: "Fay", is_admin: false, version: 1 });
    expect(await places(fay)).toEqual({ club: "creative", lisbon: "full" });
    expect((await person("boss", randomUUID(), 0)).status).toBe(422);
  });

  it("changes a person and their places together, only on what the administrator saw", async () => {
    expect((await person("boss", fay, 0)).status).toBe(409);
    // One wrong place: nothing of it is saved.
    expect((await person("boss", fay, 1, { new_name: "Other", places: { nowhere: "creative" } })).status).toBeGreaterThanOrEqual(400);
    expect([(await must(`people?id=eq.${fay}`, SERVICE, "GET"))[0].name, await places(fay)]).toEqual(["Fay", { club: "creative", lisbon: "full" }]);
    const lines = async () => (await must("access_changes?table_name=eq.memberships&select=id", key.boss, "GET")).length;
    const before = await lines();
    expect((await person("boss", fay, 1, { places: { club: "local-hero", lisbon: "full" } })).data).toBe(2);
    expect([await places(fay), await lines() - before]).toEqual([{ club: "local-hero", lisbon: "full" }, 1]);
    expect((await person("boss", fay, 2)).data).toBe(3);
    expect(await places(fay)).toEqual({});
  });

  it("keeps administrators from locking themselves out, and the email of a sign-in as it is", async () => {
    const boss = (more: object) => person("boss", id.boss, 1, { new_email: "boss@fon.test", new_name: "boss", new_admin: true, ...more });
    expect([(await boss({ new_admin: false })).status, (await boss({ new_active: false })).status, (await boss({ new_email: "new@fon.test" })).status]).toEqual([422, 422, 422]);
    expect((await must(`people?id=eq.${id.boss}`, SERVICE, "GET"))[0]).toMatchObject({ is_admin: true, active: true, email: "boss@fon.test", version: 1 });
  });

  it("saves reviewed rights at once or not at all, and only by administrators", async () => {
    for (const who of ["ana", "ben"]) expect((await rights(who, { scope: "club" })).status, who).toBe(403);
    expect((await rights("boss", {}, { fn: "Show day", was: true })).status).toBe(409);
    expect((await access("ana")).has("lisbon|Offers|approve")).toBe(false);
    expect((await rights("boss", {}, { person: id.ana, preset: null, fn: "Show day", right: "read", allowed: false })).status).toBeLessThan(300);
    const now = await access("ana");
    expect([now.has("lisbon|Offers|approve"), now.has("lisbon|Show day|read")]).toEqual([true, false]);
    expect((await rights("boss", { preset: "full" })).status).toBe(422);
    expect((await rights("boss", { was: true, allowed: false })).status).toBeLessThan(300);
    const mine = async (who: string) => (await must("rpc/my_grants", key[who], "POST")).length;
    expect([await mine("ana"), await mine("ben"), await mine("boss"), await mine("stranger")]).toEqual([2, 0, 1, 0]);
    expect((await rights("boss", { was: false, allowed: null }, { person: id.ana, preset: null, fn: "Show day", right: "read", was: false, allowed: null })).status).toBeLessThan(300);
    expect(await must("grants", key.boss, "GET")).toEqual([]);
  });
});

describe("sign-in", () => {
  it("joins only a confirmed email, also when the account came first", async () => {
    const user = async (name: string) => (await must(`people?email=eq.${name}@fon.test&select=user_id`, SERVICE, "GET"))[0].user_id;
    await addPerson("cleo");
    const cleo = await account("cleo@fon.test", false);
    expect(await user("cleo")).toBeNull();
    await call(AUTH_URL, `/admin/users/${cleo}`, SERVICE, "PUT", { email_confirm: true });
    expect(await user("cleo")).toBe(cleo);
    const dan = await account("dan@fon.test");
    await addPerson("dan");
    expect(await user("dan")).toBe(dan);
  });

  it("does not let people make accounts alone", async () => {
    expect((await call(AUTH_URL, "/signup", "", "POST", { email: "new@fon.test", password })).status).toBe(422);
  });

  it("stops a person the moment they are switched off, with the same pass", async () => {
    await must(`people?id=eq.${id.ben}`, key.boss, "PATCH", { active: false });
    expect((await access("ben")).size).toBe(0);
    expect(await must("scopes", key.ben, "GET")).toEqual([]);
    await must(`people?id=eq.${id.ben}`, key.boss, "PATCH", { active: true });
    expect((await access("ben")).size).toBeGreaterThan(0);
  });
});

describe("safety", () => {
  it("keeps one administrator, also when two leave at the same moment", async () => {
    expect((await rest(`people?id=eq.${id.boss}`, key.boss, "PATCH", { active: false })).status).toBe(400);
    expect((await rest(`people?id=eq.${id.boss}`, key.boss, "DELETE")).status).toBe(400);
    const second = await addPerson("eva", { is_admin: true });
    const both = await Promise.all([id.boss, second].map((x) => rest(`people?id=eq.${x}`, SERVICE, "PATCH", { is_admin: false })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    await must(`people?id=eq.${id.boss}`, SERVICE, "PATCH", { is_admin: true });
  });

  it("writes down who changed rights, and nobody can edit that", async () => {
    await must("memberships", key.boss, "POST", { person_id: id.ben, scope_id: "lisbon", preset_id: "creative" });
    const [last] = await must("access_changes?order=id.desc&limit=1", key.boss, "GET");
    const [boss] = await must(`people?id=eq.${id.boss}&select=user_id`, SERVICE, "GET");
    expect(last).toMatchObject({ by_user: boss.user_id, table_name: "memberships", action: "insert", after: { person_id: id.ben, scope_id: "lisbon" } });
    expect((await rest(`access_changes?id=eq.${last.id}`, key.boss, "DELETE")).status).toBe(403);
    expect(await must("access_changes", key.ana, "GET")).toEqual([]);
  });
});

describe("cases, bookings and purchases", () => {
  // Fern runs the hall. Gil is creative there and gets single rights, one by one.
  const NOW = "2027-01-02T10:00:00.000Z", TODAY = "2027-01-02";
  const act = (who: string): Act => ({ by: who === PARTY ? PARTY : id[who], at: NOW });
  const ok = <T,>(x: T | string): T => { if (typeof x === "string") throw new Error(x); return x; };
  type Saved = { id: string; kind: string; version: number; record: Record<string, never> };
  const put = (kind: string, record: object, version = 0) => ({ kind, version, record });
  const save = (who: string, ...entries: object[]) => rest("rpc/save_business", key[who], "POST", { entries });
  const see = async (who: string) => new Map((await must("rpc/my_business", key[who], "POST") as Saved[]).map((x) => [x.id, x]));
  const allow = (fn: string, ...rights: string[]) => must("grants", SERVICE, "POST", rights.map((right) => ({ scope_id: "hall", person_id: id.gil, preset_id: null, function_name: fn, right, allowed: true })));
  const forget = () => must(`grants?person_id=eq.${id.gil}`, SERVICE, "DELETE");
  const slot = (from: string, to: string, stage = "Main") => ({ stage, start: `2027-03-13T${from}`, end: `2027-03-13T${to}`, zone: "Europe/Lisbon" });
  const terms = { ...emptyTerms(), fee: 6000, deposit: 3000, depositDue: "2027-02-01", balanceDue: "2027-03-20", expires: "2027-01-20", announceFrom: "2027-02-01", billing: "Second line" };
  const none: Artists = { bookings: [], approvals: [], outputs: [], cues: [] };
  function offered(artist: string, when = slot("20:00", "21:00")): Artists {
    let s = ok(startBooking(none, { scope: "hall", artist, agency: "North", contact: "Kim", email: "kim@agency.test", ownerId: id.fern, slot: when }, act("fern")));
    const { id: b } = s.bookings[0];
    s = ok(saveDraft(s, b, terms)); s = ok(issue(s, b, 0, "Dear Kim, 6000 euro", TODAY, act("fern"))); s = ok(respond(s, b, 1, "accepted", {}, "", TODAY, act(PARTY)));
    return ok(addNote(s, b, "Ask for less", act("fern")));
  }
  const order = () => {
    let s = ok(saveVendor({ vendors: [], purchases: [], orders: [] }, { ...emptyVendor(), name: `Sound ${randomUUID()}`, email: `${randomUUID()}@v.test`, contact: "Lee" }));
    const v = s.vendors[0].id;
    s = ok(savePurchase(s, null, { scope: "hall", title: "Speakers", kind: "goods", department: "Production", ownerId: id.fern, approverId: id.fern, site: "Dock", needBy: "2027-03-01", budget: 2000, link: "", lines: [{ id: "l1", item: "Speaker", quantity: 10, unit: "piece", spec: "", criteria: "" }] }, act("fern")));
    const r = s.purchases[0].id;
    s = ok(submitPurchase(s, r, act("fern"))); s = ok(decidePurchase(s, r, 1, 2000, true, "", act("fern"))); s = ok(invite(s, r, [v], "2027-01-10", TODAY, act("fern")));
    s = ok(sendQuote(s, r, v, 0, { currency: "EUR", freight: 0, taxIncluded: false, taxRate: 0, leadDays: 5, validUntil: "2027-02-01", terms: "30 days", note: "", link: "", lines: [{ lineId: "l1", quantity: 10, price: 100 }] }, act(PARTY)));
    return ok(award(s, r, { vendorId: v, quoteN: 1, quantities: { l1: 10 }, freight: 0, reason: "Best price" }, TODAY, act("fern")));
  };
  const allOf = (s: Purchasing) => [put("vendor", s.vendors[0]), put("purchase", s.purchases[0]), put("order", s.orders[0])];

  beforeAll(async () => {
    await must("scopes", SERVICE, "POST", { id: "hall", name: "Hall" });
    for (const [name, preset_id] of [["fern", "full"], ["gil", "creative"]]) { id[name] = await addPerson(name); await must("memberships", SERVICE, "POST", { person_id: id[name], scope_id: "hall", preset_id }); await account(`${name}@fon.test`); key[name] = await signIn(`${name}@fon.test`); }
    // Records of signed-in people get ids that nobody else can get.
    signInAs({ id: id.fern, name: "Fern", title: "", isAdmin: false, events: [], colleagues: [] });
  });

  it("asks for the same function of each case, and hides the same items, as the portal", async () => {
    const made = CASE_TYPES.map((t) => { const c = ok(openCase([], { typeId: t.id, scope: "hall", party: t.id, contact: "", ownerId: id.fern }, act("fern"))); return { ...c, items: c.items.map((i) => ({ ...i, revisions: [{ n: 1, ...act(PARTY), text: "secret", link: "", decisions: [] }] })) } as Case; });
    expect((await save("fern", ...made.map((c) => put("case", c)))).status).toBe(200);
    for (const fn of new Set(CASE_TYPES.map((t) => t.fn))) {
      await forget(); if (fn !== "Vendors & venue" && fn !== "Advancing") await allow(fn, "read");
      const found = await see("gil");
      for (const c of made.filter((x) => CASE_TYPES.find((t) => t.id === x.typeId)!.fn === fn)) {
        const seen = found.get(`case:${c.id}`)!.record as unknown as Case;
        expect(seen.items.filter((i) => !i.revisions[0].text).map((i) => i.title), c.typeId).toEqual(c.items.filter((i) => isPrivate(c, i)).map((i) => i.title));
        expect(seen.items.map(itemState)).toEqual(c.items.map(itemState));
        expect((await save("gil", put("case", { ...seen, stage: 1 }, 1))).status).toBe(403);
      }
      if (fn !== "Vendors & venue" && fn !== "Advancing") expect([...found.values()].filter((x) => x.kind === "case" && !["vendor", "artist"].includes((x.record as unknown as Case).typeId)).map((x) => (x.record as unknown as Case).typeId).sort()).toEqual(CASE_TYPES.filter((t) => t.fn === fn).map((t) => t.id).sort());
    }
    await forget();
    expect([(await see("ana")).size, (await see("boss")).size >= made.length, (await rest("rpc/my_business", key.stranger, "POST")).status, (await save("stranger", put("case", made[0]))).status, (await save("ana", put("case", made[0], 1))).status]).toEqual([0, true, 401, 401, 403]);
    for (const method of ["GET", "POST", "PATCH", "DELETE"]) expect((await rest("business_records?id=eq.cabcdef", key.boss, method, method === "GET" || method === "DELETE" ? undefined : { id: "x" })).status, method).toBe(403);
    expect((await rest("rpc/my_business", token({ role: "anon" }), "POST")).status).toBeGreaterThanOrEqual(400);
  });

  it("shows a booking without money, notes and contact, and keeps them when somebody else changes the rest", async () => {
    const s = offered("Nova"), b = s.bookings[0], at = `booking:${b.id}`;
    expect((await save("fern", put("booking", b))).data).toEqual({ [at]: 1 });
    const seen = (await see("gil")).get(at)!.record as unknown as Booking;
    // Creative staff read Artists, so they see that there is an offer, and not the fee.
    expect(seen).toMatchObject({ artist: "Nova", contact: "", email: "", draft: null, hidden: "contact money" });
    expect(seen.offers[0]).toMatchObject({ letter: "", answer: "accepted", terms: { fee: null, deposit: 0, tax: "", expires: "2027-01-20", billing: "Second line" } });
    expect(JSON.stringify(seen)).not.toMatch(/6000|3000|agency\.test/);
    expect((await save("gil", put("booking", { ...seen, agency: "South" }, 1))).status).toBe(403);
    await allow("Bookings", "edit");
    // What they saw before their right changed is not taken as the new content.
    expect((await save("gil", put("booking", { ...seen, agency: "South" }, 1))).status).toBe(409);
    const now = (await see("gil")).get(at)!.record as unknown as Booking;
    expect([now.email, now.hidden]).toEqual(["kim@agency.test", "money"]);
    expect((await save("gil", put("booking", { ...now, agency: "South" }, 1))).data).toEqual({ [at]: 2 });
    expect((await see("fern")).get(at)!.record).toEqual({ ...b, agency: "South" });
    // They may not write an offer, change one, or agree to it.
    const forged = { ...now, agency: "South", offers: [{ ...now.offers[0], terms: { ...now.offers[0].terms, billing: "First line" } }] };
    expect([(await save("gil", put("booking", forged, 2))).status, (await save("gil", put("booking", { ...now, agency: "South", dealN: 1 }, 2))).status, (await save("gil", put("booking", { ...now, agency: "South", offers: [...now.offers, { ...now.offers[0], n: 2 }] }, 2))).status]).toEqual([422, 403, 403]);
    const ended = ok(endBooking({ ...none, bookings: [{ ...now, agency: "South" }] }, [], b.id, "Ill", act("gil")));
    expect((await save("gil", put("booking", ended.artists.bookings[0], 2))).status).toBe(200);
    expect(((await see("fern")).get(at)!.record as unknown as Booking).offers[0].terms.fee).toBe(6000);
    await forget();
  });

  it("agrees an offer and opens its case together, once, and never the same hour twice", async () => {
    const one = offered("Kilo", slot("22:00", "23:30")), two = offered("Dasha", slot("23:00", "23:45", " main "));
    await save("fern", put("booking", one.bookings[0])); await save("fern", put("booking", two.bookings[0]));
    const deal = (s: Artists) => { const x = ok(agree(s, [], s.bookings[0].id, 1, act("fern"))); return [put("booking", x.artists.bookings[0], 1), put("case", x.cases[0])]; };
    const first = deal(one), twice = await Promise.all([save("fern", ...first), save("fern", ...deal(one))]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
    const cases = () => see("fern").then((m) => [...m.values()].filter((x) => x.kind === "case" && (x.record as unknown as Case).party === "Kilo").length);
    expect(await cases()).toBe(1);
    const late = await save("fern", ...deal(two));
    expect([late.status, late.data.message]).toEqual([422, "Kilo already has this time on  main ."]);
    expect([...(await see("fern")).values()].some((x) => (x.record as unknown as Case).party === "Dasha")).toBe(false);
    expect((await save("fern", first[0])).status).toBe(409);
    // Two agreed sets change places in one request. One of them alone still meets the other.
    const three = offered("Elsa", slot("19:00", "20:00"));
    await save("fern", put("booking", three.bookings[0]));
    expect((await save("fern", ...deal(three))).status).toBe(200);
    const mine = await see("fern"), of = (s: Artists) => mine.get(`booking:${s.bookings[0].id}`)!.record as unknown as Booking;
    const swapped = ok(swapSets({ ...none, bookings: [of(one), of(three)] }, of(one).id, of(three).id, act("fern"))).bookings;
    const alone = await save("fern", put("booking", swapped[0], 2));
    expect([alone.status, alone.data.message]).toEqual([422, "Elsa already has this time on Main."]);
    expect((await save("fern", ...swapped.map((b) => put("booking", b, 2)))).status).toBe(200);
    const after = await see("fern");
    expect([one, three].map((s) => (after.get(`booking:${s.bookings[0].id}`)!.record as unknown as Booking).slot.start.slice(11))).toEqual(["19:00", "22:00"]);
    expect((await save("fern", put("booking", { ...offered("Lone").bookings[0], caseId: "cabcdef" }))).status).toBe(424);
    // Whoever reads bookings sees that the contract is not signed, and nothing inside the case.
    await must("grants", SERVICE, "POST", { scope_id: "hall", person_id: id.gil, preset_id: null, function_name: "Advancing", right: "read", allowed: false });
    const seen = [...(await see("gil")).values()].find((x) => (x.record as unknown as Case).party === "Kilo")!.record as unknown as Case;
    expect([seen.hidden, seen.history, seen.items.some((i) => i.revisions.some((r) => r.text))]).toEqual(["outline private", [], false]);
    await forget();
  });

  it("changes suppliers, approvals, screens and cues, each with its own right", async () => {
    const b = offered("Tide", slot("10:00", "11:00", "Garden")).bookings[0], use = { channels: ["Website"], territory: "World", from: null, until: null };
    const kinds: [string, Record<string, unknown>, object, string][] = [
      ["vendor", { ...emptyVendor(), id: "vtestab", name: "Harbour Lights" }, { city: "Porto" }, "Purchases"],
      ["approval", { id: "ptestab", bookingId: b.id, title: "Photo", type: "Photo", revoked: "", versions: [{ n: 1, ...act("fern"), link: "https://example.com/p", use, answer: null, note: "" }] }, { title: "Portrait" }, "Artist approvals"],
      ["output", { id: "otestab", scope: "hall", stage: "Garden", resolution: "1920x1080", ratio: "", map: "", version: 1 }, { version: 2 }, "Visual production / LIVUALS"],
      ["cue", { id: "qtestab", bookingId: b.id, title: "Intro", link: "https://example.com/v", fileVersion: 1, operatorId: id.fern, fallback: "", check: null }, { title: "Opening" }, "Visual production / LIVUALS"],
    ];
    expect((await save("fern", put("booking", b))).status).toBe(200);
    for (const [kind, record, change, fn] of kinds) {
      const at = `${kind}:${record.id}`, next = { ...record, ...change };
      expect((await save("fern", put(kind, record))).data, kind).toEqual({ [at]: 1 });
      await forget(); await allow(fn, "read");
      await must("grants", SERVICE, "POST", { scope_id: "hall", person_id: id.gil, preset_id: null, function_name: fn, right: "edit", allowed: false });
      expect((await save("gil", put(kind, next, 1))).status, kind).toBe(403);
      await forget(); await allow(fn, "read", "edit");
      expect((await save("gil", put(kind, next, 1))).data, kind).toEqual({ [at]: 2 });
      expect((await see("fern")).get(at)!.record, kind).toEqual(next);
    }
    await forget();
  });

  it("lets somebody receive goods without seeing prices, and pays no invoice twice", async () => {
    const s = order(), [v, r, o] = [s.vendors[0], s.purchases[0], s.orders[0]], at = `order:${o.id}`;
    expect((await save("fern", put("order", o))).status).toBe(424);
    expect((await save("fern", ...allOf(s))).data).toEqual({ [`vendor:${v.id}`]: 1, [`purchase:${r.id}`]: 1, [at]: 1 });
    await allow("Purchases", "read", "edit");
    const mine = await see("gil"), p = mine.get(`purchase:${r.id}`)!.record as unknown as Purchase, seen = mine.get(at)!.record as unknown as Order;
    expect([p.budget, p.approved?.budget, p.invites[0].quotes[0].lines[0].price, p.invites[0].quotes[0].terms, seen.versions[0].lines[0].price, seen.hidden]).toEqual([null, 0, 0, "", 0, "money"]);
    // Eight of ten arrive. The prices stay as they were, and eight may be paid.
    const got = ok(receive({ vendors: [v], purchases: [p], orders: [seen] }, o.id, { note: "DN-1", carrier: "", link: "", remark: "Bent", lines: [{ lineId: "l1", accepted: 8, damaged: 2, rejected: 0 }] }, act("gil")));
    expect((await save("gil", put("order", got.orders[0], 1))).status).toBe(200);
    const now = (await see("fern")).get(at)!.record as unknown as Order;
    const billed = ok(addInvoice({ vendors: [v], purchases: [r], orders: [now] }, o.id, { number: "INV-7", link: "", freight: 0, lines: [{ lineId: "l1", quantity: 10, price: 100 }] }, act("fern"))).orders[0];
    expect(commitment(billed)).toEqual({ ordered: 1000, payable: 800, held: 200 });
    expect((await save("fern", put("order", billed, 2))).status).toBe(200);
    const theirs = (await see("gil")).get(at)!.record as unknown as Order;
    expect([(await save("gil", put("order", { ...theirs, invoices: [] }, 3))).status, (await save("gil", put("purchase", { ...p, budget: 9 }, 1))).status, (await save("gil", put("purchase", { ...p, title: "Louder speakers" }, 1))).status]).toEqual([403, 403, 200]);
    expect((await see("fern")).get(`purchase:${r.id}`)!.record).toMatchObject({ title: "Louder speakers", budget: 2000, approved: { budget: 2000 } });
    // The same invoice on another order of this supplier.
    const other = order(), again = { ...other.orders[0], vendorId: v.id, invoices: [{ ...billed.invoices[0], number: " inv-7" }] };
    const twice = await save("fern", put("purchase", other.purchases[0]), put("order", again));
    expect([twice.status, twice.data.message]).toEqual([422, "Invoice  inv-7 from this supplier is already on another order. Nothing was added twice."]);
    expect((await see("fern")).has(`purchase:${other.purchases[0].id}`)).toBe(false);
    await forget();
  });

  it("lets a corrected invoice be entered on the right order, and only an approver decide on a supplier", async () => {
    const s = order(), other = order(), [v, o] = [s.vendors[0], s.orders[0]], at = `order:${o.id}`;
    const bill = { number: "INV-9", link: "", freight: 0, lines: [{ lineId: "l1", quantity: 1, price: 100 }] };
    const billed = ok(addInvoice(s, o.id, bill, act("fern"))).orders[0];
    const second = { ...other.orders[0], vendorId: v.id }, there = ok(addInvoice({ ...other, vendors: [v], orders: [second] }, second.id, bill, act("fern"))).orders[0];
    expect((await save("fern", put("vendor", v), put("purchase", s.purchases[0]), put("order", billed))).status).toBe(200);
    expect((await save("fern", put("purchase", other.purchases[0]), put("order", there))).status).toBe(422);
    const wrong = ok(cancelInvoice({ ...s, orders: [billed] }, o.id, "i1", "Other order", act("fern"))).orders[0];
    expect((await save("fern", put("order", wrong, 1))).status).toBe(200);
    expect((await save("fern", put("purchase", other.purchases[0]), put("order", there))).status).toBe(200);
    // Buying alone is not enough to decide on the supplier.
    await allow("Purchases", "read", "edit");
    const no = (who: string) => ok(decideVendor(s, v.id, false, "Late twice", act(who))).vendors[0];
    expect((await save("gil", put("vendor", no("gil"), 1))).status).toBe(403);
    expect((await save("fern", put("vendor", no("fern"), 1))).status).toBe(200);
    expect(JSON.stringify((await see("gil")).get(`vendor:${v.id}`)!.record)).toMatch(/Late twice/);
    await forget();
  });

  it("approves only by those who may, and only what they approved", async () => {
    const s = order(), full = s.purchases[0], draft = { ...full, state: "draft", approved: null, invites: [] };
    await allow("Purchases", "read", "edit", "finance");
    expect([(await save("gil", put("purchase", { ...full, invites: [] }))).status, (await save("gil", put("purchase", draft))).status]).toEqual([403, 200]);
    expect((await save("gil", put("purchase", { ...draft, state: "submitted" }, 1))).status).toBe(200);
    const yes = (who: string, more: object = {}) => ({ ...draft, state: "approved", approved: { spec: 1, budget: 2000, ...act(who) }, ...more });
    expect((await save("gil", put("purchase", yes("gil"), 2))).status).toBe(403);
    expect([(await save("fern", put("purchase", yes("gil"), 2))).status, (await save("fern", put("purchase", yes("fern", { budget: 9000 }), 2))).status, (await save("fern", put("purchase", yes("fern"), 2))).status]).toEqual([403, 422, 200]);
    // A higher budget needs a new approval.
    expect([(await save("gil", put("purchase", yes("fern", { budget: 9000 }), 3))).status, (await save("gil", put("purchase", yes("fern", { budget: 9000, state: "draft" }), 3))).status]).toEqual([422, 200]);
    await forget();
    const lines = await must(`record_changes?kind=eq.purchase&record_id=eq.${full.id}&order=id`, key.fern, "GET") as { person_id: string }[];
    expect(lines.map((x) => x.person_id)).toEqual([id.gil, id.gil, id.fern, id.gil]);
  });
});

describe("production, show day and crew", () => {
  // Hana runs the yard. Ivo is creative there and gets single rights. Hana and Ivo also work in the dock.
  const TODAY = new Date().toISOString().slice(0, 10), at = (n: number) => new Date(Date.now() + n * 1000).toISOString();
  let tick = 0;
  const act = (who: string): Act => ({ by: who === PARTY ? PARTY : id[who], at: at(tick++) });
  const ok = <T,>(x: T | string): T => { if (typeof x === "string") throw new Error(x); return x; };
  const put = (kind: string, record: object, version = 0) => ({ kind, version, record: { ...record, id: siteId(kind, record) } });
  const save = (who: string, ...entries: object[]) => rest("rpc/save_business", key[who], "POST", { entries });
  type Saved = { id: string; kind: string; version: number; record: Record<string, unknown> };
  const see = async (who: string) => new Map((await must("rpc/my_business", key[who], "POST") as Saved[]).map((x) => [x.id, x]));
  const kinds = async (who: string) => [...new Set([...(await see(who)).values()].map((x) => x.kind))].sort();
  const allow = (fn: string, ...rights: string[]) => must("grants", SERVICE, "POST", rights.map((right) => ({ scope_id: "yard", person_id: id.ivo, preset_id: null, function_name: fn, right, allowed: true })));
  const forget = () => must(`grants?person_id=eq.${id.ivo}`, SERVICE, "DELETE");
  const says = (r: { status: number; data: { message?: string } }) => [r.status, r.data.message];
  const block = (title: string) => ok(saveBlock(EMPTY_PRODUCTION, { id: "", scope: "yard", kind: "build", stage: "Main", title, start: "2027-03-12T08:00", end: "2027-03-12T16:00", zone: "Europe/Lisbon", ownerId: id.hana, equipment: "" })).blocks[0];
  const no = { bookings: [], approvals: [], outputs: [], cues: [] };

  beforeAll(async () => {
    await must("scopes", SERVICE, "POST", [{ id: "yard", name: "Yard" }, { id: "dock", name: "Dock" }]);
    for (const [name, preset_id] of [["hana", "full"], ["ivo", "creative"], ["jon", "local-hero"]]) { id[name] = await addPerson(name); await must("memberships", SERVICE, "POST", [{ person_id: id[name], scope_id: "yard", preset_id }, ...(name === "hana" ? [{ person_id: id[name], scope_id: "dock", preset_id }] : [])]); await account(`${name}@fon.test`); key[name] = await signIn(`${name}@fon.test`); }
    signInAs({ id: id.hana, name: "Hana", title: "", isAdmin: false, events: [], colleagues: [] });
  });

  it("releases each version once, keeps it, and adds everybody's confirmation", async () => {
    const b = block("Stage build"), s = { ...EMPTY_PRODUCTION, blocks: [b] };
    expect((await save("hana", put("block", b))).data).toEqual({ [`block:${b.id}`]: 1 });
    const one = ok(release(s, "yard", timetable(s, no, [], TODAY, "yard"), 0, "First", act("hana"))), r = one.releases[0];
    expect((await save("hana", put("release", r))).status).toBe(200);
    expect(says(await save("hana", put("release", { ...r, id: "rabcdef" })))).toEqual([422, "Version 1 was already released. Read it first."]);
    expect((await save("hana", put("release", { ...r, note: "Other" }, 1))).status).toBe(422);
    // Both read version 1 and confirm in the same moment. The database puts its own name and time on it.
    const both = await Promise.all(["hana", "ivo"].map((who) => save(who, put("release", { ...r, acks: [act(who)] }, 1))));
    expect(both.map((x) => x.status)).toEqual([200, 200]);
    expect((await save("ivo", put("release", { ...r, acks: [{ ...act("hana") }] }, 1))).status).toBe(200);
    expect(((await see("ivo")).get(`release:${r.id}`)!.record.acks as Act[]).map((a) => a.by).sort()).toEqual([id.hana, id.ivo].sort());
    // Local partners read what was released, and never the plan in progress.
    expect(await kinds("jon")).toEqual(["release"]);
    expect((await kinds("ivo")).filter((k) => k !== "vendor")).toEqual(["block", "release"]);
    expect((await save("ivo", put("block", { ...b, title: "Mine" }, 1))).status).toBe(403);
    // Deleted for everybody. A later change does not bring it back.
    const gone = { ...b, removed: act("hana") };
    expect((await save("hana", put("block", gone, 1))).data).toEqual({ [`block:${b.id}`]: 2 });
    expect((await save("hana", put("block", gone, 1))).data).toEqual({ [`block:${b.id}`]: 2 });
    expect([(await see("hana")).has(`block:${b.id}`), (await save("hana", put("block", { ...b, title: "Back" }, 1))).status]).toEqual([false, 410]);
  });

  it("gives control to one person at a time", async () => {
    await allow("Show day", "edit");
    const h = (from: string | null, to: string, who: string) => ({ id: nextId("h", []), scope: "yard", from: from && id[from], to: id[to], at: act(who).at, note: "All good", open: [], taken: null as string | null });
    const first = { ...h(null, "hana", "hana"), taken: act("hana").at };
    expect(says(await save("hana", put("offline", { id: "nabcdef", scope: "yard", text: "Late", n: 0, settled: null, ...act("hana") })))).toEqual([422, "Only the person in control logs changes without a network."]);
    const race = await Promise.all([save("hana", put("handover", first)), save("ivo", put("handover", { ...h(null, "ivo", "ivo"), taken: act("ivo").at }))]);
    expect(race.map((x) => x.status).sort()).toEqual([200, 422]);
    const holder = race[0].status === 200 ? "hana" : "ivo", other = holder === "hana" ? "ivo" : "hana";
    expect(says(await save(other, put("handover", h(holder, other, other))))).toEqual([422, "Somebody else has control now."]);
    const next = h(holder, other, holder);
    expect((await save(holder, put("handover", next))).status).toBe(200);
    expect(says(await save(holder, put("handover", h(holder, other, holder))))).toEqual([422, "A handover is already waiting."]);
    expect(says(await save(holder, put("handover", { ...next, taken: act(holder).at }, 1)))).toEqual([422, "This handover is for somebody else."]);
    expect((await save(other, put("handover", { ...next, removed: act(other) }, 1))).status).toBe(422);
    expect((await save(other, put("handover", { ...next, taken: act(other).at }, 1))).status).toBe(200);
    expect((await save(other, put("offline", { id: nextId("n", []), scope: "yard", text: "Late", n: 0, settled: null, ...act(other) }))).status).toBe(200);
    expect((await save(holder, put("offline", { id: nextId("n", []), scope: "yard", text: "Old", n: 0, settled: null, ...act(holder) }))).status).toBe(200);
    await forget();
  });

  it("opens only when everything is proven, and keeps sending and reviewing apart", async () => {
    let s = ok(saveRequirement(EMPTY_PRODUCTION, { ...emptyRequirement("yard"), title: "Permit", needed: "2027-03-14" }));
    const q = s.requirements[0], yes = { id: "gabcdef", scope: "yard", gate: "doors", go: true, note: "", ...act("hana") };
    expect(says(await save("hana", put("decision", yes)))).toEqual([422, "Add what has to be proven first."]);
    await save("hana", put("requirement", q));
    expect(says(await save("hana", put("decision", yes)))).toEqual([422, "Still open: Permit."]);
    await allow("Readiness & documents", "edit");
    s = ok(sendEvidence(s, q.id, 0, { link: "https://files.test/permit", until: "2027-04-01" }, act("ivo")));
    expect((await save("ivo", put("requirement", s.requirements[0], 1))).status).toBe(200);
    s = ok(reviewEvidence(s, q.id, 1, true, "", TODAY, act("ivo")));
    expect((await save("ivo", put("requirement", s.requirements[0], 2))).status).toBe(403);
    expect((await save("ivo", put("requirement", { ...s.requirements[0], evidence: [{ ...s.requirements[0].evidence[0], review: null }], waived: { reason: "No", ...act("ivo") } }, 2))).status).toBe(403);
    expect((await save("hana", put("requirement", s.requirements[0], 2))).status).toBe(200);
    expect((await save("ivo", put("decision", yes))).status).toBe(403);
    expect((await save("hana", put("decision", yes))).status).toBe(200);
    // A document that ends before the event does not count.
    const early = { ...s.requirements[0], evidence: [{ ...s.requirements[0].evidence[0], until: "2027-03-01" }], id: "qabcdef", title: "Insurance" };
    await save("hana", put("requirement", early));
    expect(says(await save("hana", put("decision", { ...yes, id: "gabcdeg" })))).toEqual([422, "Still open: Insurance."]);
    // The day of a decision can go away and come back.
    const d = { id: "d-doors-yard", scope: "yard", gate: "doors", by: "2027-03-10", ownerId: id.hana };
    expect([(await save("hana", put("deadline", d))).status, (await save("hana", put("deadline", { ...d, removed: act("hana") }, 1))).status, (await save("hana", put("deadline", d))).data, (await save("hana", put("deadline", { ...d, id: "d-show-yard" }))).status]).toEqual([200, 200, { "deadline:d-doors-yard": 3 }, 422]);
    await forget();
  });

  it("never gives more passes than agreed, and sends each one once", async () => {
    let s = ok(saveZone(EMPTY_PRODUCTION, { ...emptyZone("yard"), name: "Backstage", date: "2027-03-13", gate: "B" }));
    s = ok(saveCategory(s, { id: "", scope: "yard", name: "Crew", zoneIds: [s.zones[0].id] }));
    s = ok(saveOrganisation(s, { id: "", scope: "yard", name: "Lights", contact: "", categoryId: s.categories[0].id, quota: 1 }));
    s = ok(nominate(s, s.organisations[0].id, "Kim Vale\nLee Moss", "Rigger"));
    expect((await save("hana", put("organisation", s.organisations[0]))).status).toBe(424);
    expect((await save("hana", put("zone", s.zones[0]), put("category", s.categories[0]), put("organisation", s.organisations[0]), ...s.nominations.map((n) => put("nomination", n)))).status).toBe(200);
    const [a, b] = s.nominations, pass = (n: { id: string }) => ok(decidePass(s, n.id, 1, "approved", "")).nominations.find((x) => x.id === n.id)!;
    expect(says(await save("hana", put("nomination", pass(a), 1), put("nomination", pass(b), 1)))).toEqual([422, "Lights already uses every pass it has (1)."]);
    await allow("Accreditation planning", "edit");
    expect((await save("ivo", put("nomination", pass(a), 1))).status).toBe(403);
    expect((await save("hana", put("nomination", pass(a), 1))).status).toBe(200);
    expect(says(await save("hana", put("organisation", { ...s.organisations[0], quota: 0 }, 1)))).toEqual([422, "1 passes are already approved."]);
    s = ok(decidePass(s, a.id, 1, "approved", ""));
    const file = ok(exportBatch(s, "yard", act("hana"))).batches[0], again = ok(exportBatch(s, "yard", act("hana"))).batches[0];
    expect((await save("ivo", put("batch", file))).status).toBe(403);
    expect((await save("hana", put("batch", file))).status).toBe(200);
    expect(says(await save("hana", put("batch", again)))).toEqual([422, "The pass of Kim Vale is already in another file."]);
    // Somebody else comes: the old pass ends in the same step.
    const swapped = ok(replacePass(s, a.id, 1, { name: "Noa Reed", role: "Rigger" }, "Broken arm")), [old, , next] = swapped.nominations;
    expect(says(await save("hana", put("nomination", next)))).toEqual([422, "The earlier pass has to end in the same step."]);
    expect((await save("hana", put("nomination", old, 2), put("nomination", next))).status).toBe(200);
    await forget();
    const seen = (await see("ivo")).get(`nomination:${old.id}`)!.record;
    expect([seen.state, seen.note, seen.hidden]).toEqual(["revoked", "", "note"]);
  });

  it("holds a plot for one trader, and shows no money without the right", async () => {
    const vendor = { ...emptyVendor(), id: nextId("v", []), name: `Food ${randomUUID()}` };
    let s = ok(savePlot(EMPTY_PRODUCTION, { ...emptyPlot("yard"), label: "P1" }));
    s = ok(saveDeal(s, { ...emptyDeal("yard", vendor.id), sells: "Food", rent: 700, basis: "Net sales", agreed: true }));
    expect((await save("hana", put("vendor", vendor), put("plot", s.plots[0]), put("deal", s.deals[0]))).status).toBe(200);
    const hold = { plotId: s.plots[0].id, from: "2027-03-13", to: "2027-03-14" }, d = s.deals[0], two = { ...d, id: "dabcdef" };
    expect((await save("hana", put("deal", { ...d, hold }, 1))).status).toBe(200);
    expect(says(await save("hana", put("deal", { ...two, hold })))).toEqual([422, `${vendor.name} has this plot in these days.`]);
    expect((await save("hana", put("deal", { ...two, hold: { ...hold, from: "2027-03-15", to: "2027-03-15" } }))).status).toBe(200);
    expect((await save("hana", put("deal", { ...d, hold, signed: { ...act("hana"), note: "" } }, 2))).status).toBe(422);
    const seen = (await see("ivo")).get(`deal:${d.id}`)!.record;
    expect([seen.rent, seen.basis, seen.hidden, JSON.stringify(seen).includes("700")]).toEqual([0, "", "money", false]);
    await allow("Vendors & venue", "edit");
    expect([(await save("ivo", put("deal", { ...seen, phone: "1" }, 2))).status, (await save("ivo", put("deal", { ...seen, phone: "1", rent: 5 }, 3))).status]).toEqual([200, 403]);
    expect((await see("hana")).get(`deal:${d.id}`)!.record).toMatchObject({ rent: 700, phone: "1" });
    await forget();
  });

  it("fills a place once, keeps fees with finance, and opens the case with the accepted offer", async () => {
    const empty: Hiring = { vacancies: [], candidates: [], applications: [], slots: [], shifts: [], hours: [] };
    let h = ok(saveVacancy(empty, { ...newVacancy(empty, "yard", id.hana), title: "Rigger", description: "Rig", start: "2027-03-12", end: "2027-03-14", closes: "2027-03-01", fee: 210, state: "open" }));
    const v = h.vacancies[0], one = (name: string) => { h = ok(apply(h, { vacancyId: v.id, name, email: `${name}@crew.test`, phone: "", availability: "All days", experience: "", portfolio: "", answers: [] }, TODAY, act("hana"))); return h.applications.at(-1)!.id; };
    const a = one("omar"), b = one("pia"), of = (x: Hiring, k: string) => x.applications.find((y) => y.id === k)!;
    expect((await save("hana", put("application", of(h, a)))).status).toBe(424);
    expect((await save("hana", put("vacancy", v), ...h.candidates.map((c) => put("candidate", c)), ...h.applications.map((x) => put("application", x)))).status).toBe(200);
    // Two people select somebody for the last place.
    const race = await Promise.all([a, b].map((k) => save("hana", put("application", of(ok(moveTo(h, k, "selected", act("hana"))), k), 1))));
    expect(race.map((x) => x.status).sort()).toEqual([200, 422]);
    const won = race[0].status === 200 ? a : b;
    h = ok(moveTo(h, won, "selected", act("hana"))); h = ok(makeOffer(h, won, { start: "2027-03-12", end: "2027-03-14", fee: 220, per: "day", terms: "30 days" }, act("hana")));
    expect((await save("hana", put("application", (await see("hana")).get(`application:${won}`)!.record, 2))).status).toBe(200);
    expect((await save("hana", put("application", of(h, won), 2))).status).toBe(200);
    expect(await kinds("ivo")).not.toContain("application");
    await allow("Crew & freelancers", "read", "edit");
    const mine = await see("ivo"), seen = mine.get(`application:${won}`)!.record;
    expect([JSON.stringify([...mine.values()].filter((x) => ["vacancy", "application"].includes(x.kind))).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "person").match(/210|220|30 days/), seen.hidden, mine.get(`vacancy:${v.id}`)!.record.fee]).toEqual([null, "money", null]);
    expect((await save("ivo", put("application", { ...seen, offers: [{ ...(seen.offers as object[])[0], fee: 900 }] }, 3))).status).toBe(422);
    const done = ok(answerOffer(h, [], won, 1, "accepted", "", act(PARTY))), hired = of(done.hiring, won);
    expect((await save("hana", put("application", hired, 3))).status).toBe(424);
    expect((await save("hana", put("case", done.cases[0]), put("application", hired, 3))).status).toBe(200);
    // The same person in two events cannot work the same hour.
    const shift = (scope: string, caseId: string | null, from: string, to: string) => ({ id: nextId("t", []), scope, role: "Rigger", teamId: "", worksite: "", start: `2027-03-13T${from}`, end: `2027-03-13T${to}`, zone: "Europe/Lisbon", caseId });
    const other = ok(openCase([], { typeId: "crew", scope: "dock", party: done.cases[0].party, contact: "", ownerId: id.hana }, act("hana")));
    const t = shift("yard", done.cases[0].id, "08:00", "16:00");
    expect((await save("hana", put("shift", t))).status).toBe(200);
    expect(says(await save("hana", put("shift", shift("yard", done.cases[0].id, "15:00", "20:00"))))).toEqual([422, `${done.cases[0].party} already works then.`]);
    expect((await save("hana", put("case", other), put("shift", shift("dock", other.id, "16:00", "20:00")))).status).toBe(200);
    const hours = { shiftId: t.id, caseId: t.caseId, version: 1, start: t.start, end: t.end, pause: 30, expenses: 0, receipt: "", note: "", state: "submitted", reason: "", ...act("ivo") };
    expect((await save("ivo", put("hours", hours))).status).toBe(200);
    expect((await save("ivo", put("hours", { ...hours, state: "approved" }, 1))).status).toBe(403);
    expect((await save("hana", put("hours", { ...hours, state: "approved" }, 1))).status).toBe(200);
    expect(says(await save("hana", put("shift", { ...t, removed: act("hana") }, 1)))).toEqual([422, "Hours were already entered for this shift."]);
    await forget();
  });

  it("shows a card with only what somebody shares, and keeps the chart without circles", async () => {
    type Card = { id: string; version: number; record: Person };
    const cards = async (who: string) => new Map((await must("rpc/my_profiles", key[who], "POST") as Card[]).map((x) => [x.id, x]));
    const keep = (who: string, record: object, seen_version: number) => rest("rpc/save_profile", key[who], "POST", { record, seen_version });
    const own = (await cards("ivo")).get(id.ivo)!;
    expect(own).toMatchObject({ version: 0, record: { name: "ivo", places: [], shareEmail: false } });
    const mine = { ...own.record, name: "Ivo K.", zone: "Europe/Belgrade", email: "ivo@crew.test", whatsapp: "+351912345678", shareEmail: true };
    const saved = await keep("ivo", mine, 0);
    expect(saved.status).toBe(200);
    expect((await keep("ivo", { ...mine, title: "Boss" }, saved.data)).status).toBe(403);
    expect((await keep("ivo", mine, 0)).status).toBe(409);
    const seen = (await cards("hana")).get(id.ivo)!;
    expect(seen.record).toMatchObject({ name: "Ivo K.", email: "ivo@crew.test", whatsapp: "", shareWhatsapp: false });
    // Local partners get names for chat and nothing else.
    expect((await cards("jon")).get(id.ivo)!.record).toMatchObject({ name: "Ivo K.", email: "", zone: "", places: [] });
    const at = (managerId: string | null, assistant = false) => ({ places: [{ scope: "yard", managerId, assistant }] });
    const hana = (await cards("hana")).get(id.hana)!;
    expect((await keep("ivo", { ...mine, ...at(null) }, saved.data)).status).toBe(403);
    expect((await keep("hana", { ...seen.record, ...at(id.hana) }, seen.version)).status).toBe(424);
    expect((await keep("hana", { ...hana.record, ...at(null) }, hana.version)).status).toBe(200);
    const moved = await keep("hana", { ...seen.record, ...at(id.hana) }, seen.version);
    expect(moved.status).toBe(200);
    expect(says(await keep("hana", { ...hana.record, ...at(id.ivo) }, hana.version + 1))).toEqual([422, "This would go in a circle."]);
    expect(says(await keep("hana", hana.record, hana.version + 1))).toEqual([422, "This person leads other people here. Move them first."]);
    // The number that was never shown is still there, and nobody else decides about it.
    expect((await cards("ivo")).get(id.ivo)!.record).toMatchObject({ whatsapp: "+351912345678", ...at(id.hana) });
    expect((await keep("hana", { ...seen.record, ...at(id.hana), email: "x@y.test" }, moved.data)).status).toBe(403);
    // Taken back means gone for everybody at once, and not kept in the history.
    expect((await keep("ivo", { ...mine, ...at(id.hana), shareEmail: false }, moved.data)).status).toBe(200);
    expect((await cards("hana")).get(id.ivo)!.record.email).toBe("");
    expect(JSON.stringify(await must("record_changes?kind=eq.profile", SERVICE, "GET"))).not.toMatch(/ivo@crew|912345678/);
    const open = { ...own.record, id: randomUUID(), name: "Rigger", vacant: true, ...at(id.hana) };
    expect([(await keep("ivo", open, 0)).status, (await keep("hana", open, 0)).data]).toEqual([403, 1]);
    // Somebody in the chart gets no rights from it.
    expect((await access("ivo")).has("yard|People & organisation|edit")).toBe(false);
    expect([(await rest("profiles", key.boss)).status, (await rest("rpc/my_profiles", token({ role: "anon" }), "POST")).status >= 400]).toEqual([403, true]);
  });
});

describe("partners, sponsors and marketing", () => {
  // Kim runs the quay. Lou is creative there and gets single rights. Mia is a Local Hero. Kim also works in the mole.
  const TODAY = new Date().toISOString().slice(0, 10), LATER = "2099-01-01", at = (n: number) => new Date(Date.now() + n * 1000).toISOString();
  let tick = 0;
  const act = (who: string): Act => ({ by: who === PARTY ? PARTY : id[who], at: at(tick++) });
  const ok = <T,>(x: T | string): T => { if (typeof x === "string") throw new Error(x); return x; };
  const put = (kind: GrowthKind | "case", record: object, version = 0) => ({ kind, version, record: kind === "case" ? record : wireOf(kind, record) });
  const save = (who: string, ...entries: object[]) => rest("rpc/save_business", key[who], "POST", { entries });
  type Saved = { id: string; kind: string; version: number; record: Record<string, unknown> };
  const see = async (who: string) => new Map((await must("rpc/my_business", key[who], "POST") as Saved[]).map((x) => [x.id, x]));
  const kinds = async (who: string) => [...new Set([...(await see(who)).values()].map((x) => x.kind))].sort();
  const allow = (fn: string, ...rights: string[]) => must("grants", SERVICE, "POST", rights.map((right) => ({ scope_id: "quay", person_id: id.lou, preset_id: null, function_name: fn, right, allowed: true })));
  const forget = () => must(`grants?person_id=eq.${id.lou}`, SERVICE, "DELETE");
  const says = (r: { status: number; data: { message?: string } }) => [r.status, r.data.message];
  const good = async (r: Promise<{ status: number; data: unknown }>) => { const x = await r; expect(x.status, JSON.stringify(x.data)).toBe(200); return x.data as Record<string, number>; };
  let c: Commercial = EMPTY_COMMERCIAL, cases: Case[] = [];
  const company = (name: string, owner: string, more: object = {}) => ok(saveAccount({ ...EMPTY_COMMERCIAL }, { ...emptyAccount(id[owner]), name, ...more })).accounts[0];
  const deal = (accountId: string, quantity: number) => {
    c = ok(addOpportunity(c, { accountId, scope: "quay", title: `Deal ${tick}` }, act("kim")));
    const o = c.opportunities.at(-1)!;
    c = ok(addProposal(c, o.id, 0, { link: "https://files.test/deck", lines: [{ placementId: c.placements[0].id, quantity }], cash: 100, contra: 0, inKind: 0, validUntil: null }, act("kim")));
    return o.id;
  };
  const now = (oid: string) => c.opportunities.find((o) => o.id === oid)!;

  beforeAll(async () => {
    await must("scopes", SERVICE, "POST", [{ id: "quay", name: "Quay" }, { id: "mole", name: "Mole" }]);
    for (const [name, preset_id] of [["kim", "full"], ["lou", "creative"], ["mia", "local-hero"]]) { id[name] = await addPerson(name); await must("memberships", SERVICE, "POST", [{ person_id: id[name], scope_id: "quay", preset_id }, ...(name === "kim" ? [{ person_id: id[name], scope_id: "mole", preset_id }] : [])]); await account(`${name}@fon.test`); key[name] = await signIn(`${name}@fon.test`); }
    signInAs({ id: id.kim, name: "Kim", title: "", isAdmin: false, events: [], colleagues: [] });
  });

  it("keeps one record and one owner for each company", async () => {
    const a = company("Sunny Drinks", "kim", { domain: "sunny.test" });
    await good(save("kim", put("company", a)));
    await allow("Sponsor pipeline", "read", "edit");
    for (const twin of [company("Sunny-Drinks, Lda.", "lou"), company("Other", "lou", { domain: "https://www.sunny.test/about" }), company("Third", "lou", { aliases: "Nice, SUNNY DRINKS" })])
      expect(says(await save("lou", put("company", twin)))).toEqual([422, "Sunny Drinks is already here. kim owns the relationship."]);
    // Two sellers in the same moment.
    const race = await Promise.all([save("kim", put("company", company("Tide Cola", "kim"))), save("lou", put("company", company("TIDE COLA", "lou")))]);
    expect(race.map((x) => x.status).sort()).toEqual([200, 422]);
    c = { ...c, accounts: [a, { ...[...(await see("kim")).values()].find((x) => x.record.name !== a.name && x.kind === "company")!.record } as unknown as typeof a] };
    expect((await save("mia", put("company", company("Mine", "mia")))).status).toBe(403);
    expect(await kinds("mia")).toEqual([]);
    await forget();
  });

  it("never sells one place twice, and wins a deal together with its case", async () => {
    c = ok(savePlace(c, { id: "", scope: "quay", name: "Bar", site: "", total: 2 }, TODAY));
    await good(save("kim", put("place", c.placements[0])));
    const [one, two] = [deal(c.accounts[0].id, 2), deal(c.accounts[1].id, 1)];
    c = { ...c, opportunities: c.opportunities.map((o) => ({ ...o, category: "Drinks" })) };
    await good(save("kim", put("opportunity", now(one)), put("opportunity", now(two))));
    const held = (oid: string) => ok(holdPlaces({ ...c, opportunities: [now(oid)] }, oid, LATER, TODAY, act("kim"))).opportunities[0];
    const race = await Promise.all([save("kim", put("opportunity", held(one), 1)), save("kim", put("opportunity", held(two), 1))]);
    expect(race.map((x) => x.status).sort()).toEqual([200, 422]);
    expect(says(race.find((x) => x.status === 422)!)[1]).toMatch(/^Bar: only [01] left\.$/);
    const winner = race[0].status === 200 ? one : two, other = winner === one ? two : one;
    c = { ...c, opportunities: c.opportunities.map((o) => (o.id === winner ? held(winner) : o)) };
    c = ok(reviewProposal(c, winner, 1, true, SEEN, "", act("kim")));
    c = ok(sendProposal(c, winner, 1, "brand@test.example", TODAY, act("kim")));
    const won = ok(win(c, [], winner, 1, { due: LATER, payments: [{ label: "All", amount: 100, when: "signed", due: null }] }, TODAY, act("kim")));
    // Without its case nothing is saved, and with it everything is.
    expect(says(await save("kim", put("opportunity", won.commercial.opportunities.find((o) => o.id === winner)!, 2)))).toEqual([424, "Its case is not saved yet."]);
    c = won.commercial; cases = won.cases;
    await good(save("kim", put("opportunity", now(winner), 2), put("case", cases[0])));
    expect((await save("kim", put("place", { ...c.placements[0], total: 0 }, 1))).status).toBe(422);
    expect((await save("kim", put("opportunity", { ...now(winner), deal: { ...now(winner).deal!, payments: [] } }, 3))).status).toBe(422);
    // A promise that no rival gets a place.
    expect(says(await save("kim", put("opportunity", { ...held(other), exclusive: true }, 1)))[1]).toMatch(/promised exclusivity/);
  });

  it("shows whoever delivers what was promised, and neither the money nor the talks", async () => {
    const o = c.opportunities.find((x) => x.deal)!, name = `opportunity:${o.id}`;
    expect((await see("lou")).has(name)).toBe(false);
    await allow("Sponsorship fulfilment", "read", "edit");
    const seen = (await see("lou")).get(name)!, r = seen.record as unknown as Opportunity & { hidden: string };
    expect([r.hidden, r.value, r.notes, r.hold, r.proposals[0].cash, r.proposals[0].link, r.deal!.payments, r.deal!.benefits.length]).toEqual(["sales money", 0, [], null, 0, "", [], 1]);
    expect((await see("lou")).get(`company:${o.accountId}`)!.record).toMatchObject({ contact: "", email: "", hidden: "contact" });
    // An opportunity that is not won stays with sales.
    expect([...(await see("lou")).values()].filter((x) => x.kind === "opportunity").length).toBe(1);
    const mine = ok(addProof({ ...c, opportunities: [r] }, o.id, "b1", "https://files.test/photo", act("lou"))).opportunities[0];
    expect((await save("lou", put("opportunity", ok(checkProof({ ...c, opportunities: [mine] }, o.id, "b1", 1, act("lou"))).opportunities[0], seen.version))).status).toBe(403);
    await good(save("lou", put("opportunity", mine, seen.version)));
    // Nothing that was hidden got lost, and the note counts on from the others.
    const now2 = (await see("kim")).get(name)!.record as unknown as Opportunity;
    expect([now2.value, now2.deal!.payments.length, now2.proposals[0].cash, now2.notes.map((n) => n.id)]).toEqual([100, 1, 100, [...o.notes.map((n) => n.id), `n${o.notes.length + 1}`]]);
    expect((await save("lou", put("opportunity", { ...mine, hidden: undefined }, seen.version + 1))).status).toBe(409);
    await forget();
  });

  it("joins two companies with everything that moves, and brings one back", async () => {
    const [keep, other] = c.accounts, versions = async () => { const all = await see("kim"); return (k: string) => all.get(k)?.version ?? 0; };
    let v = await versions();
    const next = ok(joinAccounts({ ...c, joins: [] }, keep.id, other.id, "Same office", act("kim"))), j = next.joins![0], moved = next.opportunities.find((o) => j.moved.includes(o.id))!;
    const fresh = (await see("kim")).get(`opportunity:${moved.id}`)!.record as unknown as Opportunity;
    const gone = put("company", { ...other, removed: act("kim") }, v(`company:${other.id}`)), kept = put("company", next.accounts[0], v(`company:${keep.id}`));
    expect((await save("kim", gone)).status).toBe(422);
    await good(save("kim", put("join", j), kept, gone, put("opportunity", { ...fresh, accountId: keep.id }, v(`opportunity:${moved.id}`))));
    expect((await see("kim")).has(`company:${other.id}`)).toBe(false);
    v = await versions();
    expect(says(await save("kim", put("company", company("Tide Cola", "kim"))))[1]).toMatch(/is already here/);
    await good(save("kim", put("join", { ...j, undone: { why: "Wrong", ...act("kim") } }, 1), put("company", keep, v(`company:${keep.id}`)), put("company", other), put("opportunity", fresh, v(`opportunity:${moved.id}`))));
    expect((await see("kim")).get(`company:${other.id}`)!.record).toMatchObject({ name: other.name });
  });

  it("shows a Local Hero their own side only, and opens a case with an accepted form", async () => {
    let s = ok(submitIntake({ ...EMPTY_COMMERCIAL }, { scope: "quay", organisation: "Casa Azul", email: "casa@test.example", duties: ["Fencing"], text: "" }, act(PARTY)));
    await good(save("kim", put("intake", s.intakes[0])));
    const hero = ok(acceptIntake(s, [], s.intakes[0].id, "local-hero", id.kim, act("kim"))); s = hero.commercial;
    await good(save("kim", put("intake", s.intakes[0], 1), put("case", hero.cases[0])));
    const friend = ok(openCase([], { typeId: "partner", scope: "quay", party: "Radio Mar", contact: "", ownerId: id.kim }, act("kim")));
    await good(save("kim", put("case", friend)));
    const all = [...hero.cases, friend];
    for (const x of all) { s = ok(saveScope(s, x.id, 0, { name: x.party, from: TODAY, share: 5, duties: ["Fencing"], extra: "", decides: "" }, act("kim"))); await good(save("kim", put("agreement", s.agreements.at(-1)!))); }
    expect(says(await save("kim", put("agreement", { ...s.agreements[0], id: "gabcdef" })))[0]).toBe(422);
    s = ok(saveParty(s, all, "quay", { id: "p1", name: "", caseId: all[0].id })); s = ok(saveParty(s, all, "quay", { id: "", name: "", caseId: friend.id }));
    s = ok(addRows(s, "quay", [{ group: "Site", work: "Fencing" }])); s = ok(setRole(s, "quay", "w1", "p1", "R")); s = ok(setRole(s, "quay", "w1", "p2", "C"));
    s = ok(freezeAnnex(s, "quay", "p1", 0, annexRows(sheetOf(s, "quay"), "p1"), act("kim"))); s = ok(freezeAnnex(s, "quay", "p2", 0, annexRows(sheetOf(s, "quay"), "p2"), act("kim")));
    expect(sheetOf(s, "quay").id).toBe(emptySheet("quay").id);
    await good(save("kim", put("sheet", sheetOf(s, "quay"))));
    const hers = await see("mia"), sheet = hers.get("sheet:s-quay")!.record as unknown as ReturnType<typeof sheetOf>;
    expect([[...hers.values()].filter((x) => x.kind === "agreement").length, sheet.parties, sheet.rows, sheet.annexes.map((a) => a.name)]).toEqual([1, [], [], ["Casa Azul"]]);
    expect((await save("mia", put("sheet", { ...sheet, annexes: [] }, 1))).status).toBe(403);
    expect((await save("mia", put("sheet", { ...sheet, rows: [{ id: "w9", group: "", work: "Mine", details: "", roles: {}, decides: "", note: "", remark: "", ownerId: "", link: "" }] }, 1))).status).toBe(403);
    // Reading and sending it back changes nothing for the others.
    await save("mia", put("sheet", sheet, 1));
    expect((await see("kim")).get("sheet:s-quay")!.record).toMatchObject({ parties: sheetOf(s, "quay").parties, annexes: sheetOf(s, "quay").annexes });
    expect(await kinds("mia")).toEqual(expect.not.arrayContaining(["intake", "contact", "opportunity", "company", "campaign"]));
  });

  it("asks every permission again when a send list is saved", async () => {
    let people: Consent = { ...SAMPLE_CONSENT, contacts: [] };
    for (const email of ["one@test.example", "two@test.example"]) people = ok(signUp(people, { email, phone: "", channels: ["email"], scope: "quay", source: "Counter" }, act("kim")));
    const [p1, p2] = people.contacts, wording = people.wordings.find((w) => w.channel === "email")!;
    expect(says(await save("kim", put("contact", p1)))).toEqual([424, "The sentence this person agreed to is not saved yet."]);
    await good(save("kim", put("contact", p1), put("contact", p2), put("wording", wording)));
    expect((await save("kim", put("contact", { ...p1, id: "kabcdef" }))).status).toBe(422);
    let m: Marketing = ok(saveCampaign(EMPTY_MARKETING, { ...emptyCampaign("quay", id.kim), name: "Spring", objective: "Sell", ceiling: 500 }));
    let a: Audience = ok(saveSegment(EMPTY_AUDIENCE, { id: "", scope: "quay", name: "All", interest: "quay", bought: "", event: "", market: "", quietDays: null }));
    a = saveProfile(a, { id: p1.id, name: "One", market: "" });
    a = ok(saveMessage(a, { ...emptyMessage("quay", id.kim), campaignId: m.campaigns[0].id, name: "Hello", segmentId: a.segments[0].id, subject: "Hi", text: "Come" }));
    const letter = a.messages[0], fine: Message = { ...letter, tested: act("kim"), review: "approved", reviewed: act("kim") };
    await good(save("kim", put("campaign", m.campaigns[0]), put("segment", a.segments[0]), put("profile", a.profiles[0]), put("message", letter)));
    const run = (...list: typeof people.contacts): Run => ({ id: nextId("v", []), messageId: letter.id, n: 1, scope: "quay", purpose: "promo", channel: "email", given: list.map((x) => ({ personId: x.id, contactId: x.id })), held: [], ...act("kim") });
    expect(says(await save("kim", put("run", run(p1))))).toEqual([422, "This version of the message is not approved."]);
    await allow("Campaign drafts", "read", "edit");
    expect((await save("lou", put("message", fine, 1))).status).toBe(403);
    await good(save("kim", put("message", fine, 1)));
    // One of them says no while the list is made.
    const left = ok(withdraw(people, p2.id, "email", "Reply STOP", act("kim"))).contacts[1];
    await good(save("kim", put("contact", left, 1)));
    expect(says(await save("kim", put("run", run(p1, p2))))).toEqual([422, "One person on this list may not receive it any more. Make the list again."]);
    expect((await save("lou", put("run", run(p1)))).status).toBe(403);
    await good(save("kim", put("run", run(p1))));
    expect(says(await save("kim", put("run", run(p1))))).toEqual([422, "Somebody is already on a list of this message."]);
    expect(says(await save("kim", put("message", { ...fine, stopped: "Late" }, 2)))).toEqual([422, "This message is finished. Write a new one."]);
    // Two addresses of one person: a no on the newest one counts for both.
    await good(save("kim", put("merge", { id: "jabcdef", keep: p1.id, other: p2.id, proof: "Asked", undone: null, ...act("kim") })));
    const again = { ...fine, id: "labcdef" };
    expect((await save("lou", put("message", { ...again, reviewed: act("lou"), tested: act("lou") }))).status).toBe(403);
    await good(save("kim", put("message", again)));
    expect(says(await save("kim", put("run", { ...run(p1), messageId: "labcdef" })))[1]).toMatch(/may not receive it/);
    // Lou may write messages, but sees no addresses and no money.
    const lou = await see("lou");
    expect([[...lou.values()].some((x) => x.kind === "contact"), lou.get(`campaign:${m.campaigns[0].id}`)!.record.ceiling]).toEqual([(await access("lou")).has("quay|Audience CRM|read"), null]);
    m = { ...m, campaigns: [{ ...m.campaigns[0], ceiling: 900 }] };
    expect((await save("lou", put("campaign", m.campaigns[0], 1))).status).toBe(409);
    await forget();
  });

  it("gives each code, article and order to one", async () => {
    const m = ok(saveCampaign(EMPTY_MARKETING, { ...emptyCampaign("quay", id.kim), name: "Codes", objective: "Sell", ceiling: 100 })), campaignId = m.campaigns[0].id;
    const promoter = { id: "mabcdef", scope: "quay", name: "Rita", kind: "Creator", email: "rita@test.example", deals: [], approved: [] };
    const link = (more: object) => ok(savePlacement({ ...m, promoters: [promoter] }, { ...emptyPlacement("quay", "Europe/Lisbon", "partner", campaignId), title: "Link", promoterId: promoter.id, code: "RITA", ...more }, act("kim"))).placements[0];
    const first = link({});
    expect((await save("kim", put("placement", first))).status).toBe(424);
    await good(save("kim", put("placement", first), put("campaign", m.campaigns[0]), put("promoter", promoter)));
    expect(says(await save("kim", put("placement", link({}))))).toEqual([422, "The code RITA is already used."]);
    const issued = { ...first, code: "", tags: { link: "https://fon.test/?x", source: "a", medium: "b", campaign: "c", content: "d" } };
    const more = ok(decide({ ...m, placements: [issued] }, { placementId: first.id, choice: "more", reason: "Good", next: "", ownerId: id.kim, due: null }, act("lou"))).decisions[0];
    await allow("Ads & decisions", "read", "edit", "finance");
    expect((await save("lou", put("choice", more))).status).toBe(403);
    await good(save("lou", put("choice", { ...more, choice: "stop" })));
    const ruling = { id: "zabcdef", scope: "quay", order: "T-1", promoterId: promoter.id, reason: "First", ...act("kim") };
    await good(save("kim", put("ruling", ruling)));
    expect((await save("kim", put("ruling", { ...ruling, id: "zabcdeg" }))).status).toBe(422);
    const story = { id: "cabcdef", scope: "quay", outlet: "Paper", url: "https://paper.test/a", title: "Festival", date: TODAY, summary: "", state: "check", originId: "", gone: "", inReport: false, ...act("kim") };
    await good(save("kim", put("coverage", story)));
    expect(says(await save("kim", put("coverage", { ...story, id: "cabcdeg" })))).toEqual([422, "This article is already here: Festival."]);
    // It turned out to be about another event.
    await good(save("kim", put("coverage", { ...story, scope: "mole" }, 1)));
    await forget();
    await allow("PR workspace", "read", "edit");
    expect([...(await see("lou")).values()].some((x) => x.kind === "coverage")).toBe(false);
    await forget();
  });

  it("saves and shows every other kind, and only to people who may see it", async () => {
    const by = act("kim"), base = { scope: "quay" }, contact = [...(await see("kim")).values()].find((x) => x.kind === "contact")!.record.id as string, placement = [...(await see("kim")).values()].find((x) => x.kind === "placement")!.record, issued = placement.id as string;
    const hers = placement.scope as string, stage = { id: "gabcdef", ...base, name: "Hear", goal: "", friction: "", proof: "guess", feeling: null, ownerId: id.kim }, tier = { id: "kabcdex", ...base, name: "Early", type: "Day", allocation: 10, from: null, to: null };
    const list: [GrowthKind, object][] = [
      ["guest", { id: "gabcdeg", ...base, name: "Guest", type: "Press", needs: "", ownerId: id.kim, state: "new", note: "" }], ["bounce", { id: "babcdef", contactId: contact, channel: "email", reason: "Full", lifted: null, ...by }],
      ["buyer", { id: "yabcdef", ...base, order: "T-9", contactId: contact, holders: "", proof: "Showed it", removed: "", ...by }], ["pause", { id: "habcdef", contactId: contact, ...base, until: null, reason: "Asked", ...by }],
      ["page", { id: "uabcdef", ...base, url: "https://fon.test/quay" }], ["tier", tier], ["report", { scope: hers, placementId: issued, ref: "ad-1", day: TODAY, spend: 5, seen: null, clicks: 2, results: null, currency: "EUR" }],
      ["import", { id: "nabcdef", ...base, source: "Ads", what: "ads", rows: 1, lastDay: TODAY, ...by }], ["touch", { id: "tabcdef", scope: hers, order: "T-9", placementId: issued, at: TODAY, via: "link", fixes: [] }],
      ["model", { scope: "quay", n: 1, id: "even", days: 14, ...by }], ["count", { id: "qabcdef", ...base, source: "Shop", counts: [{ tierId: tier.id, paid: 1, free: 0, held: 0, voided: 0, refunded: 0 }], ...by }],
      ["channel", { id: "wabcdef", name: "FoN", channel: "Instagram", kind: "social", ownerId: id.kim, formats: "", inboxId: id.kim, covers: "", currency: "", zone: "" }],
      ["journey", { id: "jabcdex", ...base, name: "Welcome", ownerId: id.kim, off: true, versions: [{ n: 1, entry: "Signed up", segmentId: "", goal: "", exitOnPurchase: true, again: false, limit: 2, quietFrom: 22, quietTo: 8, approved: null, ...by, steps: [{ id: "e1", wait: 0, channel: "email", only: "all", text: "Hi", template: false, fallback: "" }] }] }],
      ["stage", stage], ["touchpoint", { id: "pabcdex", stageId: stage.id, title: "Poster", channel: "Print", ownerId: id.kim, link: "" }], ["voice", { id: "vabcdex", title: "Short", text: "We dance.", why: "", approved: null, ...by }], ["example", { id: "xabcdef", question: "When?", reply: "In March." }],
    ];
    const wire = ([kind, record]: [GrowthKind, object]): { kind: string; version: number; record: { id: string } } => (kind === "report" ? { kind, version: 0, record: { id: `r-${issued}`, ...{ scope: hers, placementId: issued, days: [record] } } } : { kind, version: 0, record: wireOf(kind, record) });
    const all = list.map(wire);
    expect(all.filter((e) => !isBusinessInput(e)).map((e) => e.kind)).toEqual([]);
    // Without rights, each one is refused.
    for (const e of all) expect([e.kind, (await save("mia", e)).status >= 400]).toEqual([e.kind, true]);
    for (const e of all) { const r = await save("kim", e); expect([e.kind, r.status, r.data]).toEqual([e.kind, 200, { [`${e.kind}:${e.record.id}`]: 1 }]); }
    const mine = await see("kim"), theirs = await see("mia");
    expect(all.filter((e) => !mine.has(`${e.kind}:${e.record.id}`)).map((e) => e.kind)).toEqual([]);
    expect(all.filter((e) => theirs.has(`${e.kind}:${e.record.id}`)).map((e) => e.kind)).toEqual([]);
  });

  it("does not write to a journalist from two desks, and keeps guests with visitor service", async () => {
    let p: Press = ok(saveOutlet(EMPTY_PRESS, { id: "", name: "Paper", site: "", country: "" }));
    p = ok(saveJournalist(p, { id: "", outletId: p.outlets[0].id, name: "Ada", beat: "", route: "ada@paper.test", market: "", ownerId: id.kim, prefers: "", declined: null }));
    const issue = { n: 1, title: "News", text: "Text", facts: ["A"], ...act("kim") }, story = { id: "rabcdef", scope: "quay", kind: "press" as const, title: "News", text: "Text", ownerId: id.kim, embargo: null, facts: [], review: "" as const, note: "", issues: [], correction: "" };
    await good(save("kim", put("outlet", p.outlets[0]), put("journalist", p.journalists[0]), put("story", story)));
    await good(save("kim", put("story", { ...story, review: "approved", issues: [issue] }, 1)));
    p = { ...p, releases: [{ ...story, issues: [issue] }] };
    await allow("PR workspace", "read", "edit");
    const pitch = (who: string) => put("pitch", ok(addPitch(p, p.journalists[0].id, "rabcdef", false, TODAY, act(who))).pitches[0]);
    expect((await save("lou", put("story", { ...story, title: "Changed", review: "approved", issues: [issue] }, 2))).status).toBe(422);
    const race = await Promise.all([save("kim", pitch("kim")), save("lou", pitch("lou"))]);
    expect(race.map((x) => x.status).sort()).toEqual([200, 422]);
    const talk = { id: "vabcdef", scope: "", inbox: "Email", guest: "Guest", topic: "Refund", urgent: false, ownerId: "", due: "", lines: [], checked: null, closed: null, people: true, by: PARTY, at: at(0) };
    expect((await save("kim", put("conversation", talk))).status).toBe(403);
    await good(save("kim", put("conversation", { ...talk, scope: "quay" })));
    expect([(await kinds("kim")).includes("conversation"), (await kinds("lou")).includes("conversation")]).toEqual([true, (await access("lou")).has("quay|Customer service|read")]);
    expect((await save("kim", put("desk", { from: 9, to: 17, contact: "" }))).status).toBe(200);
    expect(addSalesNote(c, c.opportunities[0].id, "Hi", act("kim"))).toBeTruthy();
    await forget();
  });
});

describe("finance and merchandise", () => {
  // Ros runs the wharf. Sol sells there with single rights. Tom keeps the books and works in no other section. Uma counts tickets.
  const NOW = Date.now(), TODAY = new Date().toISOString().slice(0, 10), YESTERDAY = new Date(NOW - 86_400_000).toISOString().slice(0, 10), LATER = "2099-01-01", FIN = "Budgets, cash & settlements", SHOP = "Catalog, stock & orders";
  let tick = 0;
  const at = () => new Date(NOW - 3_600_000 + tick++ * 1000).toISOString(), act = (who: string): Act => ({ by: id[who], at: at() });
  const ok = <T,>(x: T | string): T => { if (typeof x === "string") throw new Error(x); return x; };
  const save = (who: string, entries: object[]) => rest("rpc/save_business", key[who], "POST", { entries });
  type Saved = { id: string; kind: string; version: number; record: Record<string, unknown> };
  const see = async (who: string) => new Map((await must("rpc/my_business", key[who], "POST") as Saved[]).map((x) => [x.id, x]));
  const kinds = async (who: string) => [...new Set([...(await see(who)).values()].map((x) => x.kind))].sort();
  const allow = (who: string, fn: string, ...rights: string[]) => must("grants", SERVICE, "POST", rights.map((right) => ({ scope_id: "wharf", person_id: id[who], preset_id: null, function_name: fn, right, allowed: true })));
  const forget = (who: string) => must(`grants?person_id=eq.${id[who]}`, SERVICE, "DELETE");
  const EMPTY: Growth = { commercial: EMPTY_COMMERCIAL, consent: { contacts: [], wordings: [] }, marketing: EMPTY_MARKETING, audience: EMPTY_AUDIENCE, press: EMPTY_PRESS, service: EMPTY_SERVICE, finance: EMPTY_FINANCE, merchandise: EMPTY_MERCHANDISE, website: EMPTY_WEBSITE, portal: EMPTY_PORTAL, creative: EMPTY_CREATIVE, media: EMPTY_MEDIA };
  // What everybody has, and its versions.
  let g: Growth = EMPTY;
  const versions = new Map<string, number>(), used = new Set<string>();
  /** What the portal sends for one step. Everything in it also has to pass the portal's own checks. */
  function sent(who: string, next: Growth, from = g) {
    return MONEY_KINDS.flatMap((kind) => { const old = new Map(growthEntries(from, kind).map((x) => [x.id, x])); return growthEntries(next, kind).filter((x) => old.get(x.id) !== x).map((record) => {
      used.add(kind);
      const e = JSON.parse(JSON.stringify({ kind, version: versions.get(`${kind}:${record.id}`) ?? 0, record })) as { kind: MoneyKind; version: number; record: { id: string } };
      expect(isBusinessInput(e), JSON.stringify(e)).toBe(true);
      expect(whyNotSaved(kind, old.get(record.id) ?? null, e.record, id[who]), kind).toBe("");
      return e;
    }); });
  }
  const fin = (who: string, change: (f: Finance, a: Act) => Finance | string): Growth => { const a = act(who), all = { ...g.finance, sales: [...g.finance.sales, ...financeSales(g.merchandise)] }, next = ok(change(all, a)); return { ...g, finance: { ...next, sales: next.sales.filter((x) => x.stream !== "merchandise") } }; };
  const shop = (who: string, change: (m: Merchandise, a: Act) => Merchandise | string): Growth => ({ ...g, merchandise: ok(change(g.merchandise, act(who))) });
  async function done(who: string, next: Growth) {
    const r = await save(who, sent(who, next));
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    for (const [k, v] of Object.entries(r.data as Record<string, number>)) versions.set(k, v);
    g = next;
  }
  const no = async (who: string, next: Growth) => { const r = await save(who, sent(who, next)); return [r.status, (r.data as { message?: string }).message]; };
  /** Two people press at the same time, and both saw the same. */
  const race = async (a: [string, Growth], b: [string, Growth]) => { const x = await Promise.all([a, b].map(([who, next]) => save(who, sent(who, next)))); return x.map((r) => r.status).sort(); };
  const reload = async () => { const all = [...(await see("ros")).values()]; g = toGrowth(EMPTY, (kind) => all.filter((x) => x.kind === kind).map((x) => x.record as never)); versions.clear(); all.forEach((x) => versions.set(x.id, x.version)); };
  const episode = { ...SAMPLE_EPISODES[0], id: "wharf", name: "Wharf", date: YESTERDAY, status: "active" as const, illustrative: false };
  const src = (): Sources => ({ purchasing: { vendors: [], purchases: [], orders: [] }, artists: { bookings: [], approvals: [], outputs: [], cues: [] } as unknown as Sources["artists"], hiring: { vacancies: [], candidates: [], applications: [], slots: [], shifts: [], hours: [] }, production: EMPTY_PRODUCTION, commercial: g.commercial, cases: [], episodes: [episode], marketing: g.marketing });
  const debt = (what: string) => obligations(g.finance, src(), "wharf", TODAY).find((o) => o.key.includes(what))!;
  const cost = (party: string, amount: number, more: object = {}) => ({ ...emptyExpense("wharf"), party, title: "Hire", amount, parts: [{ label: "All", amount, day: null, date: null }], ...more });
  const pay = (key_: string, amount: number, ref: string) => (f: Finance, a: Act) => recordPayment(f, debt(key_), { amount, date: TODAY, ref, failed: "" }, TODAY, a);
  const m = () => g.merchandise, place = (name: string) => m().places.find((p) => p.name === name)!.id, tee = () => m().products[0].variants[0].id, bag = () => m().products[0].variants[1].id;

  beforeAll(async () => {
    await must("scopes", SERVICE, "POST", [{ id: "wharf", name: "Wharf" }, { id: "jetty", name: "Jetty" }]);
    for (const [name, scope, preset_id] of [["ros", "wharf", "full"], ["sol", "wharf", "local-hero"], ["tom", "wharf", "local-hero"], ["uma", "wharf", "local-hero"], ["vic", "jetty", "full"]]) { id[name] = await addPerson(name); await must("memberships", SERVICE, "POST", [{ person_id: id[name], scope_id: scope, preset_id }]); await account(`${name}@fon.test`); key[name] = await signIn(`${name}@fon.test`); }
    await allow("sol", SHOP, "read", "edit");
    await allow("tom", FIN, "read", "edit", "finance");
    await allow("uma", "Ticket sales", "read");
    signInAs({ id: id.ros, name: "Ros", title: "", isAdmin: false, events: [], colleagues: [] });
  });

  it("moves goods once, and nobody promises or takes the same ones twice", async () => {
    await done("ros", shop("ros", (s) => saveProduct(s, { ...emptyProduct(), name: "Tee", status: "active", cost: 6, variants: [{ id: "", sku: "TEE-M", size: "M", colour: "", barcode: "111" }, { id: "", sku: "BAG", size: "", colour: "", barcode: "" }] })));
    await done("ros", shop("ros", (s) => saveStand(s, { id: "", name: "Store", kind: "warehouse", scope: "company", ownerId: id.ros })));
    await done("ros", shop("ros", (s) => saveStand(s, { id: "", name: "Stand", kind: "stand", scope: "wharf", ownerId: id.sol })));
    await done("sol", shop("sol", (s, a) => setPrice(s, { scope: "wharf", productId: s.products[0].id, price: 25, currency: "EUR", taxRate: 23 }, a)));
    const other = { ...EMPTY_MERCHANDISE, products: [] };
    expect(await no("sol", { ...g, merchandise: { ...m(), products: [...m().products, ok(saveProduct(other, { ...emptyProduct(), name: "Copy", variants: [{ id: "", sku: "tee-m", size: "", colour: "", barcode: "" }] })).products[0]] } })).toEqual([422, "The code or barcode of tee-m is already used."]);
    // The same delivery note from two people.
    const goods = (who: string) => shop(who, (s, a) => receiveGoods(s, "wharf", place("Store"), [{ variantId: tee(), quantity: 40 }], "DN-1", a));
    expect(await race(["ros", goods("ros")], ["sol", goods("sol")])).toEqual([200, 422]);
    await reload();
    expect(balance(m(), place("Store"), tee())).toBe(40);
    // 30 and 30 do not fit in 40.
    const plan = (who: string, quantity: number) => shop(who, (s, a) => planTransfer(s, { from: place("Store"), to: place("Stand"), ownerId: id.sol, note: "", lines: [{ variantId: tee(), quantity }] }, "wharf", TODAY, a));
    expect(await race(["ros", plan("ros", 30)], ["sol", plan("sol", 30)])).toEqual([200, 422]);
    await reload();
    const t = m().transfers[0].id, planned = g;
    // The transfer and its goods come together, or not at all.
    const moved = shop("sol", (s, a) => sendTransfer(s, t, a)), half = sent("sol", moved);
    expect(half.map((e) => e.kind)).toEqual(["transfer", "posting"]);
    for (const e of half) expect((await save("sol", [e])).status, e.kind).toBe(424);
    await done("sol", moved);
    await done("sol", shop("sol", (s, a) => receiveTransfer(s, t, { note: "DN-2", lines: [{ variantId: tee(), good: 28, damaged: 1 }] }, a)));
    // Somebody who still sees the plan cannot send it again.
    const late = planned.merchandise; expect(late.transfers[0].state).toBe("planned");
    expect((await save("ros", sent("ros", { ...planned, merchandise: ok(sendTransfer(late, t, act("ros"))) }, planned).map((e) => ({ ...e, version: e.kind === "transfer" ? 1 : 0 })))).status).toBe(409);
    expect(await no("sol", shop("sol", (s, a) => settleMissing(s, t, tee(), "lost", 1, "Not found", a)))).toEqual([403, "Your role cannot change this here."]);
    await done("ros", shop("ros", (s, a) => settleMissing(s, t, tee(), "lost", 1, "Not found", a)));
    expect([balance(m(), place("Store"), tee()), balance(m(), place("Stand"), tee()), balance(m(), place("Stand"), tee(), "damaged")]).toEqual([10, 28, 1]);
    // Damage is for everybody who works here. Writing off is not.
    expect((await no("sol", shop("sol", (s, a) => changeCondition(s, "wharf", "write-off", place("Stand"), tee(), 1, "Torn", a))))[0]).toBe(403);
    await done("ros", shop("ros", (s, a) => changeCondition(s, "wharf", "write-off", place("Stand"), tee(), 1, "Torn", a)));
    const wrong = m().movements.at(-1)!.id;
    const undo = (who: string) => shop(who, (s, a) => reverseMovement(s, wrong, "Wrong one", a));
    expect(await race(["ros", undo("ros")], ["sol", undo("sol")])).toEqual([200, 422]);
    await reload();
    await done("sol", shop("sol", (s) => addHold(s, { scope: "wharf", placeId: place("Store"), variantId: tee(), quantity: 6, purpose: "Crew", until: LATER }, TODAY)));
    const more = (who: string) => shop(who, (s) => addHold(s, { scope: "wharf", placeId: place("Store"), variantId: tee(), quantity: 3, purpose: "Press", until: LATER }, TODAY));
    expect(await race(["ros", more("ros")], ["sol", more("sol")])).toEqual([200, 422]);
    await reload();
    await done("sol", shop("sol", (s) => setLevels(s, place("Stand"), { [tee()]: 30 })));
    // A jetty person sees what is in the shared store, and cannot change what the wharf does there.
    const pier = await see("vic");
    expect([...pier.values()].filter((x) => x.kind === "posting").length).toBeGreaterThan(0);
    expect((await save("vic", [{ kind: "hold", version: 1, record: { ...m().holds[0], released: true } }])).status).toBe(403);
  });

  it("takes every till line once, with its goods, and hides the money from people without that right", async () => {
    await done("sol", shop("sol", (s, a) => sellByHand(s, "wharf", { variantId: tee(), placeId: place("Stand"), quantity: 8, discount: 0, method: "Cash" }, a)));
    const sale = m().till[0];
    const seen = [...(await see("sol")).values()], till = seen.find((x) => x.kind === "till")!.record, product = seen.find((x) => x.kind === "product")!.record;
    expect([till.hidden, (till.lines as { price: number }[])[0].price, product.cost, product.hidden]).toEqual(["money", 0, null, "money"]);
    // Two people give back all eight.
    const back = (who: string, quantity: number) => shop(who, (s, a) => returnByHand(s, sale, { quantity, refund: quantity * 25, reason: "Size", condition: "good", placeId: place("Stand") }, a));
    expect(await race(["ros", back("ros", 8)], ["ros", back("ros", 7)])).toEqual([200, 422]);
    await reload();
    const csv = `${TILL_COLUMNS.join(",")}\nsale,1,1,,TEE-M,TILL-1,${new Date(NOW - 7_200_000).toISOString()},2,25,0,9,1,Card,EUR,,\nsale,2,1,,ODD,TILL-1,${new Date(NOW - 7_200_000).toISOString()},1,10,0,1,0,Card,EUR,,`;
    const list = (who: string) => shop(who, (s, a) => importTill(s, "wharf", "Stand till", csv, a));
    expect(await race(["ros", list("ros")], ["sol", list("sol")])).toEqual([200, 422]);
    await reload();
    // Sol sees no amounts, and can still say what the items are. The amounts stay as they were.
    const his = { ...g, merchandise: { ...m(), till: m().till.map((x) => ({ ...x, price: 0, discount: 0, tax: 0, fee: 0, hidden: "money" })) } };
    const match = (who: string, from: Growth, kind: "item" | "place", code: string, target: string): Growth => ({ ...from, merchandise: ok(saveMatch(from.merchandise, { provider: "Stand till", kind, code, id: target, scope: "wharf" }, act(who))) });
    const one = match("sol", his, "place", "TILL-1", place("Stand")), r = await save("sol", sent("sol", one, his));
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    await reload();
    const line = m().till.find((x) => x.order === "1")!;
    expect([line.price, line.placeId, m().movements.filter((x) => x.source === `till:${line.batch}`).length]).toEqual([25, place("Stand"), 1]);
    await done("ros", match("ros", g, "item", "ODD", bag()));
    expect(balance(m(), place("Stand"), bag())).toBe(-1);
    // A till line without its goods is not saved, and what was sold does not change.
    const x = sent("ros", shop("ros", (s, a) => sellByHand(s, "wharf", { variantId: tee(), placeId: place("Stand"), quantity: 1, discount: 0, method: "Card" }, a)));
    expect((await save("ros", x.filter((e) => e.kind === "till"))).status).toBe(424);
    const record = [...(await see("ros")).values()].find((e) => e.kind === "till")!;
    expect((await save("ros", [{ ...record, id: undefined, record: { ...record.record, lines: (record.record.lines as object[]).map((l) => ({ ...l, price: 1 })) } }])).status).toBe(422);
  });

  it("corrects stock and money only after a second look", async () => {
    await done("sol", shop("sol", (s, a) => startCount(s, "wharf", place("Stand"), a)));
    const c = m().counts[0].id, expected = balance(m(), place("Stand"), tee());
    await done("sol", shop("sol", (s) => saveCount(s, c, [{ variantId: tee(), counted: expected - 2 }, { variantId: bag(), counted: 0 }], "")));
    for (const v of [tee(), bag()]) await done("sol", shop("sol", (s, a) => proposeFix(s, c, v, "Missing or stolen", id.sol, a)));
    expect((await no("sol", shop("sol", (s, a) => approveFix(s, c, tee(), a))))[0]).toBe(403);
    for (const v of [tee(), bag()]) await done("ros", shop("ros", (s, a) => approveFix(s, c, v, a)));
    expect([balance(m(), place("Stand"), tee()), balance(m(), place("Stand"), bag())]).toEqual([expected - 2, 0]);
    // The till took 50 by card for the two shirts and 10 for the bag. One euro is missing.
    await done("ros", shop("ros", (s, a) => closeShift(s, "wharf", { placeId: place("Stand"), currency: "EUR", float: 100, cash: 100 + 0, card: 59, note: "" }, a)));
    const shift = () => m().shifts![0], result = shiftResult(m(), shift());
    const cash = async (who: string) => [...(await see(who)).values()].find((x) => x.kind === "cashcount")!;
    expect([result.card, (await cash("sol")).record.hidden, (await cash("sol")).record.card]).toEqual([-1, "money off", 0]);
    const his = { ...g, merchandise: { ...m(), shifts: [(await cash("sol")).record as unknown as Shift] } };
    const said = { ...his, merchandise: ok(explainShift(his.merchandise, shift().id, "Not known", id.sol, act("sol"))) };
    expect((await save("sol", sent("sol", said, his))).status).toBe(200);
    await reload();
    expect([shift().card, shift().answer?.reason]).toEqual([59, "Not known"]);
    const wrong = shop("ros", (s, a) => ({ ...s, shifts: [{ ...shift(), review: { cash: 0, card: -5, ...a } }] }));
    expect(await no("ros", wrong)).toEqual([422, "The difference changed in the meantime. Look at it again."]);
    await done("ros", shop("ros", (s, a) => reviewShift(s, shift().id, shiftResult(s, shift()), a)));
    expect((await cash("sol")).record.hidden).toBe("money");
  });

  it("enters an invoice and a payment once, and pays only what was approved", async () => {
    expect((await no("sol", fin("sol", (f, a) => saveExpense(f, null, cost("Rent Lda", 100), a))))[0]).toBe(403);
    const bill = (who: string, ref = "INV-1") => fin(who, (f, a) => saveExpense(f, null, cost("Rent Lda", 100, { invoiced: true, ref }), a));
    expect(await race(["ros", bill("ros")], ["tom", bill("tom")])).toEqual([200, 422]);
    await reload();
    const e = g.finance.expenses[0].id;
    // The history and what it is about come together.
    expect((await save("tom", sent("tom", bill("tom", "INV-2")).filter((x) => x.kind === "ledgernote").map((x) => ({ ...x, record: { ...x.record, of: ["expense:eabcdef"] } })))).status).toBe(424);
    expect((await no("tom", fin("tom", (f, a) => approveExpense(f, e, 100, a))))[0]).toBe(403);
    await done("ros", fin("ros", (f, a) => approveExpense(f, e, 100, a)));
    const old = g.finance.expenses[0];
    expect((await save("ros", [{ kind: "expense", version: versions.get(`expense:${e}`), record: { ...old, amount: 900, parts: [{ ...old.parts[0], amount: 900 }] } }])).status).toBe(422);
    // Two people pay the same invoice with their own references.
    expect(await race(["ros", fin("ros", pay(e, 60, "BANK-1"))], ["tom", fin("tom", pay(e, 60, "BANK-2"))])).toEqual([200, 422]);
    await reload();
    const first = g.finance.payments[0], extra = sent("tom", fin("tom", pay(e, 40, "BANK-3")));
    expect((await save("tom", extra.map((x) => (x.kind === "payment" ? { ...x, record: { ...x.record, amount: 90 } } : x)))).data).toMatchObject({ message: "Only 40 EUR is still open here." });
    await done("tom", fin("tom", pay(e, 40, "BANK-3")));
    await done("tom", fin("tom", (f, a) => correctPayment(f, first.id, 10, TODAY, "Came back", TODAY, a)));
    await done("tom", fin("tom", (f, a) => addPaymentLink(f, first.id, "https://bank.test/1", a)));
    expect(paidOn(g.finance, `expense:${e}`)).toBe(90);
    expect((await save("ros", [{ kind: "payment", version: 2, record: { ...g.finance.payments.find((p) => p.id === first.id)!, amount: 1 } }])).status).toBe(422);
    const costs = { ...episode.plan, costs: [{ ...newCost("k1"), name: "Venue", amount: 100 }] };
    await done("tom", fin("tom", (f, a) => linkTo(f, debt(e), { lines: [{ lineId: "k1", amount: 100 }], due: null }, costs, a)));
    await done("tom", fin("tom", (f, a) => setRate(f, "wharf", "GBP", 1.15, a)));
    expect((await no("tom", fin("tom", (f, a) => acceptBudget(f, "wharf", costs, null, 0, "", a))))[0]).toBe(403);
    await done("ros", fin("ros", (f, a) => acceptBudget(f, "wharf", costs, null, 0, "", a)));
  });

  it("counts every ticket sale and payout once, and shows marketing no amounts", async () => {
    const head = [...SALE_COLUMNS, TYPE_COLUMN].join(","), rows = `${head}\nsale,T-1,,tickets,${TODAY},2,60,0,10,2,EUR,EARLY\nsale,T-2,,tickets,${TODAY},1,30,0,5,1,EUR,`;
    const list = (who: string, text = rows) => fin(who, (f, a) => importSales(f, "wharf", "Tickets", text, a));
    expect(await race(["ros", list("ros")], ["tom", list("tom")])).toEqual([200, 422]);
    await reload();
    const refund = (who: string, ref: string) => list(who, `${head}\nrefund,${ref},T-1,tickets,${TODAY},1,40,0,5,0,EUR,`);
    expect(await race(["ros", refund("ros", "R-1")], ["tom", refund("tom", "R-2")])).toEqual([200, 422]);
    await reload();
    await done("tom", list("tom", rows.replace("1,EUR,\n", "1,EUR,STD\n").replace(/EUR,$/, "EUR,STD")));
    expect(g.finance.sales.map((x) => x.types?.[0].type)).toEqual(["EARLY", "STD", undefined]);
    const hers = [...(await see("uma")).values()].filter((x) => x.kind !== "channel");
    expect([...new Set(hers.map((x) => x.kind))]).toEqual(["sales"]);
    expect(hers.map((x) => [x.record.hidden, (x.record.rows as Sale[])[0].gross, (x.record.rows as Sale[])[0].quantity])).toEqual([["money", 0, 2], ["money", 0, 1]]);
    const money = (who: string) => fin(who, (f, a) => addPayout(f, "wharf", { provider: "Tickets", ref: "PO-1", date: TODAY, amount: 40, currency: "EUR" }, TODAY, a));
    expect(await race(["ros", money("ros")], ["tom", money("tom")])).toEqual([200, 422]);
    await reload();
    await done("tom", fin("tom", (f, a) => assignBalance(f, "wharf", "Tickets", "EUR", id.tom, "", a)));
    // The share of a partner follows the signed agreement and the sales that are there.
    const partner = ok(openCase([], { typeId: "partner", scope: "wharf", party: "Radio Mar", contact: "", ownerId: id.ros }, act("ros"))), c = ok(saveScope(EMPTY_COMMERCIAL, partner.id, 0, { name: "Radio Mar", from: TODAY, share: 10, duties: ["Fencing"], extra: "", decides: "" }, act("ros")));
    expect((await save("ros", [{ kind: "case", version: 0, record: partner }, { kind: "agreement", version: 0, record: c.agreements[0] }])).status).toBe(200);
    const terms = { caseId: partner.id, party: "Radio Mar", currency: "EUR", streams: ["tickets" as const], feesOff: true, deductions: [], share: 10 };
    expect((await save("tom", sent("tom", fin("tom", (f, a) => saveSettlement(f, c, "wharf", null, terms, a))).map((x) => (x.kind === "settlement" ? { ...x, record: { ...x.record, share: 50 } } : x)))).status).toBe(422);
    await done("tom", fin("tom", (f, a) => saveSettlement(f, c, "wharf", null, terms, a)));
    const s = g.finance.settlements[0].id, review = { checks: SETTLEMENT_CHECKS, note: "" }, approve = (who: string) => fin(who, (f, a) => approveSettlement(f, c, s, calculate(f, f.settlements[0]).due, a, review));
    expect((await no("tom", approve("tom")))[0]).toBe(403);
    // A sale that arrives while somebody reads the figures.
    const early = sent("ros", approve("ros"));
    await done("tom", list("tom", `${head}\nsale,T-3,,tickets,${TODAY},1,30,0,5,1,EUR,`));
    expect((await save("ros", early)).data).toMatchObject({ message: "The sales changed in the meantime. Read the figures again." });
    await done("ros", approve("ros"));
    await done("tom", fin("tom", (f, a) => openDispute(f, s, { text: "Fees", amount: 1, link: "", ownerId: id.tom }, a)));
    const due = g.finance.settlements[0].versions[0].due;
    expect((await save("tom", sent("tom", fin("tom", pay(s, due - 1, "BANK-9"))).map((x) => (x.kind === "payment" ? { ...x, record: { ...x.record, amount: due } } : x)))).status).toBe(422);
    await done("tom", fin("tom", pay(s, due - 1, "BANK-9")));
  });

  it("gives the ledger every agreed amount, without what else is in those records", async () => {
    const v = ok(saveVendor({ vendors: [], purchases: [], orders: [] }, { ...emptyVendor(), name: "Print Co", contact: "Ada", email: "ada@print.test" })).vendors[0];
    const booking = ok(startBooking({ bookings: [], approvals: [], outputs: [], cues: [] } as unknown as Artists, { artist: "Nova", agency: "", scope: "wharf", contact: "Agent", email: "agent@nova.test", ownerId: id.ros, slot: { start: "", end: "", zone: "Europe/Lisbon", stage: "" } }, act("ros"))).bookings[0];
    expect((await save("ros", [{ kind: "vendor", version: 0, record: v }, { kind: "booking", version: 0, record: booking }])).status).toBe(200);
    const his = await see("tom"), text = JSON.stringify([...his.values()].filter((x) => ["vendor", "booking", "case", "agreement"].includes(x.kind)));
    expect([his.get(`vendor:${v.id}`)?.record.name, his.get(`booking:${booking.id}`)?.record.artist, his.get(`vendor:${v.id}`)?.record.hidden]).toEqual(["Print Co", "Nova", "ledger"]);
    expect(text).not.toMatch(/nova\.test|print\.test|Agent|Ada/);
    // Reading for the ledger is not a right to change.
    expect((await save("tom", [{ kind: "booking", version: 1, record: { ...booking, artist: "Other" } }])).status).toBe(403);
    expect([(await kinds("uma")).filter((x) => MONEY_KINDS.includes(x as MoneyKind)), (await see("sol")).has(`booking:${booking.id}`), (await kinds("vic")).filter((x) => ["expense", "payment", "sales", "settlement", "till"].includes(x))]).toEqual([["sales"], false, []]);
  });

  it("takes the longest lists the portal sends, in one step and in good time", async () => {
    await done("vic", shop("vic", (s) => saveStand(s, { id: "", name: "Kiosk", kind: "stand", scope: "jetty", ownerId: id.vic })));
    const time = new Date(NOW - 7_200_000).toISOString(), line = (n: number, kind: string, of: string) => `${kind},${n},1,${of},TEE-M,${place("Kiosk")},${time},1,25,0,0,0,Card,EUR,${kind === "return" ? "good" : ""},${kind === "return" ? "Size" : ""}`;
    await done("vic", shop("vic", (s, a) => saveMatch(s, { provider: "Kiosk till", kind: "place", code: place("Kiosk"), id: place("Kiosk"), scope: "jetty" }, a)));
    await done("vic", shop("vic", (s, a) => saveMatch(s, { provider: "Kiosk till", kind: "item", code: "TEE-M", id: tee(), scope: "jetty" }, a)));
    const till = [TILL_COLUMNS.join(","), ...Array.from({ length: 1000 }, (_, i) => (i < 900 ? line(i, "sale", "") : line(i, "return", `${i - 900}/1`)))].join("\n");
    const tickets = [SALE_COLUMNS.join(","), ...Array.from({ length: 3000 }, (_, i) => (i < 2500 ? `sale,J-${i},,tickets,${TODAY},1,30,0,5,1,EUR` : `refund,J-${i},J-${i - 2500},tickets,${TODAY},1,30,0,5,0,EUR`))].join("\n");
    const start = Date.now();
    await done("vic", shop("vic", (s, a) => importTill(s, "jetty", "Kiosk till", till, a)));
    await done("vic", fin("vic", (f, a) => importSales(f, "jetty", "Jetty tickets", tickets, a)));
    const saved = Date.now();
    await see("vic");
    expect([saved - start < 6000, Date.now() - saved < 2500], `${saved - start} ms to save, ${Date.now() - saved} ms to read`).toEqual([true, true]);
    expect(balance(m(), place("Kiosk"), tee())).toBe(-800);
  }, 30_000);

  it("closes with what was read, and then nothing changes until somebody opens it again", async () => {
    const answer = (list: { key: string; text: string }[]) => list.map((p) => ({ key: p.key, text: p.text, ownerId: id.ros, reason: "Known" }));
    const books = () => fin("ros", (f, a) => closeEpisode(f, src(), "wharf", answer(openPoints(f, src(), "wharf", TODAY)), TODAY, a));
    const stock = () => shop("ros", (s, a) => closeMerchandise(s, g.finance, "wharf", Object.fromEntries(stockPoints(s, g.finance, "wharf", TODAY).map((p) => [p.key, "Known"])), YESTERDAY, TODAY, a));
    const wait = "Somebody else changed something here just now. Look at it again, and close it then.";
    expect([await no("ros", books()), await no("ros", stock())]).toEqual([[422, wait], [422, wait]]);
    // The others have been quiet for a minute.
    await must("rpc/test_quiet", SERVICE, "POST", { scope: "wharf" });
    expect((await no("tom", { ...books(), finance: { ...books().finance, log: g.finance.log, closings: books().finance.closings.map((c) => ({ ...c, by: id.tom })) } }))[0]).toBe(403);
    await done("ros", stock());
    await done("ros", books());
    const closed = "Merchandise is closed for this episode. Reopen it first.";
    const quiet = (next: () => Growth, part: "finance" | "merchandise") => { const before = g; g = { ...g, [part]: { ...g[part], closings: [] } }; const n = next(); g = before; return { ...n, [part]: { ...n[part], closings: before[part].closings } } as Growth; };
    expect(await no("sol", quiet(() => shop("sol", (s, a) => receiveGoods(s, "wharf", place("Store"), [{ variantId: tee(), quantity: 1 }], "DN-9", a)), "merchandise"))).toEqual([422, closed]);
    expect(await no("tom", quiet(() => fin("tom", (f, a) => setRate(f, "wharf", "USD", 0.9, a)), "finance"))).toEqual([422, "This episode is closed. Reopen it first."]);
    const report = [...(await see("sol")).values()].find((x) => x.kind === "stockclose")!.record as { hidden: string; report: { money: object[]; items: object[] } };
    expect([report.hidden, report.report.money, report.report.items.length > 0]).toEqual(["money", [], true]);
    await done("ros", shop("ros", (s, a) => reopenMerchandise(s, "wharf", "Late list", a)));
    expect(await no("sol", quiet(() => shop("sol", (s, a) => sellByHand(s, "wharf", { variantId: tee(), placeId: place("Stand"), quantity: 1, discount: 0, method: "Card" }, a)), "finance"))).toEqual([422, "Finance is closed for this episode. Reopen it there first."]);
    await done("ros", fin("ros", (f, a) => reopenEpisode(f, "wharf", "Late invoice", a)));
    await done("tom", fin("tom", (f, a) => setRate(f, "wharf", "USD", 0.9, a)));
    // Every kind went through the portal's checks and the database.
    expect(MONEY_KINDS.filter((k) => !used.has(k))).toEqual([]);
    // Without the right, nothing of it is left on the next look.
    await forget("tom"); await forget("sol"); await forget("uma");
    expect([await kinds("tom"), await kinds("sol")].map((all) => all.filter((k) => MONEY_KINDS.includes(k as MoneyKind)))).toEqual([[], []]);
  });
});

describe("the website", () => {
  // Nora runs the pier and the company. Otto may write on the website of the pier. Pia works at the pier, without the website.
  const TODAY = new Date().toISOString().slice(0, 10), VISITOR = "";
  let tick = 0;
  const act = (who: string): Act => ({ by: id[who], at: new Date(Date.now() - 3_600_000 + tick++ * 1000).toISOString() });
  const ok = <T,>(x: T | string): T => { if (typeof x === "string") throw new Error(x); return x; };
  type Saved = { id: string; kind: string; version: number; record: Record<string, unknown> };
  const see = async (who: string) => new Map((await must("rpc/my_business", key[who], "POST") as Saved[]).map((x) => [x.id, x]));
  const WEB = { season: "seasons", sitepage: "pages", siteevent: "events", sitepost: "posts", recording: "recordings" } as const;
  const idOf = (kind: string, x: object) => (kind === "season" ? `n-${(x as { n: number }).n}` : (x as { id: string }).id);
  let w: Website = { ...EMPTY_WEBSITE, pages: SAMPLE_WEBSITE.pages };
  const versions = new Map<string, number>(), used = new Set<string>();
  /** What the portal sends for one step. Everything in it also has to pass the portal's own checks. */
  function sent(who: string, next: Website) {
    return WEB_KINDS.flatMap((kind) => (next[WEB[kind]] as object[]).filter((x) => !(w[WEB[kind]] as object[]).includes(x)).map((x) => {
      used.add(kind);
      const own = idOf(kind, x), e = JSON.parse(JSON.stringify({ kind, version: versions.get(`${kind}:${own}`) ?? 0, record: { ...x, id: own } }));
      const old = versions.has(`${kind}:${own}`) ? (w[WEB[kind]] as object[]).find((y) => idOf(kind, y) === own)! : null;
      expect(isBusinessInput(e), JSON.stringify(e)).toBe(true);
      expect(whyNotSaved(kind, old && { ...old, id: own }, e.record, id[who]), kind).toBe("");
      return e as { kind: string; version: number; record: Record<string, unknown> };
    }));
  }
  const save = (who: string, entries: object[]) => rest("rpc/save_business", key[who], "POST", { entries });
  async function done(who: string, next: Website | string) {
    const r = await save(who, sent(who, ok(next)));
    expect(r.status, JSON.stringify(r.data)).toBe(200);
    for (const [k, v] of Object.entries(r.data as Record<string, number>)) versions.set(k, v);
    w = ok(next);
  }
  const no = async (who: string, next: Website | string) => { const r = await save(who, sent(who, ok(next))); return [r.status, (r.data as { message?: string }).message]; };
  const site = async () => (await must("rpc/public_site", VISITOR, "POST")) as PublicSite;
  let press: Press = EMPTY_PRESS;
  const around = (): Around => ({ media: EMPTY_MEDIA, press, names: { bookings: [], cases: [] }, today: TODAY });
  const night = (name: string, more: Partial<EventContent> = {}): EventContent => ({ ...emptyEvent(7), name, summary: "One night by the water.", start: "2099-06-01", venue: "Pier", city: "Porto", tickets: "https://tickets.example/pier", ...more });
  const page = (name: string) => w.events.find((d) => d.draft.name === name)!;

  beforeAll(async () => {
    await must("scopes", SERVICE, "POST", [{ id: "pier", name: "Pier" }, { id: "dune", name: "Dune" }]);
    for (const [name, places] of [["nora", { pier: "full", dune: "full", company: "full" }], ["otto", { pier: "creative" }], ["pia", { pier: "creative" }]] as [string, Record<string, string>][]) {
      id[name] = await addPerson(name);
      await must("memberships", SERVICE, "POST", Object.entries(places).map(([scope_id, preset_id]) => ({ person_id: id[name], scope_id, preset_id })));
      await account(`${name}@fon.test`); key[name] = await signIn(`${name}@fon.test`);
    }
    await must("grants", SERVICE, "POST", [
      ...["read", "edit"].map((right) => ({ scope_id: "pier", person_id: id.otto, preset_id: null, function_name: "Website CMS", right, allowed: true })),
      ...["approve", "share"].map((right) => ({ scope_id: "pier", person_id: id.otto, preset_id: null, function_name: "Website CMS", right, allowed: false })),
      ...["read", "edit", "approve"].map((right) => ({ scope_id: "pier", person_id: id.pia, preset_id: null, function_name: "Website CMS", right, allowed: false })),
    ]);
    signInAs({ id: id.nora, name: "Nora", title: "", isAdmin: false, events: [], colleagues: [] });
  });

  it("lets one person write and another publish, and shows visitors only what is public", async () => {
    expect((await site()).events).toEqual([]);
    expect(await no("otto", saveSeason(w, 7, "Tides", act("otto")))).toEqual([403, "Your role cannot change this here."]);
    await done("nora", saveSeason(w, 7, "Tides", act("nora")));
    await done("otto", addEvent(w, "pier", night("Pier Night"), id.otto, act("otto")));
    expect(JSON.stringify(await site())).not.toContain("Pier Night");
    expect((await no("otto", publish(w, "events", page("Pier Night").id, "", around(), act("otto"))))[0]).toBe(403);
    await done("nora", publish(w, "events", page("Pier Night").id, "", around(), act("nora")));
    const now = await site();
    expect([now.started, now.seasons, now.events.map((x) => [x.content.name, x.n])]).toEqual([true, [{ n: 7, title: "Tides" }], [["Pier Night", 1]]]);
    // Nobody of the team is named, and a newer draft stays inside.
    await done("otto", saveDraftPage(w, "events", page("Pier Night").id, { ...page("Pier Night").draft, summary: "A secret plan." }, act("otto")));
    const text = JSON.stringify(await site());
    expect([text.includes("secret plan"), text.includes(id.nora), text.includes(id.otto)]).toEqual([false, false, false]);
    expect([(await see("otto")).has(`siteevent:${page("Pier Night").id}`), (await see("otto")).has("season:n-7"), [...(await see("pia")).values()].some((x) => (WEB_KINDS as string[]).includes(x.kind))]).toEqual([true, true, false]);
  });

  it("keeps what was public, its address and its numbers", async () => {
    const d = page("Pier Night"), send = (record: object) => save("nora", [{ kind: "siteevent", version: versions.get(`siteevent:${d.id}`), record: { ...d, ...record } }]);
    const [first] = d.releases;
    for (const bad of [
      { releases: [{ ...first, content: { ...first.content, name: "Other" } }] }, { releases: [] , live: null }, { log: d.log.slice(1) }, { draft: { ...d.draft, slug: "elsewhere" } }, { scope: "dune" }, { live: 2 },
      { releases: [first, { ...first, n: 2, by: id.otto }], live: 2 }, { releases: [first, { ...first, n: 5, by: id.nora }], live: 5 }, { releases: [first, { ...first, n: 2, by: id.nora, content: { ...first.content, slug: "elsewhere" } }], live: 2 },
    ]) expect((await send(bad)).status, JSON.stringify(bad).slice(0, 90)).toBe(422);
    expect((await save("nora", [{ kind: "siteevent", version: 1, record: d }])).status).toBe(409);
    await done("nora", publish(w, "events", d.id, "New words", around(), act("nora")));
    await done("nora", restore(w, "events", d.id, 1, around(), act("nora")));
    expect((await site()).events.map((x) => [x.n, x.content.summary])).toEqual([[3, "One night by the water."]]);
    // A second page for the same event, and one with the same address.
    expect(await no("nora", { ...w, events: [...w.events, { ...page("Pier Night"), id: "eabcdef", releases: [], live: null, log: [] }] })).toEqual([422, "This event already has a page."]);
    const twin = ok(addEvent(w, "", night("Pier Night Again"), id.nora, act("nora"))), t = twin.events.at(-1)!, c = { ...t.draft, slug: "pier-night" };
    expect(await no("nora", { ...twin, events: twin.events.map((x) => (x.id === t.id ? { ...t, draft: c, live: 1, releases: [{ n: 1, content: c, note: "First version", restored: null, ...act("nora") }] } : x)) })).toEqual([422, "Another page already has the address pier-night."]);
  });

  it("withdraws one event without touching another one", async () => {
    await done("nora", addEvent(w, "dune", night("Dune Night"), id.nora, act("nora")));
    await done("nora", publish(w, "events", page("Dune Night").id, "", around(), act("nora")));
    expect((await no("otto", takeOffline(w, "events", page("Pier Night").id, "Moved", act("otto"))))[0]).toBe(403);
    await done("nora", takeOffline(w, "events", page("Pier Night").id, "Moved", act("nora")));
    const now = await site();
    expect([now.events.map((x) => x.content.name), now.events[0].content.tickets]).toEqual([["Dune Night"], "https://tickets.example/pier"]);
    const asks = (about: string) => answerVisitor(now, [], { key: "k", about, text: "Where can I buy tickets?" }, TODAY);
    expect([asks(page("Pier Night").id), asks("")]).toEqual(["This page is not public any more. Choose what it is about again.", "Choose the event first, so the answer is the right one."]);
    expect(asks(page("Dune Night").id)).toMatchObject({ place: "dune", answer: { topic: "", text: expect.stringContaining("https://tickets.example/pier") } });
    await done("nora", restore(w, "events", page("Pier Night").id, 3, around(), act("nora")));
  });

  it("never publishes an artist before the contract and the day", async () => {
    const booking = { ...ok(startBooking({ bookings: [], approvals: [], outputs: [], cues: [] }, { artist: "Velvet Heron", agency: "", scope: "dune", contact: "Agent", email: "agent@heron.test", ownerId: id.nora, slot: { start: "", end: "", zone: "Europe/Lisbon", stage: "" } }, act("nora"))).bookings[0] };
    expect((await save("nora", [{ kind: "booking", version: 0, record: booking }])).status).toBe(200);
    const d = page("Dune Night");
    await done("nora", saveDraftPage(w, "events", d.id, { ...d.draft, summary: "With velvet heron." }, act("nora")));
    expect(await no("nora", publish(w, "events", d.id, "Lineup", around(), act("nora")))).toEqual([422, "Velvet Heron may not be named yet."]);
    expect(JSON.stringify(await site())).not.toMatch(/heron/i);
    await done("nora", saveDraftPage(w, "events", d.id, { ...page("Dune Night").draft, summary: "By the dunes." }, act("nora")));
  });

  it("puts only approved words in an article", async () => {
    press = ok(saveRelease(press, { id: "", scope: "dune", kind: "blog", title: "Sand and light", text: "We build with sand.", ownerId: id.nora, embargo: null }));
    const s = press.releases[0], issued = { ...s, review: "approved" as const, issues: [{ n: 1, title: s.title, text: s.text, facts: [], ...act("nora") }] };
    press = { ...press, releases: [issued] };
    const added = ok(addPost(w, press, s.id, act("nora")));
    expect(await no("nora", added)).toEqual([424, "The text is not saved yet."]);
    expect((await save("nora", [{ kind: "story", version: 0, record: issued }])).status).toBe(200);
    await done("nora", added);
    await done("nora", planPost(w, w.posts[0].id, "2099-01-01"));
    const p = w.posts[0], changed = { ...p.draft, text: "We build with gold." };
    expect((await no("nora", { ...w, posts: [{ ...p, draft: changed, live: 1, releases: [{ n: 1, content: changed, note: "First version", restored: null, ...act("nora") }] }] }))[1]).toBe("This is not the text that was approved in the PR workspace.");
    await done("nora", publish(w, "posts", p.id, "", around(), act("nora")));
    const now = await site();
    expect([now.posts.map((x) => x.content.title), JSON.stringify(now).includes("2099-01-01")]).toEqual([["Sand and light"], false]);
  });

  it("starts the shared pages afresh, and never takes one away", async () => {
    await done("nora", saveDraftPage(w, "pages", "home", { ...w.pages[0].draft, title: "By the sea" }, act("nora")));
    const home = () => w.pages.find((d) => d.id === "home")!;
    expect([home().releases, home().log.length, home().draft.picture]).toEqual([[], 1, null]);
    expect((await save("otto", [{ kind: "sitepage", version: 1, record: { ...home(), draft: { ...home().draft, title: "Mine" } } }])).status).toBe(403);
    await done("nora", publish(w, "pages", "home", "", around(), act("nora")));
    expect((await save("nora", [{ kind: "sitepage", version: 2, record: { ...home(), live: null } }])).status).toBe(422);
    expect((await save("nora", [{ kind: "sitepage", version: 0, record: { ...home(), id: "extra" } }])).status).toBe(422);
    expect([(await site()).pages.map((x) => [x.id, x.content.title]), PAGES.length]).toEqual([[["home", "By the sea"]], 4]);
  });

  it("shows a recording after a check, while its event is public", async () => {
    await done("nora", addEvent(w, "", night("Old Pier", { kind: "past", start: "2020-06-01", tickets: "" }), id.nora, act("nora")));
    await done("nora", addRecording(w, { eventId: page("Old Pier").id, artist: "Low Tide", link: "https://video.example/1", ownerId: id.nora }, TODAY));
    const film = () => w.recordings[0];
    await done("nora", checkRecording(w, film().id, act("nora")));
    expect((await site()).recordings).toEqual([]);
    await done("nora", publish(w, "events", page("Old Pier").id, "", around(), act("nora")));
    expect((await site()).recordings).toEqual([{ id: film().id, eventId: page("Old Pier").id, artist: "Low Tide", link: "https://video.example/1" }]);
    expect((await save("nora", [{ kind: "recording", version: 2, record: { ...film(), link: "https://video.example/2" } }])).status).toBe(422);
    await done("nora", setOwner(w, "events", page("Old Pier").id, id.nora));
    const gone = await save("nora", [{ kind: "recording", version: 2, record: { ...film(), removed: act("nora") } }]);
    expect([gone.status, (await site()).recordings, [...(await see("nora")).values()].some((x) => x.kind === "recording")]).toEqual([200, [], false]);
    expect(WEB_KINDS.filter((k) => !used.has(k))).toEqual([]);
    expect(toWebsite(await site()).events.length).toBe(3);
  });

  it("takes an application from a visitor, once, and gives it to the hiring team", async () => {
    const base = newVacancy({ vacancies: [], candidates: [], applications: [], slots: [], shifts: [], hours: [] }, "dune", id.nora);
    const v = { ...base, title: "Stage hand", fee: 120, questions: ["Can you lift?"], closes: "2099-01-01", state: "open" as const };
    const form = { name: "Lee Guest", email: "Lee@guest.test", phone: "", availability: "All week", experience: "", portfolio: "", answers: ["Yes"] };
    const send = (job: string, more: object = {}) => rest("rpc/apply_for_job", VISITOR, "POST", { job, form: { ...form, ...more } });
    expect((await save("nora", [{ kind: "vacancy", version: 0, record: { ...v, state: "draft" } }])).status).toBe(200);
    expect([(await send(v.code)).status, (await site()).jobs.some((j) => j.code === v.code)]).toEqual([422, false]);
    expect((await save("nora", [{ kind: "vacancy", version: 1, record: v }])).status).toBe(200);
    const job = (await site()).jobs.find((j) => j.code === v.code)!;
    expect([job.title, JSON.stringify(job).includes(id.nora), "places" in job, "scope" in job]).toEqual(["Stage hand", false, false, false]);
    for (const bad of [{ email: "no" }, { name: " " }, { answers: [] }, { answers: [" "] }, { portfolio: "javascript:alert(1)" }, { availability: "" }, { experience: "x".repeat(70_000) }]) expect((await send(v.code, bad)).status, JSON.stringify(bad).slice(0, 60)).toBe(422);
    const [one, two] = [await send(v.code), await send(v.code, { email: "lee@GUEST.test", name: "Somebody Else" })];
    expect([one.status, two.status, one.data === two.data]).toEqual([200, 200, true]);
    const all = [...(await see("nora")).values()], a = all.find((x) => x.kind === "application" && x.record.code === one.data)!, person = all.find((x) => x.kind === "candidate" && x.record.email === "lee@guest.test")!;
    expect([person.record.name, a.record.candidateId, a.record.stage]).toEqual(["Lee Guest", person.record.id, "received"]);
    // What the visitor made has to fit the portal's own checks, or nobody could go on with it.
    const next = moveTo({ vacancies: [v], candidates: [person.record as never], applications: [a.record as never], slots: [], shifts: [], hours: [] }, a.record.id as string, "shortlist", act("nora")), e = { kind: "application", version: a.version, record: (next as Hiring).applications[0] };
    expect([isBusinessInput(e), whyNotSaved("application", a.record, e.record, id.nora), (await save("nora", [e])).status]).toEqual([true, "", 200]);
    expect((await see("pia")).has(a.id)).toBe(false);
  });

  it("keeps the conversation of a visitor for the team, and only for who has its key", async () => {
    const secret = "A".repeat(43), other = "B".repeat(43), answer = { text: "Doors open at ten.", source: { id: "f1", title: "Doors", version: 1 }, topic: "" };
    const write = (k: string, said: string, more: object = answer, place = "dune") => rest("rpc/visitor_writes", VISITOR, "POST", { key: k, place, page: "Dune Night, version 1", said, answer: more });
    const talk = async (k: string) => (await must("rpc/visitor_talk", VISITOR, "POST", { key: k })) as { people: boolean; lines: { from: string; text: string }[] } | null;
    expect((await write(secret, "When do the doors open?")).status).toBeLessThan(300);
    expect([(await talk(secret))!.lines.map((l) => l.from), await talk(other)]).toEqual([["guest", "assistant"], null]);
    expect([(await write("short", "Hi")).status, (await write(secret, " ")).status, (await write(other, "Hi", answer, "nowhere")).status]).toEqual([422, 422, 422]);
    await write(secret, "I want a refund", { text: "A person answers.", source: null, topic: "Refund" });
    const c = [...(await see("nora")).values()].find((x) => x.kind === "conversation" && JSON.stringify(x.record).includes("I want a refund"))!;
    expect(c.record).toMatchObject({ scope: "dune", people: true, topic: "Refund", guest: "Website visitor" });
    const reply = { ...c.record, ownerId: id.nora, lines: [...c.record.lines as object[], { from: "staff", text: "Write to us with your order.", source: null, ...act("nora") }] };
    expect([isBusinessInput({ kind: "conversation", version: c.version, record: reply }), whyNotSaved("conversation", c.record, reply, id.nora)]).toEqual([true, ""]);
    expect((await save("nora", [{ kind: "conversation", version: c.version, record: reply }])).status).toBe(200);
    const seen = JSON.stringify(await talk(secret));
    expect([seen.includes("Write to us with your order."), seen.includes(id.nora)]).toEqual([true, false]);
    // Once a person has it, the assistant stays out of it.
    await write(secret, "When do the doors open?");
    expect((await talk(secret))!.lines.map((l) => l.from)).toEqual(["guest", "assistant", "guest", "assistant", "staff", "guest"]);
  });

  it("answers visitors only from facts that are public, and gives them nothing else", async () => {
    const fact = (own: string, more: object) => ({ kind: "knowledge", id: own, scope_id: "dune", data: { id: own, scope: "dune", access: "public", rights: "cleared", owner: "Nora", source: "Mail", reviewBy: null, title: own, text: "Draft words", version: 2, released: { title: own, text: "Open words", version: 1 }, ...more } });
    await must("records", SERVICE, "POST", [fact("wf-open", {}), fact("wf-staff", { access: "staff" }), fact("wf-hold", { rights: "hold" }), fact("wf-new", { released: null })]);
    const facts = (await must("rpc/public_facts", VISITOR, "POST")) as { id: string }[], mine = facts.filter((f) => f.id.startsWith("wf-"));
    expect(mine.map((f) => f.id)).not.toEqual(expect.arrayContaining(["wf-staff"]));
    expect([mine.some((f) => f.id === "wf-new"), mine.some((f) => f.id === "wf-hold"), JSON.stringify(facts).includes("Draft words"), JSON.stringify(facts).includes("Nora")]).toEqual([false, false, false, false]);
    for (const [path, method] of [["business_records?limit=1", "GET"], ["records?limit=1", "GET"], ["record_changes?limit=1", "GET"], ["visitor_talks", "GET"], ["people?limit=1", "GET"], ["rpc/my_business", "POST"], ["rpc/save_business", "POST"]] as const) {
      const r = await rest(path, VISITOR, method, method === "POST" ? {} : undefined);
      expect(r.status >= 400 || (Array.isArray(r.data) && !r.data.length), path).toBe(true);
    }
    expect((await rest("visitor_talks", key.nora, "GET")).status).toBeGreaterThanOrEqual(400);
    for (const who of ["otto", "pia"]) await must(`grants?person_id=eq.${id[who]}`, SERVICE, "DELETE");
  });
});
