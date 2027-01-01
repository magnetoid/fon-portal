/** Reports, links to a page, password links and agents against the real database. */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), BAY = "bay-agents", COVE = "cove-agents";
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
const secret = () => { const s = randomBytes(32).toString("base64url"); return { s, hash: createHash("sha256").update(s).digest("hex") }; };
const said = (r: { status: number; data: { message?: string } | null }) => (r.status < 300 ? "" : `${r.status} ${r.data?.message}`);
const enter = (who: string, pass = password) => call(AUTH_URL, "token?grant_type=password", "", { email: `${who}@agents.test`, password: pass });

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: BAY, name: "Bay" }, { id: COVE, name: "Cove" }]);
  // Ada is an administrator, Kai runs the bay, Eva is creative there, Lou is new.
  for (const name of ["ada", "kai", "eva", "lou"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@agents.test`, is_admin: name === "ada" }))[0].id;
    if (name === "lou") continue;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@agents.test`, password, email_confirm: true });
    key[name] = (await enter(name)).data.access_token;
  }
  await must("memberships", SERVICE, [{ person_id: id.kai, scope_id: BAY, preset_id: "full" }, { person_id: id.kai, scope_id: "company", preset_id: "full" }, { person_id: id.eva, scope_id: BAY, preset_id: "creative" }]);
  await must("grants", SERVICE, [{ scope_id: BAY, person_id: id.eva, function_name: "Dashboards & reporting", right: "read", allowed: true }, { scope_id: BAY, person_id: id.eva, function_name: "Dashboards & reporting", right: "edit", allowed: true },
    { scope_id: BAY, person_id: id.eva, function_name: "Ticket sales", right: "read", allowed: true }]);
});
afterAll(async () => { await must(`memberships?person_id=in.(${Object.values(id)})`, SERVICE, undefined, "DELETE"); });

/* ---------- Reports ---------- */

const report = (who: string, kind: string, record_id: string, new_data: object, seen_version = 0, place = BAY) => rest("rpc/save_report", key[who], { record_kind: kind, record_id, place, new_data, seen_version });
const reports = async (who: string) => (await must("rpc/my_reports", key[who], {})) as { id: string; version: number; data: Record<string, unknown> }[];
const figure = (x: string, value: number) => ({ id: x, state: "ok", value, records: [{ id: "r" }], notes: [], goal: null, asOf: "" });
const made = (more: object = {}) => ({ n: 9, note: "", replaces: "", values: [figure("sold", 7), figure("ticket-income", 900)], looks: [], by: "somebody", at: "then", ...more });

