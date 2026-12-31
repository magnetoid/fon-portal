/** Uploaded files against the real database: a file follows the records that have its address, and nothing else opens it. */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), DOCK = "dock-files", MOOR = "moor-files", HASH = "a".repeat(64);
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
const address = (file: string) => `https://fon.test/files/${file}/paper.pdf`;
async function made(who: string, size = 10): Promise<string> {
  const f = (await must("rpc/start_file", key[who], { name: "paper.pdf", size })).id;
  await must("rpc/finish_file", key[who], { file: f, kind: "application/pdf", hash: HASH });
  return f;
}
const opens = async (who: string, file: string) => (await rest("rpc/open_file", key[who], { file })).status;
const task = (who: string, work_id: string, scope: string, links: string[], seen = 0) => rest("rpc/save_work", key[who], { work_id, work_scope: scope, work_kind: "task", work_project: null, work_title: "Look at the paper", work_status: "backlog", work_due: null, work_owner: null, new_details: { links }, seen_version: seen });

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: DOCK, name: "Dock" }, { id: MOOR, name: "Moor" }]);
  // Ida runs the dock and Jon the moor. Rui is a Local Hero at the dock, and reads the crew there.
  for (const name of ["ida", "jon", "rui"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@files.test` }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@files.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@files.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [{ person_id: id.ida, scope_id: DOCK, preset_id: "full" }, { person_id: id.jon, scope_id: MOOR, preset_id: "full" }, { person_id: id.rui, scope_id: DOCK, preset_id: "local-hero" }]);
  await must("grants", SERVICE, [{ scope_id: DOCK, person_id: id.rui, preset_id: null, function_name: "Contracts & onboarding", right: "read", allowed: true }]);
});
afterAll(() => must(`grants?scope_id=eq.${DOCK}`, SERVICE, undefined, "DELETE"));

it("keeps a new file for the person who uploaded it, and nobody touches the tables", async () => {
  const f = (await must("rpc/start_file", key.ida, { name: " paper.pdf ", size: 10 })).id;
  expect([await opens("ida", f), (await rest("rpc/coming_file", key.jon, { file: f })).status, (await rest("rpc/finish_file", key.jon, { file: f, kind: "x", hash: HASH })).status]).toEqual([404, 404, 404]);
  expect((await rest("rpc/coming_file", key.ida, { file: f })).data).toEqual({ name: "paper.pdf", size: 10 });
  expect((await rest("rpc/finish_file", key.ida, { file: f, kind: "application/pdf", hash: HASH })).status).toBeLessThan(300);
  expect([await opens("ida", f), await opens("jon", f), await opens("ida", randomUUID()), (await rest("rpc/finish_file", key.ida, { file: f, kind: "text/html", hash: HASH })).status]).toEqual([200, 404, 404, 404]);
  for (const t of ["files", "file_uses"]) for (const k of [key.ida, ANON, OUTSIDE]) expect((await rest(t, k)).status, t).toBeGreaterThanOrEqual(400);
  for (const [fn, x] of [["start_file", { name: "a.pdf", size: 1 }], ["open_file", { file: f }], ["finish_file", { file: f, kind: "x", hash: HASH }]] as const) for (const k of [ANON, OUTSIDE]) expect((await rest(`rpc/${fn}`, k, x)).status, fn).toBeGreaterThanOrEqual(400);
  for (const [fn, x] of [["outside_start_file", { guest: id.ida, name: "a.pdf", size: 1 }], ["outside_open_file", { guest: id.ida, file: f }], ["outside_coming_file", { guest: id.ida, file: f }]] as const) expect((await rest(`rpc/${fn}`, key.ida, x)).status, fn).toBeGreaterThanOrEqual(400);
});

it("opens a file for everybody who sees the record, and closes it with the right or the link", async () => {
  const f = await made("ida");
  expect((await task("ida", "w-files-1", DOCK, [address(f)])).status).toBe(200);
  expect([await opens("ida", f), await opens("rui", f), await opens("jon", f)]).toEqual([200, 200, 404]);
  // The address alone opens nothing, also not in a record of your own or in a comment.
  const theft = await task("jon", "w-files-2", MOOR, [address(f)]);
  expect([theft.status, theft.data.message]).toEqual([403, "You cannot use the file “paper.pdf” here. Upload it again, or paste another link."]);
  expect((await task("jon", "w-files-2", MOOR, [])).status).toBe(200);
  expect((await rest("rpc/add_work_comment", key.jon, { comment_id: randomUUID(), on_work: "w-files-2", comment_text: `Look: ${address(f)}` })).status).toBe(403);
  expect(await opens("jon", f)).toBe(404);
  await must(`memberships?person_id=eq.${id.rui}`, SERVICE, undefined, "DELETE");
  expect(await opens("rui", f)).toBe(404);
  await must("memberships", SERVICE, { person_id: id.rui, scope_id: DOCK, preset_id: "local-hero" });
  expect(await opens("rui", f)).toBe(200);
  expect((await task("ida", "w-files-1", DOCK, [], 1)).status).toBe(200);
  expect([await opens("rui", f), await opens("ida", f)]).toEqual([404, 200]);
});

it("hides a file where the screen hides its link", async () => {
  const contract = await made("ida"), plan = await made("ida"), by = { by: id.ida, at: new Date().toISOString() };
  const item = (n: number, title: string, file: string) => ({ id: `i${n}`, title, criteria: "", stage: 0, side: "fon", ownerId: id.ida, due: null, afterId: null, waived: "", revisions: [{ n: 1, ...by, text: "", link: address(file), decisions: [] }] });
  const record = { id: "cfghjkm", code: "C-FGHJKM", typeId: "crew", scope: DOCK, party: "Ana Files", contact: "", ownerId: id.ida, stage: 0, outcome: null, items: [item(1, "Signed contract", contract), item(2, "Work plan", plan)], documents: [], notes: [], messages: [], history: [] };
  const r = await rest("rpc/save_business", key.ida, { entries: [{ kind: "case", version: 0, record }] });
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  expect([await opens("ida", contract), await opens("ida", plan), await opens("rui", plan), await opens("rui", contract), await opens("jon", plan)]).toEqual([200, 200, 200, 404, 404]);
  // Somebody who may read a file may use it elsewhere. Then the readers of that record see it as well.
  expect((await task("rui", "w-files-3", DOCK, [address(contract)])).status).toBe(403);
  // Once somebody who may open it writes the address where the others read, they may open it too.
  const copy = (file: string, version: number) => rest("rpc/save_business", key.ida, { entries: [{ kind: "case", version, record: { ...record, messages: [{ id: "m1", ...by, text: address(file) }] } }] });
  expect((await copy(contract, 1)).status).toBe(200);
  expect(await opens("rui", contract)).toBe(200);
});

it("sets limits, and forgets uploads that never finished", async () => {
  const start = async (size: number, name = "a.pdf") => (await rest("rpc/start_file", key.jon, { name, size }));
  expect([(await start(0)).status, (await start(209715201)).status, (await start(1, " ")).status, (await start(1, "x".repeat(201))).status]).toEqual([422, 422, 422, 422]);
  const old = (await start(5)).data.id;
  await must(`files?id=eq.${old}`, SERVICE, { created_at: new Date(Date.now() - 90_000_000).toISOString() }, "PATCH");
  expect((await start(5)).data.old).toEqual([old]);
  for (let i = 0; i < 19; i++) expect((await start(1)).status).toBe(200);
  expect((await start(1)).status).toBe(429);
  expect((await rest("rpc/start_file", key.ida, { name: "a.pdf", size: 1 })).status).toBe(200);
  await must(`files?made_by=eq.${id.jon}&ready_at=is.null`, SERVICE, undefined, "DELETE");
  const full = await must("files", SERVICE, Array.from({ length: 52 }, () => ({ name: "big.zip", size: 209715200, type: "application/zip", sha256: HASH, ready_at: new Date().toISOString() })));
  expect((await start(209715200)).data.message).toMatch(/storage of the portal is full/);
  await must(`files?id=in.(${full.map((x: { id: string }) => x.id)})`, SERVICE, undefined, "DELETE");
});
