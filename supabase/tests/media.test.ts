/** The Media Library against the real database: who sees a file, what each role may change, and the two links that lead out of it. */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Asset, Intake, Share, Version } from "@/data/media";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), BAY = "bay-media", COVE = "cove-media", HASH = "b".repeat(64);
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
const id: Record<string, string> = {}, key: Record<string, string> = {}, password = randomUUID(), at = "2026-12-30T10:00:00.000Z";
type Saved = { id: string; kind: string; version: number; record: Record<string, unknown> };
const save = (who: string, ...entries: [string, object, number?][]) => rest("rpc/save_business", key[who], { entries: entries.map(([kind, record, version = 0]) => ({ kind, version, record })) });
const said = async (r: ReturnType<typeof save>) => { const x = await r; return x.status === 200 ? "" : `${x.status} ${x.data.message}`; };
const sees = async (who: string) => (await must("rpc/my_business", key[who], {}) as Saved[]).filter((x) => /^(media|shelf|taskfile|favourite)/.test(x.kind)).map((x) => x.id).sort();
const now = async (what: string) => (await must("rpc/my_business", key.ida, { only_these: [what] }) as Saved[])[0];
const use = { channels: ["Website", "Press"], territory: "Worldwide", from: null, until: null };
const version = (n: number, link: string, by: string, more: Partial<Version> = {}): Version => ({ n, link, filename: "a.jpg", preview: "", change: "", use, reviewerId: "", review: null, notes: [], by: id[by], at, ...more });
const file = (x: string, scope: string, by = "ida", more: Partial<Asset> = {}): Asset => ({ id: x, name: `File ${x}`, kind: "image", folderId: "", scope, ownerId: id[by], credit: "", description: "", tags: [], versions: [version(1, `https://drive.test/${x}`, by)], blocked: null, log: [], ...more });
const place = (x: string, scope: string, assetId: string, more: object = {}) => ({ id: x, scope, assetId, pin: null, collection: "Guide", channel: "", note: "", ...more });
const share = (x: string, assetIds: string[], more: Partial<Share> = {}): Share => ({ id: x, code: `SH-${x}`, scope: BAY, title: "For the press", audience: "Press", channel: "Press", refs: assetIds.map((assetId) => ({ assetId, pin: null })), download: true, until: null, revoked: null, log: [], by: id.ida, at, ...more });
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const NO = "403 Your role cannot change this here.", HIDDEN = "403 You cannot use this file here.", ENDED = "This link is not open. It ended, or it is not complete. Ask the person who sent it.";
const upload = async (who: string) => { const f = (await must("rpc/start_file", key[who], { name: "a.jpg", size: 10 })).id as string; await must("rpc/finish_file", key[who], { file: f, kind: "image/jpeg", hash: HASH }); return f; };
const address = (f: string) => `https://fon.test/files/${f}/a.jpg`;
const PIC = "amqqqaa", COMPANY = "amqqqab", SECRET = "amqqqac", OTHER = "amqqqad";

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: BAY, name: "Bay" }, { id: COVE, name: "Cove" }]);
  // Ida runs the bay and Jon the cove. Eva is creative at the bay, and Rui a Local Hero there.
  for (const name of ["ida", "jon", "eva", "rui"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@media.test` }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@media.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@media.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [{ person_id: id.ida, scope_id: BAY, preset_id: "full" }, { person_id: id.ida, scope_id: "company", preset_id: "full" }, { person_id: id.jon, scope_id: COVE, preset_id: "full" }, { person_id: id.eva, scope_id: BAY, preset_id: "creative" }, { person_id: id.rui, scope_id: BAY, preset_id: "local-hero" }]);
});
afterAll(async () => {
  await must("business_records?kind=in.(mediafolder,mediafile,shelfitem,taskfile,mediashare,mediaintake,favourite,mediasearch)", SERVICE, undefined, "DELETE");
  await must(`memberships?person_id=in.(${Object.values(id)})`, SERVICE, undefined, "DELETE");
});

it("shows files of the company to staff, and files of an event only there", async () => {
  expect(await said(save("ida", ["mediafolder", { id: "fmqqqaa", name: "Bay", parentId: "" }], ["mediafile", file(PIC, BAY)], ["mediafile", file(COMPANY, "company")], ["mediafile", file(SECRET, BAY)]))).toBe("");
  expect(await said(save("jon", ["mediafile", file(OTHER, COVE, "jon")]))).toBe("");
  expect([await sees("ida"), await sees("eva"), await sees("jon"), await sees("rui")]).toEqual([
    ["mediafile:amqqqaa", "mediafile:amqqqab", "mediafile:amqqqac", "mediafolder:fmqqqaa"], ["mediafile:amqqqaa", "mediafile:amqqqab", "mediafile:amqqqac", "mediafolder:fmqqqaa"], ["mediafile:amqqqab", "mediafile:amqqqad", "mediafolder:fmqqqaa"], []]);
  expect(await said(save("rui", ["mediafile", file("amqqqba", BAY, "rui")]))).toBe(NO);
  expect(await said(save("eva", ["mediafile", file("amqqqbb", COVE, "eva")]))).toBe(NO);
  expect(await said(save("jon", ["mediafile", file("amqqqbc", COVE, "jon", { versions: [version(1, `https://drive.test/${SECRET}`, "jon")] })]))).toBe("422 This file is already in the library, under another name.");
  expect(await said(save("jon", ["mediafile", file(COMPANY, "company", "ida", { name: "Mine" }), 1]))).toBe(NO);
  expect(await said(save("ida", ["mediafolder", { id: "fmqqqab", name: "In", parentId: "fmqqqzz" }]))).toMatch(/^424/);
});

