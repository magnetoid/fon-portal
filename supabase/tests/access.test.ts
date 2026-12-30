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
