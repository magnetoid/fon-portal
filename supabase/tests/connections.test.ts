/** Who may change a connection and see what comes from Google, asked from the real database without the portal in between. */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), ANON = token("anon"), OUTSIDE = token("fon_outside"), BAY = "bay-google", COVE = "cove-google", FOLDER = "folder-of-the-bay";
async function call(base: string, path: string, key: string, body?: unknown, method = body ? "POST" : "GET") {
  const r = await fetch(`${base}/${path}`, { method, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}
const rest = (path: string, key: string, body?: unknown, method?: string) => call(REST_URL, path, key, body, method);
const id: Record<string, string> = {}, key: Record<string, string> = {}, password = randomUUID();
const ok = (r: { status: number; data: unknown }) => { expect(r.status, JSON.stringify(r.data)).toBeLessThan(300); return r.data as Record<string, unknown>[]; };

beforeAll(async () => {
  ok(await rest("scopes", SERVICE, [{ id: BAY, name: "Bay" }, { id: COVE, name: "Cove" }]));
  // Kai has full access to the company and the bay, Ben runs only the bay, Eva is creative there, Zoe works in the cove.
  for (const name of ["kai", "ben", "eva", "zoe"]) {
    id[name] = (ok(await rest("people", SERVICE, { name, email: `${name}@google.test` }))[0].id) as string;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@google.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", ANON, { email: `${name}@google.test`, password })).data.access_token;
  }
  ok(await rest("memberships", SERVICE, [["kai", "company", "full"], ["kai", BAY, "full"], ["ben", BAY, "full"], ["eva", BAY, "creative"], ["zoe", COVE, "creative"]].map(([p, scope_id, preset_id]) => ({ person_id: id[p], scope_id, preset_id }))));
});
afterAll(async () => { await rest(`memberships?person_id=in.(${Object.values(id)})`, SERVICE, undefined, "DELETE"); });

const connect = (who: string) => rest("rpc/save_connection", who, { of_service: "google", new_account: "x@y.iam.gserviceaccount.com", new_sealed: "c2VhbGVk" });
const show = (who: string, new_audience = "staff") => rest("rpc/save_google_place", who, { place_id: FOLDER, place: BAY, new_audience, new_name: "Bay files" });
const sees = async (who: string) => ok(await rest("google_places?select=id", key[who])).length;

it("lets only people who look after the settings connect, and shows nobody the sealed key", async () => {
  expect(await Promise.all([ANON, OUTSIDE, key.ben, key.eva].map(async (k) => (await connect(k)).status))).toEqual([401, 403, 403, 403]);
  ok(await connect(key.kai));
  expect((await rest("service_connections?select=sealed", key.kai)).status).toBe(403);
  expect((await rest("service_connections", key.kai, { service: "google", account: "", sealed: "" })).status).toBe(403);
  expect([ok(await rest("service_connections?select=service", key.kai)).length, ok(await rest("service_connections?select=service", key.ben)).length]).toEqual([1, 0]);
  expect((await rest("rpc/connection_key", ANON, { of_service: "google" })).status).toBe(401);
});
it("shows a folder to the people it is meant for, and to nobody else", async () => {
  expect([(await show(key.ben)).status, (await show(key.eva)).status]).toEqual([403, 403]);
  ok(await show(key.kai));
  expect([await sees("kai"), await sees("ben"), await sees("eva"), await sees("zoe")]).toEqual([1, 1, 1, 0]);
  ok(await show(key.kai, "run"));
  expect([await sees("ben"), await sees("eva")]).toEqual([1, 0]);
  ok(await show(key.kai, "finance"));
  expect([await sees("ben"), await sees("eva")]).toEqual([1, 0]);
  const files = (who: string) => rest("rpc/save_google_files", key[who], { place_id: FOLDER, new_name: "Bay files", new_files: [{ id: "a-file-0001" }], has_more: false, new_problem: "", is_gone: false });
  expect([(await files("eva")).status, (await files("zoe")).status, (await files("ben")).status < 300]).toEqual([403, 403, true]);
  expect([(await rest("rpc/claim_google_place", key.zoe, { place_id: FOLDER, at_once: true })).data, (await rest("rpc/claim_google_place", key.ben, { place_id: FOLDER, at_once: true })).data, (await rest("rpc/claim_google_place", key.kai, { place_id: FOLDER, at_once: true })).data]).toEqual([false, true, false]);
  expect((await rest("rpc/remove_connection", key.ben, { of_service: "google" })).status).toBe(403);
  ok({ ...(await rest("rpc/remove_connection", key.kai, { of_service: "google" })) });
  expect(ok(await rest("google_places?select=files", key.kai))).toEqual([{ files: [] }]);
  expect((await rest("rpc/remove_google_place", key.eva, { place_id: FOLDER })).status).toBe(403);
  await rest("rpc/remove_google_place", key.kai, { place_id: FOLDER });
  expect(await sees("kai")).toBe(0);
});