it("keeps a report as it was, numbers it, and hides amounts from people without the right", async () => {
  expect(said(await report("kai", "report", "rmzzzaa", made()))).toBe("");
  const mine = (await reports("kai"))[0].data, evas = (await reports("eva"))[0].data;
  expect(mine).toMatchObject({ n: 1, by: id.kai, values: [{ value: 7 }, { value: 900 }] });
  expect(evas).toMatchObject({ values: [{ value: 7 }, { value: null, state: "hidden", records: [] }] });
  expect(JSON.stringify(evas)).not.toContain("900");
  expect(said(await report("kai", "report", "rmzzzaa", made({ note: "x" }), 1))).toMatch(/^422 What was saved/);
  expect(said(await report("kai", "report", "rmzzzab", made({ replaces: "rmzzzaa" })))).toMatch(/^422 Say what/);
  // Eva cannot write down an amount that she may not read.
  expect(said(await report("eva", "report", "rmzzzac", made({ replaces: "rmzzzaa", note: "Late orders" })))).toBe("");
  expect((await reports("kai"))[1].data).toMatchObject({ n: 2, values: [{ value: 7 }, { state: "hidden" }] });
  expect(said(await report("kai", "report", "rmzzzad", made({ replaces: "rmzzzaa", note: "Again" })))).toMatch(/already replaced/);
  expect([(await reports("ada")).length, (await rest("report_records", key.kai)).status, said(await report("eva", "report", "rmzzzae", made(), 0, COVE))]).toEqual([2, 403, "403 You do not have access to this."]);
});
it("makes one task for a difference, and lets only somebody who may approve accept it", async () => {
  const k = `${BAY}|metric|sold`, look = `l-${k.replaceAll("|", "-")}-1`, data = { key: k, title: "Fewer", evidence: "", severity: "high", ownerId: id.eva, due: "2027-02-01", taskId: `look-${look}`, seen: [], closed: null };
  expect(said(await report("eva", "look", look, data))).toBe("");
  expect(said(await report("kai", "look", `${look}-2`, { ...data, taskId: `look-${look}-2` }))).toMatch(/already follows/);
  const now = async () => (await reports("kai")).find((x) => x.id === `look:${look}`)!;
  expect(said(await report("eva", "look", look, { ...(await now()).data, closed: { how: "accepted", text: "Fine", evidence: "" } }, 1))).toMatch(/^403/);
  // Nobody can say for somebody else that they saw it.
  expect(said(await report("kai", "look", look, { ...(await now()).data, seen: [{ by: id.eva, at: "x" }, { by: id.kai, at: "x" }] }, 1))).toBe("");
  expect((await now()).data.seen).toEqual([expect.objectContaining({ by: id.kai })]);
  expect(said(await report("kai", "look", look, { ...(await now()).data, closed: { how: "accepted", text: "Fine", evidence: "" } }, 2))).toBe("");
  const money = `${BAY}|metric|ticket-income`;
  expect(said(await report("eva", "look", `l-${money.replaceAll("|", "-")}-1`, { ...data, key: money, taskId: `look-l-${money.replaceAll("|", "-")}-1` }))).toMatch(/^403 You do not have access to this figure/);
});

/* ---------- A link to a page ---------- */

const text = (x: string, more: object = {}) => ({ id: x, type: "text", text: x, ...more });
const shareLink = (who: string, more: object = {}) => rest("rpc/save_page_link", key[who], { link_id: "gmzzzaa", on_page: "pg-agents", for_whom: "Venue", used_for: "", may_download: false, last_day: null, n: 1, copy_title: "Doors", copy_blocks: [text("hello")], is_off: false, seen_version: 0, ...more });
it("opens a copy of a page with its address, and closes it at once", async () => {
  await must("rpc/save_page", key.kai, { page_id: "pg-agents", page_scope: BAY, page_title: "Doors", page_module: "", new_blocks: [text("secret draft")], seen_version: 0 });
  expect(said(await shareLink("kai", { copy_blocks: [text("x", { assetId: "amzzzzz" })] }))).toMatch(/Choose what they are used for/);
  expect(said(await shareLink("kai"))).toBe("");
  expect(said(await shareLink("kai", { seen_version: 1, copy_blocks: [text("changed")] }))).toMatch(/new number/);
  const a = secret(), b = secret(), open = (x: { hash: string }) => rest("rpc/outside_link", OUTSIDE, { hash: x.hash });
  expect(said(await rest("rpc/make_page_link", key.kai, { link_id: "gmzzzaa", hash: a.hash }))).toBe("");
  const seen = await open(a);
  expect(seen.data).toMatchObject({ kind: "page", record: { copy: { n: 1, title: "Doors", blocks: [text("hello")] } }, files: [] });
  expect(JSON.stringify(seen.data)).not.toMatch(/secret draft|Venue|key_hash/);
  expect([(await rest("rpc/outside_link", ANON, { hash: a.hash })).status, (await rest("page_links?select=key_hash", key.kai)).status]).toEqual([401, 403]);
  // A new address ends the one before.
  await must("rpc/make_page_link", key.kai, { link_id: "gmzzzaa", hash: b.hash });
  expect([(await open(a)).status >= 400, (await open(b)).status]).toEqual([true, 200]);
  expect(said(await shareLink("kai", { seen_version: 1, is_off: true }))).toBe("");
  expect((await open(b)).status >= 400).toBe(true);
  expect(said(await shareLink("kai", { seen_version: 2, is_off: false }))).toMatch(/switched off/);
  const [line] = await must("page_links?id=eq.gmzzzaa&select=log,revoked", key.kai);
  expect([line.log.map((l: { text: string; by: string }) => [l.text, l.by]), line.revoked.by]).toEqual([[["Link made with version 1", id.kai], ["Switched off", id.kai]], id.kai]);
});

