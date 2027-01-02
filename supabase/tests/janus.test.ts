/** Conversations with Janus, its passes and what it prepares, against the real database. */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), BAY = "bay-janus", COVE = "cove-janus";
async function call(base: string, path: string, key: string, body?: unknown, method = body ? "POST" : "GET", more: Record<string, string> = {}) {
  const r = await fetch(`${base}/${path}`, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), "Content-Type": "application/json", Prefer: "return=representation", ...more }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}
const rest = (path: string, key: string, body?: unknown, method?: string, more?: Record<string, string>) => call(REST_URL, path, key, body, method, more);
async function must(path: string, key: string, body?: unknown, method?: string) {
  const r = await rest(path, key, body, method);
  if (r.status >= 300) throw new Error(`${path}: ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}
const said = (r: { status: number; data: { message?: string } | null }) => (r.status < 300 ? "" : `${r.status} ${r.data?.message}`);
const id: Record<string, string> = {}, key: Record<string, string> = {}, password = randomUUID();
const newHash = () => createHash("sha256").update(randomBytes(32)).digest("hex");
const withPass = (hash: string, path: string, body?: unknown, method?: string) => rest(path, OUTSIDE, body, method, { "x-agent-key": hash });
async function ask(who: string, talk: string = randomUUID(), more: object = {}) {
  const turn = randomUUID(), hash = newHash(), r = await rest("rpc/janus_ask", key[who], { talk, turn, message: "What is late?", hash, seconds: 300, ...more });
  return { talk, turn, hash, r };
}
const end = (turn: string, more: object = {}) => rest("rpc/janus_ended", OUTSIDE, { turn, new_state: "answered", said: "Nothing.", why: "", used_model: "pretend", used: 1000, read_records: [{ title: "Tasks", href: "/projects-tasks" }], ...more });
const setJanus = (who: string, turn_on: boolean, most = 20_000_000) => rest("rpc/set_janus", key[who], { turn_on, most });
const task = (x: string, more: object = {}) => ({ work_id: x, work_scope: BAY, work_kind: "task", work_project: null, work_title: "Call", work_status: "backlog", work_due: null, work_owner: null, new_details: { department: "Production", priority: "Normal", brief: "", links: [] }, seen_version: 0, ...more });

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: BAY, name: "Bay" }, { id: COVE, name: "Cove" }]);
  // Ada is an administrator, Kai runs the bay and the company, Eva is creative in the bay.
  for (const name of ["ada", "kai", "eva"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@janus.test`, is_admin: name === "ada" }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@janus.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@janus.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [{ person_id: id.kai, scope_id: BAY, preset_id: "full" }, { person_id: id.kai, scope_id: "company", preset_id: "full" }, { person_id: id.kai, scope_id: COVE, preset_id: "full" }, { person_id: id.eva, scope_id: BAY, preset_id: "creative" }]);
  await must("rpc/save_work", key.kai, task("wk-janus-bay", { work_title: "Bay doors" })); await must("rpc/save_work", key.kai, task("wk-janus-cove", { work_scope: COVE, work_title: "Cove doors" }));
});
afterAll(async () => { await must("janus_settings?only_one=eq.true", SERVICE, { is_on: false, month_tokens: 20_000_000 }, "PATCH"); await must("work?id=like.wk-janus*", SERVICE, undefined, "DELETE"); await must(`memberships?person_id=in.(${Object.values(id)})`, SERVICE, undefined, "DELETE"); });

it("is off until somebody who runs the company switches it on", async () => {
  expect(said((await ask("kai")).r)).toBe("422 Janus is switched off.");
  expect([said(await setJanus("eva", true)), (await setJanus("kai", true, 5)).status, (await rest("rpc/set_janus", ANON, { turn_on: true, most: 1_000_000 })).status]).toEqual(["403 Only administrators and people with full access to the company can change this.", 422, 401]);
  expect(said(await setJanus("kai", true))).toBe("");
  expect(await must("rpc/janus_state", key.eva, {})).toMatchObject({ on: true, monthTokens: 20_000_000 });
  expect((await must("access_changes?table_name=eq.janus_settings&select=after", key.ada))[0].after).toMatchObject({ is_on: true });
});

