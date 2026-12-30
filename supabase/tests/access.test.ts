/** Signs in as real people through Supabase and checks what each of them can reach. */
import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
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

describe("what people can reach", () => {
  it("shows only your events and your own record", async () => {
    expect((await must("scopes?select=id&order=id", key.ana, "GET"))).toEqual([{ id: "club" }, { id: "lisbon" }]);
    expect((await must("scopes?select=id", key.ben, "GET"))).toEqual([{ id: "club" }]);
    expect((await must("people?select=name", key.ana, "GET"))).toEqual([{ name: "ana" }]);
    expect((await must("memberships?select=person_id", key.ben, "GET"))).toEqual([{ person_id: id.ben }]);
    expect((await must("people?select=name", key.boss, "GET")).length).toBe(3);
  });

  it("tells staff the names of colleagues, and nothing more", async () => {
    expect(await must("rpc/colleagues", key.ana, "POST")).toEqual(["ana", "ben", "boss"].map((name) => ({ id: id[name], name })));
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