it("lets only somebody who may approve answer a review, and take a file out of use", async () => {
  const f = file(PIC, BAY), reviewed = (who: string) => ({ ...f, versions: [{ ...f.versions[0], review: { answer: "approved" as const, note: "", by: id[who], at } }] });
  expect(await said(save("eva", ["mediafile", reviewed("eva"), 1]))).toBe(NO);
  expect(await said(save("eva", ["mediafile", { ...f, blocked: { kind: "withdrawn", reason: "No", by: id.eva, at } }, 1]))).toBe(NO);
  // A review cannot come in with a new file either.
  expect(await said(save("eva", ["mediafile", { ...reviewed("eva"), id: "amqqqbd", versions: [version(1, "https://drive.test/new", "eva", { review: { answer: "approved", note: "", by: id.eva, at } })] }]))).toBe(NO);
  expect(await said(save("eva", ["mediafile", { ...f, name: "Harbour" }, 1]))).toBe("");
  expect(await said(save("ida", ["mediafile", { ...reviewed("ida"), name: "Harbour" }, 2], ["mediafile", { ...file(COMPANY, "company"), versions: [{ ...file(COMPANY, "company").versions[0], review: { answer: "approved", note: "", by: id.ida, at } }] }, 1]))).toBe("");
  expect(await said(save("eva", ["mediafile", f, 1]))).toMatch(/^409/);
});

it("never opens a file by pointing at it", async () => {
  expect(await said(save("jon", ["shelfitem", place("imqqqaa", COVE, SECRET)]))).toBe(HIDDEN);
  expect(await said(save("jon", ["favourite", { id: "vmqqqaa", personId: id.jon, assetId: SECRET }]))).toBe(HIDDEN);
  expect(await said(save("jon", ["mediashare", share("lmqqqaa", [SECRET], { scope: COVE, by: id.jon })]))).toBe(HIDDEN);
  expect(await said(save("ida", ["shelfitem", place("imqqqab", "company", PIC)]))).toMatch(/^422 .* belongs to another event/);
  expect(await said(save("ida", ["shelfitem", place("imqqqac", BAY, "amqqqzz")]))).toMatch(/^424/);
  await must("rpc/save_work", key.ida, { work_id: "w-media-1", work_scope: BAY, work_kind: "task", work_project: null, work_title: "Hang it", work_status: "backlog", work_due: null, work_owner: null, new_details: {}, seen_version: 0 });
  const onTask = (x: string, assetId: string) => ({ id: x, scope: BAY, workId: "w-media-1", assetId, pin: null });
  expect(await said(save("rui", ["taskfile", onTask("umqqqaa", PIC)]))).toBe(HIDDEN);
  // On a task, everybody who sees the task sees the file, and only that one.
  expect(await said(save("eva", ["taskfile", onTask("umqqqab", PIC)]))).toBe("");
  expect(await sees("rui")).toEqual(["mediafile:amqqqaa", "taskfile:umqqqab"]);
  expect(await said(save("eva", ["taskfile", onTask("umqqqac", PIC)]))).toBe("422 This file is already on this task.");
  expect(await said(save("rui", ["taskfile", { ...onTask("umqqqab", PIC), removed: { by: id.rui, at } }, 1]))).toBe("");
  expect(await sees("rui")).toEqual([]);
});