it("keeps a conversation private, also from administrators, and counts what was used", async () => {
  const a = await ask("eva", undefined, { message: "  What is\n late this week? " });
  expect(a.r.data).toEqual({ session: null, changes: [] });
  expect(said((await ask("eva", a.talk)).r)).toMatch(/^409 Janus is still answering/);
  expect(said((await ask("kai", a.talk)).r)).toBe("404 This conversation is no longer here.");
  await must("rpc/janus_started", OUTSIDE, { hash: a.hash, run: "run_1", session: "s-1" });
  expect((await end(a.turn)).data).toBe(true);
  // A second end changes nothing and counts nothing.
  expect((await end(a.turn, { said: "Other", used: 9 })).data).toBe(false);
  expect(await must("janus_talks?select=title", key.eva)).toEqual([{ title: "What is late this week?" }]);
  expect(await must("janus_turns?select=state,answer,tokens,model,run_id,sources", key.eva)).toEqual([{ state: "answered", answer: "Nothing.", tokens: 1000, model: "pretend", run_id: "run_1", sources: [{ title: "Tasks", href: "/projects-tasks" }] }]);
  for (const t of ["janus_talks", "janus_turns?select=id", "janus_proposals"]) expect([await must(t, key.ada), await must(t, key.kai), (await rest(t, ANON)).status], t).toEqual([[], [], 401]);
  expect((await rest("janus_turns?select=pass_hash", key.eva)).status).toBe(403);
  expect([(await must("janus_usage", key.eva)).length, (await must("janus_usage?select=tokens", key.kai))]).toEqual([1, [{ tokens: 1000 }]]);
  // Nobody writes these tables, and an answer comes only from the server.
  expect([(await rest("janus_turns", key.eva, { id: randomUUID() })).status, (await rest("rpc/janus_ended", key.eva, { turn: a.turn, new_state: "answered", said: "", why: "", used_model: "", used: 0, read_records: [] })).status]).toEqual([403, 403]);
  expect((await ask("eva", a.talk)).r.data).toMatchObject({ session: "s-1" });
  expect((await rest("rpc/janus_forget", key.kai, { talk: a.talk })).status).toBe(404);
  expect(await must("rpc/janus_forget", key.eva, { talk: a.talk })).toBe("s-1");
  // Deleting gives nothing back.
  expect([await must("janus_turns?select=id", key.eva), (await must("janus_usage?select=tokens,messages", key.eva))]).toEqual([[], [{ tokens: 1000, messages: 2 }]]);
});

it("lets Janus read as the person who asks, while it answers and no longer", async () => {
  const a = await ask("eva");
  expect((await rest("rpc/janus_enter", OUTSIDE, { hash: a.hash })).data).toMatchObject({ turn: a.turn, me: { id: id.eva, name: "eva" } });
  expect((await rest("rpc/janus_enter", key.kai, { hash: a.hash })).status).toBe(403);
  expect((await withPass(a.hash, "work?id=like.wk-janus*&select=title")).data).toEqual([{ title: "Bay doors" }]);
  // It changes nothing, and it reaches only what agents reach.
  expect((await withPass(a.hash, "rpc/save_work", task("wk-janus-new"))).status).toBeGreaterThanOrEqual(400);
  for (const path of ["janus_talks", "janus_turns", "people", "chat_messages", "access_changes"]) expect((await withPass(a.hash, path)).status, path).toBe(403);
  for (const [path, body] of [["janus_take", { proposal: randomUUID() }], ["set_janus", { turn_on: true, most: 1_000_000 }], ["janus_ask", { talk: randomUUID(), turn: randomUUID(), message: "x", hash: newHash(), seconds: 300 }]] as const) expect(said(await withPass(a.hash, `rpc/${path}`, body)), path).toBe("403 Agents cannot do this.");
  // A list for a person to approve is the one thing it may leave.
  expect(said(await withPass(a.hash, "rpc/propose_import", { of_kind: "task", place: BAY, from_source: "janus", new_rows: [{ key: "1", values: { title: "x" } }] }))).toBe("");
  await must("imports?source=eq.janus", SERVICE, undefined, "DELETE");
  await end(a.turn);
  expect([(await withPass(a.hash, "work")).status, (await rest("rpc/janus_enter", OUTSIDE, { hash: a.hash })).status]).toEqual([401, 401]);
  const b = await ask("eva");
  await must(`people?id=eq.${id.eva}`, SERVICE, { active: false }, "PATCH");
  expect((await withPass(b.hash, "work")).status).toBe(401);
  await must(`people?id=eq.${id.eva}`, SERVICE, { active: true }, "PATCH");
  await must("rpc/set_janus", key.kai, { turn_on: false, most: 20_000_000 });
  expect((await withPass(b.hash, "work")).status).toBe(401);
  await must("rpc/set_janus", key.kai, { turn_on: true, most: 20_000_000 });
  expect((await withPass(b.hash, "work")).status).toBe(200);
  await end(b.turn);
});

