/** Private channels against the real database: who sees one, who changes its people, and what somebody loses who is out. */
import { createHmac, randomUUID } from "node:crypto";
import { beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), GULF = "gulf-chat", BANK = "bank-chat";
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
const id: Record<string, string> = {}, key: Record<string, string> = {}, password = randomUUID(), ROOM = "c-gulf-secret";
const open = (who: string, channel_id: string, channel_name: string, members?: string[], channel_scope = GULF) => rest("rpc/open_channel", key[who], { channel_id, channel_name, channel_scope, ...(members ? { members: members.map((m) => id[m]) } : {}) });
const people = (who: string, add: string[], remove: string[], channel_id = ROOM) => rest("rpc/change_channel_people", key[who], { channel_id, add_people: add.map((x) => id[x]), remove_people: remove.map((x) => id[x]) });
const send = (who: string, text: string, message_id = randomUUID(), assets: string[] = []) => rest("rpc/send_message", key[who], { message_id, to_room: ROOM, message_text: text, reply_to: null, about_work: null, assets });
const rooms = async (who: string) => ((await must("chat_rooms?select=id&id=like.c-gulf*&order=id", key[who])) as { id: string }[]).map((r) => r.id);
const texts = async (who: string) => ((await must(`chat_messages?select=text&room_id=eq.${ROOM}&order=step`, key[who])) as { text: string }[]).map((m) => m.text);
const inside = async (who: string) => ((await must(`chat_members?select=person_id&room_id=eq.${ROOM}`, key[who])) as { person_id: string }[]).map((m) => Object.keys(id).find((n) => id[n] === m.person_id)).sort();

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: GULF, name: "Gulf" }, { id: BANK, name: "Bank" }]);
  // Ada is the administrator. Finn works in another event only, and Gus is a Local Hero.
  for (const name of ["ada", "ben", "cat", "dov", "finn", "gus"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@channels.test`, is_admin: name === "ada" }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@channels.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@channels.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [["ben", GULF, "creative"], ["cat", GULF, "creative"], ["dov", GULF, "full"], ["finn", BANK, "full"], ["gus", GULF, "local-hero"]].map(([who, scope_id, preset_id]) => ({ person_id: id[who], scope_id, preset_id })));
});

it("shows a private channel only to its people, not even to administrators", async () => {
  expect([(await open("ben", ROOM, "money", ["cat"])).status, (await open("ben", ROOM, "money", ["cat"])).status]).toEqual([204, 204]);
  expect((await send("ben", "The fee is 900")).status).toBe(204);
  expect([await rooms("ben"), await rooms("cat"), await rooms("dov"), await rooms("ada"), await rooms("finn")]).toEqual([[ROOM], [ROOM], [], [], []]);
  expect([await texts("cat"), await texts("dov"), await texts("ada"), await inside("cat"), await inside("ada")]).toEqual([["The fee is 900"], [], [], ["ben", "cat"], []]);
  expect([(await send("dov", "Hi")).status, (await send("ada", "Hi")).status, (await people("ada", ["ada"], [])).status, (await people("dov", ["dov"], [])).status]).toEqual([403, 403, 403, 403]);
  for (const body of [{ room_id: ROOM, person_id: id.ada }]) expect((await rest("chat_members", key.ada, body)).status).toBe(403);
  // Nobody learns from a name that it exists, and it cannot be opened again as a public one.
  expect([(await open("dov", "c-gulf-open", "money")).status, (await open("ben", ROOM, "money")).status, await rooms("cat")]).toEqual([204, 422, ["c-gulf-open", ROOM]]);
});

it("takes only people who work in the event, and lets the maker take others out", async () => {
  for (const who of ["finn", "gus"]) { const r = await people("ben", [who], []); expect([r.status, r.data.message]).toEqual([422, `${who} does not work in this event, so they cannot be in its channel.`]); }
  expect([(await open("ben", "c-gulf-bad", "bad", ["finn"])).status, await rooms("ben")]).toEqual([422, ["c-gulf-open", ROOM]]);
  expect([(await people("cat", ["dov"], [])).status, await texts("dov")]).toEqual([204, ["The fee is 900"]]);
  expect([(await people("cat", [], ["dov"])).status, (await people("ben", [], ["dov"])).status]).toEqual([403, 204]);
  expect((await people("ben", ["cat"], [], "c-gulf-open")).status).toBe(403);
});

it("takes history, files and reactions away from somebody who is out", async () => {
  const file = (await must("rpc/start_file", key.ben, { name: "fees.pdf", size: 3 })).id, message = randomUUID();
  await must("rpc/finish_file", key.ben, { file, kind: "application/pdf", hash: "a".repeat(64) });
  expect((await send("ben", `See https://fon.test/files/${file}/fees.pdf`, message)).status).toBe(204);
  const opens = async (who: string) => (await rest("rpc/open_file", key[who], { file })).status;
  expect([await opens("cat"), await opens("dov"), await opens("ada")]).toEqual([200, 404, 404]);
  expect((await people("ben", [], ["cat"])).status).toBe(204);
  expect([await rooms("cat"), await texts("cat"), await opens("cat"), (await send("cat", "Hey")).status, (await rest("rpc/react_to_message", key.cat, { message_id: message, emoji: "👍", is_on: true })).status]).toEqual([["c-gulf-open"], [], 404, 403, 422]);
  // The access to the event ends: the same, although the name is still on the list.
  await people("ben", ["cat"], []);
  await must(`memberships?person_id=eq.${id.cat}`, SERVICE, { ends_on: "2020-01-01" }, "PATCH");
  expect([await rooms("cat"), await texts("cat")]).toEqual([[], []]);
  await must(`memberships?person_id=eq.${id.cat}`, SERVICE, { ends_on: null }, "PATCH");
  expect(await rooms("cat")).toEqual(["c-gulf-open", ROOM]);
});

it("lets anybody leave, keeps the last one, and passes the channel on", async () => {
  await people("ben", ["dov"], []);
  expect([(await people("ben", [], ["ben"])).status, await inside("cat")]).toEqual([204, ["cat", "dov"]]);
  expect([(await people("cat", [], ["dov"])).status, (await people("cat", [], ["cat"])).status, await inside("cat")]).toEqual([204, 422, ["cat"]]);
});

it("shows administrators that somebody is named there, and not what was said", async () => {
  await send("cat", "Zoran Testovic asks for more");
  const terms = { names: ["Zoran Testovic"] }, found = (await must("rpc/personal_find", key.ada, { terms })).rows as { kind: string; title: string }[];
  expect(found).toMatchObject([{ kind: "private message", title: "" }]);
  const all = JSON.stringify(await must("rpc/personal_export", key.ada, { terms, chosen: found }));
  expect([all.includes("asks for more"), all.includes("money")]).toEqual([false, false]);
});
