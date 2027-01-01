/** Lists from files against the real database: who may propose, see and approve them. */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), BAY = "bay-imports", COVE = "cove-imports";
async function call(base: string, path: string, key: string, body?: unknown, method = body ? "POST" : "GET", more: Record<string, string> = {}) {
  const r = await fetch(`${base}/${path}`, { method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation", ...more }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text();
  return { status: r.status, data: t ? JSON.parse(t) : null };
}
const rest = (path: string, key: string, body?: unknown, method?: string) => call(REST_URL, path, key, body, method);
async function must(path: string, key: string, body?: unknown, method?: string) {
  const r = await rest(path, key, body, method);
  if (r.status >= 300) throw new Error(`${path}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
const said = (r: { status: number; data: { message?: string } | null }) => (r.status < 300 ? "" : `${r.status} ${r.data?.message}`);
const id: Record<string, string> = {}, key: Record<string, string> = {}, password = randomUUID(), hash = (s: string) => createHash("sha256").update(s).digest("hex"), janus = hash(randomBytes(32).toString("hex")), reader = hash(randomBytes(32).toString("hex"));
const agent = (k: string, path: string, body?: unknown) => call(REST_URL, path, OUTSIDE, body, undefined, { "x-agent-key": k });
const rows = [{ key: "1", where: "Row 2", values: { name: "Bay Tents" } }];
const propose = { of_kind: "supplier", place: "company", from_source: "File", new_rows: rows };
const vendor = (x: string, name: string) => ({ kind: "vendor", version: 0, record: { id: x, name, category: "Other", contact: "", email: "", city: "", documents: [] } });
const approve = (target: string, more: object = {}) => ({ target, entries: [vendor("vmzzzaa", "Bay Tents")], tasks: [], links: [{ key: "1", recordId: "vmzzzaa", values: { name: "Bay Tents" } }], new_counts: { added: 1 }, ...more });

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: BAY, name: "Bay" }, { id: COVE, name: "Cove" }]);
  for (const name of ["ada", "kai"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@imports.test`, is_admin: name === "ada" }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@imports.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@imports.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [BAY, "company"].map((scope_id) => ({ person_id: id.kai, scope_id, preset_id: "full" })));
  await must("rpc/make_agent_key", key.kai, { key_name: "Janus", changes: true, days: 7, hash: janus });
  await must("rpc/make_agent_key", key.kai, { key_name: "Reader", changes: false, days: 7, hash: reader });
});

it("lets an agent propose, and only the person behind it see and approve", async () => {
  expect((await agent(reader, "rpc/propose_import", propose)).status).toBeGreaterThanOrEqual(400);
  expect((await rest("rpc/propose_import", ANON, propose)).status).toBeGreaterThanOrEqual(400);
  expect(said(await agent(janus, "rpc/propose_import", { ...propose, place: COVE }))).toMatch(/^403/);
  const first = (await agent(janus, "rpc/propose_import", propose)).data as string, second = (await agent(janus, "rpc/propose_import", propose)).data as string;
  // The same file again replaces the list that waits.
  expect((await must("imports?select=id,agent", key.kai))).toEqual([{ id: second, agent: "Janus" }]);
  expect(first).not.toBe(second);
  expect(await must("imports?select=id", key.ada)).toEqual([]);
  expect([said(await agent(janus, "rpc/approve_import", approve(second))), said(await agent(janus, "rpc/decline_import", { target: second }))]).toEqual(["403 Agents cannot do this.", "403 Agents cannot do this."]);
  expect(said(await rest("rpc/approve_import", key.ada, approve(second)))).toMatch(/^404/);
  expect((await rest("imports", key.kai, { person_id: id.kai, kind: "supplier", scope_id: BAY, source: "x", rows })).status).toBe(403);
  expect((await rest(`imports?id=eq.${second}`, key.kai, { approved: true }, "PATCH")).status).toBe(403);

  // Nothing else can come in with it, and all rows or none are saved.
  const open = [{ entries: [{ ...vendor("vmzzzaa", "x"), kind: "payment" }] }, { links: [{ key: "other", recordId: "vmzzzaa", values: {} }] }, { tasks: [{ id: "x" }] }, { entries: [vendor("vmzzzaa", "Bay Tents"), { ...vendor("vmzzzab", "Two"), version: 4 }] }];
  for (const more of open) expect((await rest("rpc/approve_import", key.kai, approve(second, more))).status).toBeGreaterThanOrEqual(400);
  expect(await must("rpc/my_business", key.kai, { only_these: ["vendor:vmzzzaa"] })).toEqual([]);
  expect(said(await rest("rpc/approve_import", key.kai, approve(second)))).toBe("");
  expect(said(await rest("rpc/approve_import", key.kai, approve(second)))).toBe("422 This list was already decided.");
  expect(said(await rest("rpc/decline_import", key.kai, { target: second }))).toMatch(/already decided/);
  expect(await must("rpc/my_business", key.kai, { only_these: ["vendor:vmzzzaa"] })).toMatchObject([{ version: 1 }]);
  expect([await must("import_links?select=row_key,record_id", key.kai), await must("import_links?select=row_key", key.ada)]).toEqual([[{ row_key: "1", record_id: "vmzzzaa" }], []]);
  expect((await agent(janus, "imports?select=approved,counts")).data).toEqual([{ approved: true, counts: { added: 1 } }]);
});
it("saves with the rights of the person, also when those changed since", async () => {
  const list = (await agent(janus, "rpc/propose_import", { ...propose, from_source: "Other" })).data as string;
  await must(`memberships?person_id=eq.${id.kai}`, SERVICE, undefined, "DELETE");
  expect((await rest("rpc/approve_import", key.kai, approve(list, { entries: [vendor("vmzzzac", "Later")] }))).status).toBe(403);
  expect(await must("business_records?id=eq.vmzzzac&select=id", SERVICE)).toEqual([]);
  expect(said(await rest("rpc/decline_import", key.kai, { target: list }))).toBe("");
  await must("business_records?id=eq.vmzzzaa", SERVICE, undefined, "DELETE");
});