/* ---------- A password link ---------- */

it("lets somebody set a password once, and ends whoever was signed in before", async () => {
  const link = (who: string, target: string, hash: string) => rest("rpc/make_staff_link", key[who], { target, hash }), use = (hash: string, pass: string) => rest("rpc/staff_enter", OUTSIDE, { hash, secret: pass });
  const a = secret(), b = secret(), c = secret(), first = randomUUID(), second = randomUUID();
  expect((await link("kai", id.lou, a.hash)).status).toBe(403);
  await must("rpc/make_staff_link", key.ada, { target: id.lou, hash: a.hash }); await must("rpc/make_staff_link", key.ada, { target: id.lou, hash: b.hash });
  expect([(await use(a.hash, first)).status >= 400, (await rest("rpc/staff_enter", key.ada, { hash: b.hash, secret: first })).status, (await use(b.hash, "short")).status >= 400]).toEqual([true, 403, true]);
  expect(await use(b.hash, first)).toEqual({ status: 200, data: "lou@agents.test" });
  expect((await use(b.hash, second)).status >= 400).toBe(true);
  const old = (await enter("lou", first)).data;
  expect(old.access_token).toBeTruthy();
  await must("rpc/make_staff_link", key.ada, { target: id.lou, hash: c.hash });
  expect((await use(c.hash, second)).status).toBe(200);
  expect([(await enter("lou", first)).status, (await enter("lou", second)).status, (await call(AUTH_URL, "token?grant_type=refresh_token", "", { refresh_token: old.refresh_token })).status]).toEqual([400, 200, 400]);
});

/* ---------- Agents ---------- */