it("keeps a shelf once, private things private, and a file where others use it", async () => {
  expect(await said(save("eva", ["shelfitem", place("imqqqba", BAY, COMPANY)], ["favourite", { id: "vmqqqba", personId: id.eva, assetId: PIC }], ["mediasearch", { id: "smqqqba", personId: id.eva, name: "Mine", filter: { query: "", kind: "", folderId: "", state: "", scope: "" } }]))).toBe("");
  expect(await said(save("ida", ["shelfitem", place("imqqqbb", BAY, COMPANY)]))).toBe("422 This file is already there for the same use.");
  expect(await said(save("ida", ["favourite", { id: "vmqqqbb", personId: id.eva, assetId: PIC }]))).toBe(NO);
  expect([(await sees("ida")).filter((x) => /favourite|search/.test(x)), (await sees("eva")).filter((x) => /favourite|search/.test(x))]).toEqual([[], ["favourite:vmqqqba", "mediasearch:smqqqba"]]);
  // Ida takes no part in the cove, so the file cannot go there. And the bay has it on a shelf.
  const f = await now(`mediafile:${COMPANY}`);
  expect(await said(save("ida", ["mediafile", { ...f.record, scope: COVE }, f.version]))).toBe(NO);
  await must("memberships", SERVICE, { person_id: id.ida, scope_id: COVE, preset_id: "full" });
  expect(await said(save("ida", ["mediafile", { ...f.record, scope: COVE }, f.version]))).toBe("422 Another event uses this file. Take it off its shelf, its task or its link first.");
  await must(`memberships?person_id=eq.${id.ida}&scope_id=eq.${COVE}`, SERVICE, undefined, "DELETE");
});

it("opens a shared link by its secret only, and closes it at once", async () => {
  const uploaded = await upload("ida"), hidden = await upload("ida"), f = await now(`mediafile:${PIC}`), record = f.record as unknown as Asset;
  const x = "amqqqca", approved = { answer: "approved" as const, note: "", by: id.ida, at };
  expect(await said(save("ida", ["mediafile", file(x, BAY, "ida", { versions: [version(1, address(uploaded), "ida")] })], ["mediafile", file("amqqqcb", BAY, "ida", { versions: [version(1, address(hidden), "ida")] })]))).toBe("");
  const one = await now(`mediafile:${x}`);
  expect(await said(save("ida", ["mediafile", { ...one.record, versions: [{ ...(one.record as unknown as Asset).versions[0], review: approved }] }, 1]))).toBe("");
  // Creative staff may not share.
  expect(await said(save("eva", ["mediashare", share("lmqqqba", [x], { by: id.eva })]))).toBe(NO);
  expect(await said(save("ida", ["mediashare", share("lmqqqba", [x, record.id])]))).toBe("");
  const secret = randomBytes(32).toString("base64url"), hash = sha(secret), make = (who: string, to = "lmqqqba", h = hash) => rest("rpc/make_media_link", key[who], { about: "mediashare", record: to, hash: h });
  expect([(await make("eva")).status, (await make("jon")).status, (await make("ida", "lmqqqzz")).status, (await make("ida")).status]).toEqual([403, 403, 424, 204]);
  const open = (h = hash) => rest("rpc/outside_link", OUTSIDE, { hash: h }), get = (file: string) => rest("rpc/outside_link_file", OUTSIDE, { hash, file });
  const page = await open();
  expect([page.status, page.data.kind, page.data.files.map((a: Asset) => a.id).sort()]).toEqual([200, "mediashare", [PIC, x]]);
  expect([(await get(uploaded)).data, (await get(hidden)).status, (await open(sha("x"))).data.message]).toEqual([{ name: "a.jpg", type: "image/jpeg", size: 10 }, 404, ENDED]);
  // Neither a visitor nor staff reach these functions, and nobody reads the table.
  for (const k of [ANON, key.ida]) expect((await rest("rpc/outside_link", k, { hash })).status).toBeGreaterThanOrEqual(400);
  for (const k of [ANON, OUTSIDE, key.ida]) expect((await rest("media_links", k)).status).toBeGreaterThanOrEqual(400);
  // A request for files cannot be answered with the secret of a shared link.
  expect((await rest("rpc/outside_link_start", OUTSIDE, { hash, name: "a.jpg", size: 5 })).status).toBe(404);
  const fresh = sha(randomUUID());
  expect([(await make("ida", "lmqqqba", fresh)).status, (await open()).status, (await open(fresh)).status]).toEqual([204, 404, 200]);
  const s = await now("mediashare:lmqqqba"), off = { ...s.record, revoked: { by: id.ida, at } };
  await must("business_records?kind=eq.mediashare&id=eq.lmqqqba", SERVICE, { data: { ...s.record, until: "2020-01-01" } }, "PATCH");
  expect((await open(fresh)).data.message).toBe(ENDED);
  await must("business_records?kind=eq.mediashare&id=eq.lmqqqba", SERVICE, { data: s.record }, "PATCH");
  expect(await said(save("ida", ["mediashare", off, s.version]))).toBe("");
  expect([(await open(fresh)).data.message, (await make("ida")).data.message]).toEqual([ENDED, "This link has ended. Make a new one."]);
  expect(await said(save("ida", ["mediashare", { ...off, revoked: null }, s.version + 1]))).toBe("422 This link was switched off. Make a new one.");
});

