/** The last day of access to an event, against the real database: what closes, when, and what stays. */
import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), BAY = "bay-ends", COVE = "cove-ends";
async function call(base: string, path: string, key: string, body?: unknown, method = body ? "POST" : "GET") {
  const r = await fetch(`${base}/${path}`, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json", Prefer: "return=representation" }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}
const rest = (path: string, key: string, body?: unknown, method?: string) => call(REST_URL, path, key, body, method);
async function must(path: string, key: string, body?: unknown, method?: string) {
  const r = await rest(path, key, body, method);
  if (r.status >= 300) throw new Error(`${path}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
const id: Record<string, string> = {}, key: Record<string, string> = {}, password = randomUUID();
/** As the day at FoN, so the test also works around midnight. */
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
const save = (who: string, seen_version: number, places: object, ends?: object) => rest("rpc/save_person", key[who], { target: id.cleo, new_email: "cleo@ends.test", new_name: "cleo", new_title: "", new_team: "", new_admin: false, new_active: true, places, seen_version, ...(ends ? { ends } : {}) });
const end = (who: string, scope: string, ends_on: string | null) => must(`memberships?person_id=eq.${id[who]}&scope_id=eq.${scope}`, SERVICE, { ends_on }, "PATCH");
const task = (who: string, work_id: string, work_scope: string, owner: string | null, seen_version = 0) => rest("rpc/save_work", key[who], { work_id, work_scope, work_kind: "task", work_project: null, work_title: "Look", work_status: "backlog", work_due: null, work_owner: owner, new_details: {}, seen_version });
const sees = async (who: string) => ((await must("work?select=id&order=id", key[who])) as { id: string }[]).map((x) => x.id).filter((x) => x.startsWith("ends-"));
const rights = async (who: string) => [...new Set(((await must("rpc/my_access", key[who], {})) as { scope_id: string }[]).map((x) => x.scope_id))].sort();

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: BAY, name: "Bay" }, { id: COVE, name: "Cove" }]);
  for (const name of ["ada", "cleo", "dan"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@ends.test`, is_admin: name === "ada" }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@ends.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@ends.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [BAY, COVE].map((scope_id) => ({ person_id: id.dan, scope_id, preset_id: "full" })));
  for (const scope of [BAY, COVE]) expect((await task("ada", `ends-${scope}`, scope, null)).status).toBe(200);
});

it("keeps a last day for one place, and refuses one that has passed", async () => {
  expect((await save("dan", 1, { [BAY]: "full" }, { [BAY]: day(3) })).status).toBe(403);
  expect((await save("ada", 1, { [BAY]: "full", [COVE]: "creative" }, { [BAY]: day(-1) })).status).toBe(422);
  expect((await save("ada", 1, { [BAY]: "full", [COVE]: "creative" }, { [BAY]: day(0), nowhere: day(-9) })).data).toBe(2);
  const own = async () => Object.fromEntries(((await must(`memberships?person_id=eq.${id.cleo}`, SERVICE)) as { scope_id: string; ends_on: string | null }[]).map((m) => [m.scope_id, m.ends_on]));
  expect(await own()).toEqual({ [BAY]: day(0), [COVE]: null });
  // The last day itself still counts.
  expect([await rights("cleo"), await sees("cleo")]).toEqual([[BAY, COVE], [`ends-${BAY}`, `ends-${COVE}`]]);
  // Other changes do not have to choose a new day when the old one has passed meanwhile.
  await end("cleo", BAY, day(-1));
  expect((await save("ada", 2, { [BAY]: "full", [COVE]: "full" }, { [BAY]: day(-1) })).data).toBe(3);
  expect(await own()).toEqual({ [BAY]: day(-1), [COVE]: null });
});

it("closes that event everywhere, and leaves the other one open", async () => {
  const file = (await must("rpc/start_file", key.dan, { name: "a.pdf", size: 3 })).id;
  await must("rpc/finish_file", key.dan, { file, kind: "application/pdf", hash: "a".repeat(64) });
  await must("file_uses", SERVICE, { file_id: file, place: "work", record_id: `ends-${BAY}` });
  const opens = async () => (await rest("rpc/open_file", key.cleo, { file })).status;
  await end("cleo", BAY, null);
  expect([await rights("cleo"), await opens()]).toEqual([[BAY, COVE], 200]);
  await end("cleo", BAY, day(-1));
  expect([await rights("cleo"), await sees("cleo"), await opens()]).toEqual([[COVE], [`ends-${COVE}`], 404]);
  expect((await must("scopes?select=id", key.cleo) as { id: string }[]).map((s) => s.id)).toEqual([COVE]);
  expect((await must("memberships?select=scope_id", key.cleo) as { scope_id: string }[]).map((s) => s.scope_id)).toEqual([COVE]);
  expect((await must(`memberships?person_id=eq.${id.cleo}&select=scope_id`, key.ada)).length).toBe(2);
  expect([(await task("cleo", "ends-new", BAY, null)).status, (await task("cleo", "ends-new2", COVE, null)).status]).toEqual([403, 200]);
  // Nobody gives them work there either, and their colleagues keep their access.
  expect([(await task("dan", "ends-give", BAY, id.cleo)).status, (await task("dan", "ends-give", COVE, id.cleo)).status, await rights("dan")]).toEqual([422, 200, [BAY, COVE]]);
});

it("lets nobody in whose every place has ended, also not their agent, until a place opens again", async () => {
  const agent = "9".repeat(64), known = () => rest("rpc/agent_of", OUTSIDE, { hash: agent });
  // Making a key needs full access to the company, and using it does not.
  await must("memberships", SERVICE, { person_id: id.cleo, scope_id: "company", preset_id: "full" });
  await must("rpc/make_agent_key", key.cleo, { key_name: "Helper", changes: false, days: 7, hash: agent });
  await must(`memberships?person_id=eq.${id.cleo}&scope_id=eq.company`, SERVICE, undefined, "DELETE");
  expect((await known()).data.name).toBe("Helper");
  await end("cleo", COVE, day(-1));
  expect([await rights("cleo"), await sees("cleo"), await must("people?select=id", key.cleo), (await task("cleo", "ends-late", COVE, null)).status, (await known()).data]).toEqual([[], [], [], 401, null]);
  const names = async () => ((await must("rpc/colleagues", key.dan, {})) as { name: string }[]).map((p) => p.name);
  expect([(await names()).includes("cleo"), (await must(`work?id=eq.ends-give&select=owner_id`, SERVICE))[0].owner_id]).toEqual([false, id.cleo]);
  // An administrator has no last day.
  await must("memberships", SERVICE, { person_id: id.ada, scope_id: BAY, preset_id: "full", ends_on: day(-1) });
  expect((await rights("ada")).includes(COVE)).toBe(true);
  await end("cleo", COVE, day(1));
  expect([await rights("cleo"), (await names()).includes("cleo"), (await known()).data.name]).toEqual([[COVE], true, "Helper"]);
});
