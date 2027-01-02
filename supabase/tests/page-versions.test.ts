/** Earlier versions of pages against the real database: who reads them, and what comes back. */
import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), MILL = "mill-pages", FARM = "farm-pages";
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
const id: Record<string, string> = {}, key: Record<string, string> = {}, password = randomUUID(), PAGE = "pg-mill";
type List = { version: number; lines: { id: number; n: number; title: string; by: string }[] };
const block = (text: string, bid = "b1") => ({ id: bid, type: "text", text });
const save = (who: string, title: string, blocks: object[], seen_version: number, page_scope = MILL) => must("rpc/save_page", key[who], { page_id: PAGE, page_scope, page_title: title, page_module: "", new_blocks: blocks, seen_version });
const list = async (who: string) => (await must("rpc/page_versions", key[who], { on_page: PAGE })) as List;
const read = (who: string, line: number, on_page = PAGE) => rest("rpc/read_page_version", key[who], { on_page, line });
const restore = (who: string, line: number, seen_version: number) => rest("rpc/restore_page", key[who], { on_page: PAGE, line, seen_version });
const now = async () => (await must(`pages?id=eq.${PAGE}`, SERVICE))[0];

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: MILL, name: "Mill" }, { id: FARM, name: "Farm" }]);
  // Mia and Ned work at the mill, Olga at the farm, and Pia in both. Quin is a Local Hero.
  for (const name of ["mia", "ned", "olga", "pia", "quin"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@versions.test` }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@versions.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@versions.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [["mia", MILL, "creative"], ["ned", MILL, "creative"], ["olga", FARM, "full"], ["pia", MILL, "creative"], ["pia", FARM, "creative"], ["quin", MILL, "local-hero"]].map(([who, scope_id, preset_id]) => ({ person_id: id[who], scope_id, preset_id })));
});

it("lists who wrote what, and brings the text back without touching the rest", async () => {
  await save("mia", "Plan", [block("At ten")], 0);
  expect(await list("ned")).toEqual({ version: 1, lines: [] });
  await save("ned", "Plan B", [block("At nine"), block("New", "b2")], 1);
  const one = await list("mia");
  expect(one).toMatchObject({ version: 2, lines: [{ n: 1, title: "Plan", by: "mia" }] });
  expect((await read("mia", one.lines[0].id)).data).toEqual({ title: "Plan", blocks: [block("At ten")] });
  // Somebody saved in the meantime.
  expect([(await restore("ned", one.lines[0].id, 1)).status, (await now()).title]).toEqual([409, "Plan B"]);
  expect((await restore("ned", one.lines[0].id, 2)).data).toBe(3);
  expect(await now()).toMatchObject({ title: "Plan", blocks: [block("At ten")], version: 3, scope_id: MILL, created_by: id.mia, updated_by: id.ned });
  // Ned wrote only a moment ago, and still nothing is lost: the way back is the same.
  const two = await list("mia");
  expect(two.lines.map((l) => [l.n, l.title, l.by])).toEqual([[2, "Plan B", "ned"], [1, "Plan", "mia"]]);
  expect((await restore("mia", two.lines[0].id, 3)).data).toBe(4);
  expect((await now()).blocks).toHaveLength(2);
});

it("shows nothing to people who may not read the page, or who could not then", async () => {
  const line = (await list("mia")).lines[0].id;
  for (const who of ["olga", "quin"]) expect([(await rest("rpc/page_versions", key[who], { on_page: PAGE })).status, (await read(who, line)).status, (await restore(who, line, 4)).status], who).toEqual([404, 404, 404]);
  for (const fn of ["page_versions", "read_page_version", "restore_page"]) expect((await rest(`rpc/${fn}`, token("anon"), { on_page: PAGE, ...(fn === "page_versions" ? {} : { line }), ...(fn === "restore_page" ? { seen_version: 4 } : {}) })).status, fn).toBeGreaterThanOrEqual(400);
  // A line of another record is no version of this page.
  expect((await read("mia", line, "pg-other")).status).toBe(404);
  await save("pia", "Plan for the farm", [block("Cows")], 4, FARM);
  await save("olga", "Plan for the farm", [block("More cows")], 5, FARM);
  expect([(await list("olga")).lines.map((l) => l.title), (await read("olga", line)).status, (await restore("olga", line, 6)).status]).toEqual([["Plan for the farm"], 404, 404]);
  expect((await list("pia")).lines.length).toBeGreaterThan(3);
});

it("brings a file back with the version, also when somebody else uploaded it", async () => {
  const file = (await must("rpc/start_file", key.olga, { name: "map.pdf", size: 3 })).id, url = `https://fon.test/files/${file}/map.pdf`, opens = async () => (await rest("rpc/open_file", key.pia, { file })).status;
  await must("rpc/finish_file", key.olga, { file, kind: "application/pdf", hash: "a".repeat(64) });
  await save("olga", "Farm", [{ id: "f", type: "link", text: "Map", url }], 6, FARM);
  expect(await opens()).toBe(200);
  await save("pia", "Farm", [block("No map")], 7, FARM);
  expect(await opens()).toBe(404);
  const { version, lines } = await list("pia");
  expect((await restore("pia", lines[0].id, version)).data).toBe(version + 1);
  expect([await opens(), (await now()).blocks[0].url]).toEqual([200, url]);
});
