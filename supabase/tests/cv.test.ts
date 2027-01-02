/** A CV from a job page against the real database: who may send one, who may open it, and when it goes. */
import { createHash, createHmac, randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), REEF = "reef-cv";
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
const key: Record<string, string> = {}, password = randomUUID(), hashOf = (x: string) => createHash("sha256").update(x).digest("hex");
const start = (secret: string, more: object = {}) => rest("rpc/cv_start", OUTSIDE, { hash: hashOf(secret), job: "J-REEFCV", name: "Lee Guest.PDF", size: 10, ...more });
const finish = (secret: string, file: string) => rest("rpc/cv_finish", OUTSIDE, { hash: hashOf(secret), file, kind: "application/pdf", hash256: "a".repeat(64) });
async function sent(secret: string) { const { id } = (await start(secret)).data; expect((await finish(secret, id)).status).toBeLessThan(300); return id as string; }
const apply = (email: string, cv?: object) => rest("rpc/apply_for_job", ANON, { job: "j-reefcv", form: { name: "Lee Guest", email, phone: "", availability: "June", experience: "", portfolio: "", answers: [], ...(cv ? { cv } : {}) } });
const opens = async (who: string, file: string) => (await rest("rpc/open_file", key[who], { file })).status;
const applied = async (code: string) => (await must(`business_records?kind=eq.application&data->>code=eq.${code}&select=id,data`, SERVICE))[0] as { id: string; data: Record<string, unknown> };

beforeAll(async () => {
  await must("scopes", SERVICE, { id: REEF, name: "Reef" });
  const ids: Record<string, string> = {};
  for (const name of ["hana", "rui", "vera"]) {
    ids[name] = (await must("people", SERVICE, { name, email: `${name}@cv.test` }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@cv.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@cv.test`, password })).data.access_token;
  }
  // Hana hires. Rui reads the crew, and Vera works with the money.
  await must("memberships", SERVICE, [{ person_id: ids.hana, scope_id: REEF, preset_id: "full" }, { person_id: ids.rui, scope_id: REEF, preset_id: "local-hero" }, { person_id: ids.vera, scope_id: REEF, preset_id: "local-hero" }]);
  await must("grants", SERVICE, [["rui", "Crew & freelancers", "read"], ["vera", "Budgets, cash & settlements", "read"], ["vera", "Budgets, cash & settlements", "finance"]].map(([who, function_name, right]) => ({ scope_id: REEF, person_id: ids[who], preset_id: null, function_name, right, allowed: true })));
  await must("business_records", SERVICE, { kind: "vacancy", id: "vreefcv", scope_id: REEF, data: { id: "vreefcv", code: "J-REEFCV", scope: REEF, teamId: "production", title: "Diver", state: "open", closes: null, places: 2, fee: null, per: "day", ownerId: ids.hana, questions: [] } });
});

it("takes only a CV, for an open role, and only through the server of the portal", async () => {
  const s = "only";
  for (const [more, status] of [[{ job: "J-NOTHING" }, 422], [{ name: "cv.exe" }, 422], [{ name: "film.mp4" }, 422], [{ size: 20971521 }, 422], [{ size: 0 }, 422], [{ hash: "x" }, 404]] as const) expect((await start(s, more)).status, JSON.stringify(more)).toBe(status);
  const { id } = (await start(s)).data;
  for (const k of [ANON, key.hana]) for (const [fn, x] of [["cv_start", { hash: hashOf(s), job: "J-REEFCV", name: "a.pdf", size: 1 }], ["cv_coming", { hash: hashOf(s), file: id }], ["cv_finish", { hash: hashOf(s), file: id, kind: "x", hash256: "a".repeat(64) }]] as const) expect((await rest(`rpc/${fn}`, k, x)).status, fn).toBeGreaterThanOrEqual(400);
  expect((await finish("somebody else", id)).status).toBe(404);
  for (let i = 0; i < 9; i++) expect((await start(s)).status).toBe(200);
  expect((await start(s)).status).toBe(429);
});

it("puts the CV on the application, where only the hiring team opens it", async () => {
  const file = await sent("mine"), other = await sent("other"), { id: half } = (await start("half")).data;
  for (const bad of [{ id: other, key: "mine" }, { id: file, key: "guess" }, { id: half, key: "half" }, { id: randomUUID(), key: "mine" }, { id: "x' or 1=1", key: "mine" }, {}, "x"]) expect((await apply("lee@reef.test", bad as object)).status, JSON.stringify(bad)).toBe(422);
  const done = await apply("lee@reef.test", { id: file, key: "mine" }), a = await applied(done.data);
  expect([done.status, a.data.cv]).toEqual([200, `/files/${file}/CV.pdf`]);
  expect([await opens("hana", file), await opens("rui", file), await opens("vera", file), await opens("hana", other)]).toEqual([200, 404, 404, 404]);
  // One file is for one application.
  expect((await apply("second@reef.test", { id: file, key: "mine" })).status).toBe(422);
  const plain = await apply("third@reef.test");
  expect([plain.status, (await applied(plain.data)).data.cv]).toEqual([200, ""]);
});

it("does not show the CV of a hired person to finance", async () => {
  const file = await sent("hired"), a = await applied((await apply("hired@reef.test", { id: file, key: "hired" })).data);
  const offer = { n: 1, by: "x", at: "2026-12-01T10:00:00.000Z", start: "2027-06-01", end: "2027-06-02", fee: 100, per: "day", terms: "", answer: "accepted", note: "" };
  await must(`business_records?kind=eq.application&id=eq.${a.id}`, SERVICE, { data: { ...a.data, stage: "hired", caseId: "creefcv", offers: [offer] } }, "PATCH");
  const seen = ((await must("rpc/my_business", key.vera, {})) as { kind: string; data?: { id: string; cv?: string }; record?: { id: string; cv?: string } }[]).map((x) => x.record ?? x.data!).find((x) => x.id === a.id);
  expect([seen?.cv, JSON.stringify(seen).includes(file)]).toEqual(["", false]);
  expect([await opens("vera", file), await opens("hana", file)]).toEqual([404, 200]);
});

it("drops a CV that nobody applied with for seven days, also from the copies", async () => {
  const old = await sent("old"), fresh = await sent("fresh"), used = await sent("used");
  await apply("used@reef.test", { id: used, key: "used" });
  await must(`files?id=in.(${old},${used})`, SERVICE, { created_at: new Date(Date.now() - 8 * 86_400_000).toISOString() }, "PATCH");
  expect(await must("rpc/test_drop_cvs", SERVICE, {})).toBe(1);
  expect(((await must(`files?id=in.(${old},${fresh},${used})&select=id`, SERVICE)) as { id: string }[]).map((x) => x.id).sort()).toEqual([fresh, used].sort());
  expect(await must(`erased_files?id=eq.${old}&select=id,erasure,offsite_gone_at`, SERVICE)).toEqual([{ id: old, erasure: null, offsite_gone_at: null }]);
});