const asAgent = async (hash: string, path: string, body?: unknown, method = body ? "POST" : "GET") => {
  const r = await fetch(`${REST_URL}/${path}`, { method, headers: { Authorization: `Bearer ${OUTSIDE}`, "x-agent-key": hash, "Content-Type": "application/json", Prefer: "return=representation" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); return { status: r.status, data: t ? JSON.parse(t) : null };
};
const work = (x: string, more: object = {}) => ({ work_id: x, work_scope: BAY, work_kind: "task", work_project: null, work_title: "Call", work_status: "backlog", work_due: null, work_owner: null, new_details: { department: "Production", priority: "Normal", brief: "", links: [] }, seen_version: 0, ...more });
it("lets an agent work as the person who made its key, in few places, and never with more", async () => {
  const change = secret(), read = secret(), make = (who: string, hash: string, changes: boolean, days = 30) => rest("rpc/make_agent_key", key[who], { key_name: changes ? "Janus" : "Reader", changes, days, hash });
  expect((await make("eva", change.hash, true)).status).toBe(403);
  expect([said(await make("kai", change.hash, true)), said(await make("kai", read.hash, false)), said(await make("kai", secret().hash, true, 9999))]).toEqual(["", "", "422 This cannot be saved."]);
  expect(await rest("rpc/agent_enter", OUTSIDE, { hash: change.hash })).toMatchObject({ status: 200, data: { name: "Janus", mayChange: true, me: { id: id.kai } } });
  expect([(await rest("rpc/agent_enter", key.kai, { hash: change.hash })).status, (await rest("rpc/agent_of", ANON, { hash: change.hash })).status]).toEqual([403, 401]);
  expect(said(await asAgent(change.hash, "rpc/save_work", work("wk-agent")))).toBe("");
  expect((await asAgent(read.hash, "work?id=eq.wk-agent&select=title")).data).toEqual([{ title: "Call" }]);
  // The database itself stops a key that only reads, and everything outside the list, also for an administrator.
  expect((await asAgent(read.hash, "rpc/save_work", work("wk-agent", { work_title: "Changed", seen_version: 1 }))).status).toBeGreaterThanOrEqual(400);
  for (const [path, body] of [["remove_page", { page_id: "pg-agents" }], ["make_page_link", { link_id: "gmzzzaa", hash: change.hash }], ["make_agent_key", { key_name: "More", changes: true, days: 7, hash: secret().hash }], ["stop_agent_key", { target: id.kai }], ["make_staff_link", { target: id.eva, hash: secret().hash }], ["my_reports", {}]] as const)
    expect(said(await asAgent(change.hash, `rpc/${path}`, body)), path).toBe("403 Agents cannot do this.");
  expect([(await asAgent(change.hash, "people")).status, (await asAgent(change.hash, "chat_messages")).status]).toEqual([403, 403]);
  expect((await must("work?id=eq.wk-agent&select=title,version", key.kai))).toEqual([{ title: "Call", version: 1 }]);
  // The header does nothing for anybody else.
  const r = await fetch(`${REST_URL}/work`, { headers: { Authorization: `Bearer ${ANON}`, "x-agent-key": change.hash } });
  expect(r.status).toBe(401);
  // The history names both.
  expect((await must("rpc/work_history", key.kai, { on_work: "wk-agent" })).map((x: { who: string }) => x.who)).toEqual(["kai with Janus"]);
});
it("cannot approve, and is out as soon as its key or its person is", async () => {
  const k = secret(), other = secret();
  await must("memberships", SERVICE, { person_id: id.eva, scope_id: "company", preset_id: "full" });
  await must("rpc/make_agent_key", key.kai, { key_name: "Janus", changes: true, days: 7, hash: k.hash }); await must("rpc/make_agent_key", key.eva, { key_name: "Eva's", changes: false, days: 7, hash: other.hash });
  const at = "2026-12-30T10:00:00.000Z", version = { n: 1, link: "https://fon.test/a.jpg", filename: "a.jpg", preview: "", change: "", use: { channels: ["Website"], territory: "", from: null, until: null }, reviewerId: "", review: null, notes: [], by: id.kai, at };
  const file = { id: "amzzzba", name: "Poster", kind: "image", folderId: "", scope: BAY, ownerId: id.kai, credit: "", description: "", tags: [], versions: [version], blocked: null, log: [] };
  const entry = (v: number, record: object) => ({ entries: [{ kind: "mediafile", version: v, record }] });
  expect(said(await asAgent(k.hash, "rpc/save_business", entry(0, file)))).toBe("");
  const approved = entry(1, { ...file, versions: [{ ...version, review: { answer: "approved", note: "", by: id.kai, at } }] });
  expect((await asAgent(k.hash, "rpc/save_business", approved)).status).toBe(403);
  expect(said(await rest("rpc/save_business", key.kai, approved))).toBe("");
  const mine = await must("agent_keys?select=id,name,ended_at&name=neq.Reader&order=made_at.desc", key.kai) as { id: string; name: string }[];
  expect([mine.some((x) => x.name === "Eva's"), (await must("agent_keys?select=name&name=eq.Eva's", key.ada)).length, (await rest("agent_keys?select=key_hash", key.kai)).status]).toEqual([false, 1, 403]);
  expect((await rest("rpc/stop_agent_key", key.eva, { target: mine[0].id })).status).toBe(403);
  expect(said(await rest("rpc/stop_agent_key", key.kai, { target: mine[0].id }))).toBe("");
  expect((await asAgent(k.hash, "work")).status).toBe(401);
  expect((await asAgent(other.hash, "work")).status).toBe(200);
  await must(`people?id=eq.${id.eva}`, SERVICE, { active: false }, "PATCH");
  expect((await asAgent(other.hash, "work")).status).toBe(401);
  await must(`people?id=eq.${id.eva}`, SERVICE, { active: true }, "PATCH");
  await must("business_records?id=eq.amzzzba", SERVICE, undefined, "DELETE"); await must("work?id=eq.wk-agent", SERVICE, undefined, "DELETE");
});