it("takes files for one request only, with a receipt that stays", async () => {
  const intake = (x: string, more: Partial<Intake> = {}): Intake => ({ id: x, code: `IN-${x}`, scope: BAY, title: "Photos of the doors", wanted: "", party: "Mina", kinds: ["image"], channels: ["Website"], until: null, due: null, ownerId: id.eva, closed: false, receipts: [], by: id.eva, at, ...more });
  expect(await said(save("eva", ["mediaintake", intake("rmqqqaa")], ["mediaintake", intake("rmqqqab")]))).toBe("");
  const hash = sha("one"), other = sha("two"), out = (fn: string, body: object) => rest(`rpc/outside_link${fn}`, OUTSIDE, body);
  for (const [record, h] of [["rmqqqaa", hash], ["rmqqqab", other]]) expect((await rest("rpc/make_media_link", key.eva, { about: "mediaintake", record, hash: h })).status).toBe(204);
  const send = async (h: string) => { const f = (await out("_start", { hash: h, name: "door.jpg", size: 9 })).data.id as string; expect((await out("_finish", { hash: h, file: f, kind: "image/jpeg", hash256: HASH })).status).toBe(204); return f; };
  const mine = await send(hash), theirs = await send(other), staff = await upload("ida");
  expect((await out("_coming", { hash: other, file: (await out("_start", { hash, name: "b.jpg", size: 9 })).data.id })).status).toBe(404);
  const page = (await out("", { hash })).data as { version: number; record: Intake; names: object[] };
  expect([page.names, page.version]).toEqual([[{ id: id.eva, name: "eva" }], 1]);
  const receipt = (f: string, more: object = {}) => ({ code: "RC-1", credit: "Mina", at, files: [{ id: "x1", name: "Door", kind: "image", link: address(f), replaces: "", state: "waiting", note: "", assetId: "", ...more }] });
  const give = (record: object, seen = 1) => out("_send", { hash, seen_version: seen, new_data: record });
  for (const f of [theirs, staff]) expect((await give({ ...page.record, receipts: [receipt(f)] })).status).toBe(403);
  expect([(await give({ ...page.record, title: "Mine", receipts: [receipt(mine)] })).status, (await give({ ...page.record, receipts: [receipt(mine, { state: "accepted" })] })).status, (await give({ ...page.record, receipts: [receipt(mine)] }, 7)).status]).toEqual([422, 422, 409]);
  expect((await rest("rpc/open_file", key.eva, { file: mine })).status).toBe(404);
  expect((await give({ ...page.record, receipts: [receipt(mine)] })).status).toBe(204);
  expect([(await rest("rpc/open_file", key.eva, { file: mine })).status, (await rest("rpc/open_file", key.jon, { file: mine })).status]).toEqual([200, 404]);
  const came = await now("mediaintake:rmqqqaa"), was = came.record as unknown as Intake;
  expect((await give({ ...was, receipts: [] }, 2)).status).toBe(422);
  // Staff answer, and never write a receipt themselves. An accepted file goes into the library with the same address.
  expect(await said(save("eva", ["mediaintake", { ...was, receipts: [...was.receipts, receipt(mine)] }, 2]))).toMatch(/^422/);
  const done = { ...was, receipts: [{ ...was.receipts[0], files: [{ ...was.receipts[0].files[0], state: "accepted", assetId: "amqqqda" }] }] };
  expect(await said(save("eva", ["mediaintake", done, 2]))).toMatch(/^424/);
  expect(await said(save("eva", ["mediaintake", done, 2], ["mediafile", file("amqqqda", BAY, "eva", { versions: [version(1, address(mine), "eva")] })]))).toBe("");
  const closed = await now("mediaintake:rmqqqaa");
  expect(await said(save("eva", ["mediaintake", { ...closed.record, closed: true }, closed.version]))).toBe("");
  expect([(await out("", { hash })).status, (await out("_start", { hash, name: "a.jpg", size: 5 })).data.message, (await give({ ...was, receipts: [receipt(mine)] })).data.message]).toEqual([200, "This request is closed.", "This request is closed."]);
  const history = await must("record_changes?kind=eq.mediaintake&record_id=eq.rmqqqaa&outsider=not.is.null&select=outsider,person_id", SERVICE);
  expect(history).toEqual([{ outsider: "Mina", person_id: null }]);
});

it("limits what one request can bring", async () => {
  const hash = sha("two"), big = await must("files", SERVICE, Array.from({ length: 10 }, () => ({ name: "big.zip", size: 209715200, type: "application/zip", sha256: HASH, intake_id: "rmqqqab", ready_at: new Date().toISOString() })));
  expect((await rest("rpc/outside_link_start", OUTSIDE, { hash, name: "a.jpg", size: 209715200 })).data.message).toMatch(/2 GB already/);
  await must(`files?id=in.(${big.map((x: { id: string }) => x.id)})`, SERVICE, undefined, "DELETE");
});
