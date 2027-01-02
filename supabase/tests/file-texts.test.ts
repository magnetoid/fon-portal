/** The words inside files against the real database: read once, and found only by people who may open the file. */
import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), REEF = "reef-text", SAND = "sand-text";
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
const find = async (who: string, looking_for: string) => (await must("rpc/search_files", key[who], { looking_for })) as { id: string; name: string; label: string | null; text: string | null; state: string }[];
const names = async (who: string, words: string) => (await find(who, words)).map((f) => f.name);
async function upload(who: string, name: string) {
  const file = (await must("rpc/start_file", key[who], { name, size: 9 })).id;
  await must("rpc/finish_file", key[who], { file, kind: "application/pdf", hash: "a".repeat(64) });
  return file as string;
}
const keep = (file: string, texts: string[], ended: string | null = "ready", from = 0) => must("rpc/outside_keep_text", OUTSIDE, { file, passages: texts.map((text, i) => ({ n: from + i, label: `Page ${from + i + 1}`, text })), ended });
const next = async () => ((await must("rpc/outside_next_file", OUTSIDE, {})) as { id: string } | null)?.id ?? null;
/** Other suites leave files that nobody read. */
async function until(file: string) { for (let n = await next(); n; n = await next()) { if (n === file) return; await keep(n, [], "none"); } throw new Error("It never came"); }
const task = (who: string, work_id: string, scope: string, links: string[], seen = 0) => must("rpc/save_work", key[who], { work_id, work_scope: scope, work_kind: "task", work_project: null, work_title: "Look at the paper", work_status: "backlog", work_due: null, work_owner: null, new_details: { links }, seen_version: seen });

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: REEF, name: "Reef" }, { id: SAND, name: "Sand" }]);
  for (const name of ["iva", "jan"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@texts.test` }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@texts.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@texts.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [{ person_id: id.iva, scope_id: REEF, preset_id: "full" }, { person_id: id.jan, scope_id: SAND, preset_id: "full" }]);
});

it("finds words in any writing, on the right page, and only for who may open the file", async () => {
  const file = await upload("iva", "Plan_reef-2027.pdf");
  expect((await find("iva", "plan 2027")).map((f) => [f.name, f.state, f.text])).toEqual([["Plan_reef-2027.pdf", "reading", null]]);
  await until(file);
  await keep(file, ["Nothing to see", "Dr. Conceição brings the Šator and load-in at 18:30"], null);
  await keep(file, ["مهرجان الموسيقى", "Generatorzelt"], "ready", 2);
  for (const [words, page] of [["conceicao", 2], ["CONCEIÇÃO sator", 2], ["load-in", 2], ["18:30", 2], ["مهرجان", 3], ["generat", 4]] as const) expect((await find("iva", words)).map((f) => f.label), words).toEqual([`Page ${page}`]);
  // All the words on one page, from the beginning of a word, and nothing that is only signs.
  expect([await names("iva", "conceicao generator"), await names("iva", "eneratorzelt"), await names("iva", "' & | !:*"), await names("iva", "x")]).toEqual([[], [], [], []]);
  expect(await names("jan", "conceicao")).toEqual([]);
  // The file follows its records, so the search does too.
  const link = `https://fon.test/files/${file}/plan.pdf`;
  await task("iva", "w-text-1", REEF, [link]);
  expect([await names("iva", "conceicao"), await names("jan", "conceicao")]).toEqual([["Plan_reef-2027.pdf"], []]);
  await must("memberships", SERVICE, { person_id: id.jan, scope_id: REEF, preset_id: "full" });
  expect(await names("jan", "conceicao")).toEqual(["Plan_reef-2027.pdf"]);
  await must(`memberships?person_id=eq.${id.jan}&scope_id=eq.${REEF}`, SERVICE, undefined, "DELETE");
  expect([await names("jan", "conceicao"), (await rest("rpc/file_text_state", key.jan, { file })).status]).toEqual([[], 404]);
});

it("reads each file once, tries again when asked, and leaves one alone that stops the server", async () => {
  const file = await upload("iva", "broken.pdf");
  await until(file);
  expect(await next()).toBeNull();
  await keep(file, [], "failed");
  expect([await next(), await must("rpc/file_text_state", key.iva, { file })]).toEqual([null, "failed"]);
  expect([await must("rpc/file_text_state", key.iva, { file, again: true }), await next()]).toEqual(["reading", file]);
  await keep(file, ["Wholegrain"]);
  // Too late, or a second time: nothing changes.
  await keep(file, [], "failed");
  expect([await names("iva", "wholegrain"), await must("rpc/file_text_state", key.iva, { file, again: true }), await next()]).toEqual([["broken.pdf"], "ready", null]);
  const bad = await upload("iva", "bomb.pdf"), old = () => must(`file_reads?file_id=eq.${bad}`, SERVICE, { at: "2020-01-01" }, "PATCH");
  for (let i = 0; i < 3; i++) { expect(await next()).toBe(bad); await old(); }
  expect([await next(), await must("rpc/file_text_state", key.iva, { file: bad })]).toEqual([null, "failed"]);
});

it("forgets the words with the file, and keeps everybody out of the tables", async () => {
  const file = await upload("iva", "gone.pdf");
  await until(file); await keep(file, ["Evaporate"]);
  expect(await names("iva", "evaporate")).toEqual(["gone.pdf"]);
  await must(`files?id=eq.${file}`, SERVICE, undefined, "DELETE");
  expect([await names("iva", "evaporate"), await must(`file_passages?file_id=eq.${file}`, SERVICE)]).toEqual([[], []]);
  await keep(file, ["Late"]);
  for (const t of ["file_reads", "file_passages"]) for (const k of [key.iva, ANON, OUTSIDE]) expect((await rest(t, k)).status, t).toBeGreaterThanOrEqual(400);
  for (const k of [key.iva, ANON]) for (const [fn, x] of [["outside_next_file", {}], ["outside_keep_text", { file, passages: [], ended: "none" }]] as const) expect((await rest(`rpc/${fn}`, k, x)).status, fn).toBeGreaterThanOrEqual(400);
  for (const k of [OUTSIDE, ANON]) expect((await rest("rpc/search_files", k, { looking_for: "plan" })).status).toBeGreaterThanOrEqual(400);
});