it("saves what Janus prepared once, and only when the person says so", async () => {
  const a = await ask("kai"), newId = randomUUID(), propose = (hash: string, tool_args: object) => rest("rpc/janus_propose", OUTSIDE, { hash, tool_name: "save_task", tool_args, shown: { title: "Add the task", lines: [], href: "" } });
  expect((await propose(newHash(), { new_id: newId })).status).toBe(401);
  expect((await propose(a.hash, { new_id: newId, title: "Call" })).data).toBe(newId);
  const other = (await propose(a.hash, { new_id: randomUUID() })).data;
  await end(a.turn);
  expect((await rest("rpc/janus_take", key.eva, { proposal: newId })).status).toBe(404);
  expect((await rest("rpc/janus_decided", key.kai, { proposal: newId, new_state: "applied", why: "" })).status).toBe(409);
  const both = await Promise.all([1, 2].map(() => rest("rpc/janus_take", key.kai, { proposal: newId })));
  expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
  // The history names Janus beside the person, and the rules for agents count as well.
  const save = (body: object) => rest("rpc/save_work", key.kai, body, "POST", { "x-with-janus": "1" });
  expect(said(await save(task(`wk-janus-${newId}`)))).toBe("");
  expect((await must("rpc/work_history", key.kai, { on_work: `wk-janus-${newId}` })).map((x: { who: string }) => x.who)).toEqual(["kai with Janus"]);
  expect((await rest("rpc/janus_take", key.kai, { proposal: other }, "POST", { "x-with-janus": "1" })).status).toBe(403);
  await must("rpc/janus_decided", key.kai, { proposal: newId, new_state: "applied", why: "" }); await must("rpc/janus_decided", key.kai, { proposal: other, new_state: "dropped", why: "" });
  expect((await rest("rpc/janus_take", key.kai, { proposal: other })).status).toBe(409);
  // With the next message Janus hears what became of them.
  const next = await ask("kai", a.talk);
  expect(next.r.data.changes.map((x: { state: string }) => x.state)).toEqual(["applied", "dropped"]);
  await end(next.turn);
});

it("stops everybody when the month is used up", async () => {
  const a = await ask("kai");
  await must("rpc/set_janus", key.kai, { turn_on: true, most: 100_000 });
  await end(a.turn, { used: 200_000 });
  expect(said((await ask("eva")).r)).toMatch(/^429 The limit for this month is used up/);
  await must("rpc/set_janus", key.kai, { turn_on: true, most: 20_000_000 });
  const b = await ask("eva");
  expect(said(b.r)).toBe("");
  // An answer that never came does not block the conversation for good.
  await must(`janus_turns?id=eq.${b.turn}`, SERVICE, { pass_until: "2026-01-01T00:00:00Z" }, "PATCH");
  expect(said((await ask("eva", b.talk)).r)).toBe("");
  expect((await must(`janus_turns?id=eq.${b.turn}&select=state`, key.eva))).toEqual([{ state: "failed" }]);
});
