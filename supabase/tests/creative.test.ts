/** Creative work, the pictures of the website and packages, against the real database. */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Asset, Version } from "@/data/media";

const KINDS = ["idea", "pick", "remark", "question", "deliverable", "lesson", "piece", "guide", "guidelink"];
const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), BAY = "bay-creative", COVE = "cove-creative", HASH = "c".repeat(64);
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
const sees = async (who: string) => (await must("rpc/my_business", key[who], {}) as Saved[]).filter((x) => KINDS.includes(x.kind)).map((x) => x.id).sort();
const mine = (who: string) => ({ by: id[who], at });
const NO = "403 Your role cannot change this here.", OTHER_NAME = "422 This was written under another name.", FIXED = "422 What was already sent or written down cannot change.";
const upload = async (who: string, type = "image/jpeg", size = 10) => { const f = (await must("rpc/start_file", key[who], { name: type.startsWith("video") ? "a.mp4" : "a.jpg", size })).id as string; await must("rpc/finish_file", key[who], { file: f, kind: type, hash: HASH }); return f; };
const address = (f: string, name = "a.jpg") => `https://fon.test/files/${f}/${name}`;
const version = (n: number, link: string, by: string, more: Partial<Version> = {}): Version => ({ n, link, filename: "a.jpg", preview: "", change: "", use: { channels: ["Website"], territory: "", from: null, until: null }, reviewerId: "", review: { answer: "approved", note: "", ...mine(by) }, notes: [], ...mine(by), ...more });
const file = (x: string, scope: string, by: string, versions: Version[], more: Partial<Asset> = {}): Asset => ({ id: x, name: `File ${x}`, kind: "image", folderId: "", scope, ownerId: id[by], credit: "", description: "", tags: [], versions, blocked: null, log: [], ...more });
const A = "acrrraa", DRAFT = "acrrrab", FAR = "acrrrac", FILM = "acrrrad", HEAVY = "acrrrae", LATER = "acrrraf";
const idea = (x: string, by = "eva", more: object = {}) => ({ id: x, scope: BAY, stepId: "look", title: `Idea ${x}`, text: "", link: "", assetId: "", ...mine(by), ...more });
const pick = (n: number, ideaId: string, by = "ida", more: object = {}) => ({ id: `v-${BAY}-look-${n}`, scope: BAY, stepId: "look", n, ideaId, title: "T", text: "", level: "episode", reason: n > 1 ? "Better" : "", ...mine(by), ...more });
const need = (more: object = {}) => ({ id: "ocrrraa", scope: BAY, title: "Poster", templateId: "", quantity: 2, channel: "Website", size: "", format: "", follows: ["look"], ...more });
const piece = (k: number, more: object = {}) => ({ id: `cr-ocrrraa-${k}`, scope: BAY, outputId: "ocrrraa", objective: "", audience: "", copy: "", design: "", basis: { look: 1 }, result: null, ...more });
const guide = (n: number, files: object[], more: object = {}) => ({ id: `g-p-creative-${n}`, pageId: "p-creative", scope: BAY, n, title: "Guide", blocks: [], files, print: "0".repeat(16), note: "", ...mine("ida"), ...more });
const lesson = (x: string, by = "eva", more: object = {}) => ({ id: x, scope: BAY, title: x, assetId: A, pin: 1, channel: "Website", market: "P", audience: "A", objective: "S", from: "2026-12-01", to: "2026-12-07", seen: 100, results: 20, hypothesis: "H", lesson: "", verified: null, ...mine(by), ...more });
let photo = "", small = "", film = "", heavy = "";

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: BAY, name: "Creative bay" }, { id: COVE, name: "Creative cove" }]);
  // Ida runs the bay and Jon the cove. Eva is creative at the bay, and Rui a Local Hero there.
  for (const name of ["ida", "jon", "eva", "rui"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@creative.test` }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@creative.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@creative.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, [{ person_id: id.ida, scope_id: BAY, preset_id: "full" }, { person_id: id.ida, scope_id: "company", preset_id: "full" }, { person_id: id.jon, scope_id: COVE, preset_id: "full" }, { person_id: id.eva, scope_id: BAY, preset_id: "creative" }, { person_id: id.rui, scope_id: BAY, preset_id: "local-hero" }]);
  [photo, small, film, heavy] = [await upload("ida"), await upload("ida"), await upload("ida", "video/mp4"), await upload("ida", "image/jpeg", 9_000_000)];
  const f = [file(A, BAY, "ida", [version(1, address(photo), "ida", { preview: address(small) })]), file(DRAFT, BAY, "ida", [version(1, "https://drive.test/draft.png", "ida", { review: null })]), file(FILM, BAY, "ida", [version(1, address(film, "a.mp4"), "ida")], { kind: "video" }),
    file(HEAVY, BAY, "ida", [version(1, address(heavy), "ida", { preview: address(small) })]), file(LATER, BAY, "ida", [version(1, "https://drive.test/later.png", "ida", { use: { channels: ["Website"], territory: "", from: "2999-01-01", until: null } })])];
  expect(await said(save("ida", ...f.map((x): [string, object] => ["mediafile", x])))).toBe("");
  expect(await said(save("jon", ["mediafile", file(FAR, COVE, "jon", [version(1, "https://drive.test/far.png", "jon")])]))).toBe("");
});
afterAll(async () => {
  await must(`business_records?kind=in.(${KINDS},sitepage,siteevent,mediafile)`, SERVICE, undefined, "DELETE");
  await must(`work?scope_id=in.(${BAY},${COVE})`, SERVICE, undefined, "DELETE"); await must(`pages?scope_id=in.(${BAY},${COVE})`, SERVICE, undefined, "DELETE");
  await must(`memberships?person_id=in.(${Object.values(id)})`, SERVICE, undefined, "DELETE");
});

it("lets creative people write ideas and notes, and only somebody who may approve choose", async () => {
  expect(await said(save("eva", ["idea", idea("icrrraa", "eva", { assetId: A })], ["idea", idea("icrrrab")], ["remark", { id: "rcrrraa", scope: BAY, stepId: "look", text: "Warm", ...mine("eva") }]))).toBe("");
  expect([await said(save("rui", ["idea", idea("icrrrac", "rui")])), await said(save("jon", ["idea", idea("icrrrac", "jon")])), await said(save("eva", ["idea", idea("icrrrac", "ida")])), await said(save("eva", ["idea", idea("icrrrac", "eva", { assetId: FAR })]))]).toEqual([NO, NO, OTHER_NAME, expect.stringMatching(/^4(03|22|24) /)]);
  expect([await said(save("eva", ["pick", pick(1, "icrrraa", "eva")])), await said(save("ida", ["pick", pick(1, "icrrraz")])), await said(save("ida", ["pick", pick(2, "icrrrab")]))]).toEqual([NO, "424 Its idea is not saved yet.", "424 The choice before it is not saved yet."]);
  expect(await said(save("ida", ["pick", { ...pick(1, "icrrraa"), id: "v-other-look-1" }]))).toMatch(/^422/);
  expect(await said(save("ida", ["pick", pick(1, "icrrraa")]))).toBe("");
  expect(await said(save("ida", ["pick", pick(2, "icrrrab")]))).toBe("");
  // Two people cannot both make the next choice, and nobody rewrites one.
  expect((await save("ida", ["pick", pick(2, "icrrraa")])).status).toBe(409);
  expect(await said(save("ida", ["pick", pick(1, "icrrraa", "ida", { title: "New" }), 1]))).toBe(FIXED);
  expect([await sees("jon"), (await sees("eva")).length]).toEqual([[], 5]);
});

it("keeps a question with its person, and an answer as it was written", async () => {
  const q = { id: "qcrrraa", scope: BAY, text: "Which blue?", ownerId: id.eva, due: null, answer: null, ...mine("ida") }, done = (who: string, text = "Dark") => ({ ...q, answer: { text, ...mine(who) } });
  expect(await said(save("ida", ["question", q]))).toBe("");
  expect([await said(save("eva", ["question", done("ida"), 1])), await said(save("eva", ["question", { ...done("eva"), text: "Other" }, 1]))]).toEqual([OTHER_NAME, FIXED]);
  expect(await said(save("eva", ["question", done("eva"), 1]))).toBe("");
  expect(await said(save("ida", ["question", done("ida", "Light"), 2]))).toBe(FIXED);
});

it("ties every piece of work to its task and to exact files", async () => {
  expect(await said(save("eva", ["piece", piece(1)]))).toBe("424 What it is for is not saved yet.");
  expect(await said(save("eva", ["deliverable", need()]))).toBe("");
  expect(await said(save("eva", ["piece", piece(1)]))).toBe("424 Its task is not saved yet.");
  await must("work", SERVICE, [1, 2, 3].map((k) => ({ id: `cr-ocrrraa-${k}`, scope_id: BAY, kind: "task", title: `Poster ${k}`, status: "backlog", details: {} })));
  expect(await said(save("eva", ["piece", piece(3)]))).toMatch(/^422/);
  expect(await said(save("eva", ["piece", piece(1)], ["piece", piece(2)]))).toBe("");
  expect(await said(save("ida", ["deliverable", need({ quantity: 1 }), 1]))).toBe("422 More of these are already in Projects & Tasks.");
  expect(await said(save("eva", ["piece", piece(1, { result: { assetId: FAR, pin: 1 } }), 1]))).toMatch(/^4(03|22|24) /);
  expect(await said(save("eva", ["piece", piece(1, { lessons: ["lcrrraz"] }), 1]))).not.toBe("");
  expect(await said(save("eva", ["piece", piece(1, { result: { assetId: A, pin: 1 }, refs: [{ assetId: A, pin: null }] }), 1]))).toBe("");
});

it("lets a lesson guide new work only after somebody else's right confirmed it", async () => {
  expect(await said(save("eva", ["lesson", lesson("lcrrraa")], ["lesson", lesson("lcrrrab")]))).toBe("");
  const sure = (who: string, againstId = "lcrrrab", more: object = {}) => lesson("lcrrraa", "eva", { lesson: "Use blue", verified: { againstId, ...mine(who) }, ...more });
  expect([await said(save("eva", ["lesson", sure("eva"), 1])), await said(save("ida", ["lesson", sure("eva"), 1])), await said(save("ida", ["lesson", sure("ida", "lcrrraz"), 1]))]).toEqual([NO, OTHER_NAME, expect.stringMatching(/^424/)]);
  expect(await said(save("eva", ["piece", piece(2, { lessons: ["lcrrraa"] }), 1]))).toMatch(/^4(22|24) /);
  expect(await said(save("ida", ["lesson", sure("ida"), 1]))).toBe("");
  expect(await said(save("ida", ["lesson", sure("ida", "lcrrrab", { results: 90 }), 2]))).toBe(FIXED);
  expect(await said(save("eva", ["piece", piece(2, { lessons: ["lcrrraa"] }), 1]))).toBe("");
});

it("issues a guide with exactly the approved files, and never changes it", async () => {
  const f = { assetId: A, name: "Door", n: 1, filename: "a.jpg", link: address(photo), preview: address(small) };
  expect(await said(save("ida", ["guide", guide(1, [f])]))).toBe("424 Its page is not saved yet.");
  await must("pages", SERVICE, { id: "p-creative", scope_id: BAY, title: "Guide", module: "Creative & Content", blocks: [] });
  expect([await said(save("eva", ["guide", guide(1, [f], mine("eva"))])), await said(save("ida", ["guide", guide(2, [f])])), await said(save("ida", ["guide", guide(1, [{ ...f, link: "https://evil.test/a.jpg" }])])), await said(save("ida", ["guide", guide(1, [{ ...f, preview: "https://evil.test/a.jpg" }])]))])
    .toEqual([NO, "424 The version before it is not saved yet.", "422 This cannot be saved.", "422 This cannot be saved."]);
  expect(await said(save("ida", ["guide", guide(1, [{ ...f, assetId: DRAFT, name: "Draft", link: "https://drive.test/draft.png", preview: "" }])]))).toBe("422 Draft: This version is not approved.");
  expect(await said(save("ida", ["guide", guide(1, [f])]))).toBe("");
  expect(await said(save("ida", ["guide", guide(1, [f], { title: "Other" }), 1]))).toBe(FIXED);
  expect([(await sees("eva")).includes("guide:g-p-creative-1"), (await sees("jon")).length]).toEqual([true, 0]);
});

it("opens an issued guide for somebody with its address, and for nobody after the link ends", async () => {
  const link = (more: object = {}) => ({ id: "ucrrraa", code: "GL-CRRRAA", scope: BAY, guideId: "g-p-creative-1", audience: "Print shop", download: true, until: null, revoked: null, log: [{ text: "Link made", ...mine("ida") }], ...mine("ida"), ...more }), H = "d".repeat(64);
  const make = async (who: string, hash = H) => (await rest("rpc/make_media_link", key[who], { about: "guidelink", record: "ucrrraa", hash })).status;
  const opened = (hash = H) => rest("rpc/outside_link", OUTSIDE, { hash }), file = async (f: string) => (await rest("rpc/outside_link_file", OUTSIDE, { hash: H, file: f })).status;
  expect([await said(save("eva", ["guidelink", link(mine("eva"))])), await said(save("jon", ["guidelink", link(mine("jon"))])), await said(save("ida", ["guidelink", link({ guideId: "g-p-none-1" })])), await make("ida")]).toEqual([NO, NO, "424 Its guide is not saved yet.", 424]);
  expect(await said(save("ida", ["guidelink", link()]))).toBe("");
  expect([await make("eva"), await make("jon"), await make("ida")]).toEqual([403, 403, 204]);
  for (const k of ["", ANON, key.ida]) expect((await rest("rpc/outside_link", k, { hash: H })).status).toBeGreaterThanOrEqual(400);
  const seen = (await opened()).data;
  expect([seen.kind, seen.guide.title, seen.episode, seen.newer, seen.held]).toEqual(["guidelink", "Guide", "Creative bay", null, {}]);
  expect([await file(photo), await file(small), await file(film), await file(heavy)]).toEqual([200, 200, 404, 404]);
  // Without the originals there is the small picture only.
  expect(await said(save("ida", ["guidelink", link({ download: false }), 1]))).toBe("");
  expect([await file(photo), await file(small)]).toEqual([404, 200]);
  // A newer version is named, and the link stays with its own.
  expect(await said(save("ida", ["guide", guide(2, [], { title: "Next" })]))).toBe("");
  const later = (await opened()).data;
  expect([later.guide.n, later.newer, JSON.stringify(later).includes("Next")]).toEqual([1, { n: 2, at }, false]);
  // A withdrawn file is gone at once, and the guide stays.
  const was = (await must("rpc/my_business", key.ida, { only_these: [`mediafile:${A}`] }) as Saved[])[0];
  expect(await said(save("ida", ["mediafile", { ...was.record, blocked: { kind: "withdrawn", reason: "No", ...mine("ida") } }, was.version]))).toBe("");
  expect([await file(small), (await opened()).data.held]).toEqual([404, { [`${A} 1`]: "It was withdrawn." }]);
  expect(await said(save("ida", ["mediafile", was.record, was.version + 1]))).toBe("");
  // A new address ends the one before, and a link that is switched off stays off.
  expect([await make("ida", "e".repeat(64)), (await opened()).status, (await opened("e".repeat(64))).status]).toEqual([204, 404, 200]);
  expect(await said(save("ida", ["guidelink", link({ download: false, guideId: "g-p-creative-2" }), 2]))).toBe(FIXED);
  expect(await said(save("ida", ["guidelink", link({ download: false, revoked: mine("eva") }), 2]))).toBe(OTHER_NAME);
  expect(await said(save("ida", ["guidelink", link({ download: false, revoked: mine("ida") }), 2]))).toBe("");
  expect([(await opened("e".repeat(64))).status, await make("ida"), await said(save("ida", ["guidelink", link(), 3]))]).toEqual([404, 422, "422 This link was switched off. Make a new one."]);
});

it("opens for a package only the files that this person may open, and names the withdrawn ones", async () => {
  const files = [photo, film, randomUUID()], open = async (who: string) => Object.keys((await rest("rpc/open_files", key[who], { files })).data).sort();
  expect([await open("ida"), await open("eva"), await open("jon"), await open("rui")]).toEqual([[photo, film].sort(), [photo, film].sort(), [], []]);
  for (const k of ["", ANON, OUTSIDE]) expect([(await rest("rpc/open_files", k, { files })).status >= 400, (await rest("rpc/held_files", k, { assets: [A] })).status >= 400]).toEqual([true, true]);
  expect(await must("rpc/held_files", key.ida, { assets: [A, DRAFT] })).toEqual({});
});

it("shows visitors a picture only while a public page has it and its permission holds", async () => {
  const ref = (assetId: string) => ({ assetId, pin: 1 });
  const event = { name: "Bay Night", slug: "bay-night", season: 41, kind: "event", summary: "By the bay", start: "2099-06-01", end: null, when: "", doors: "", zone: "Europe/Lisbon", city: "Porto", venue: "Pier", tickets: "", access: "", picture: ref(HEAVY), alt: "A door", film: ref(FILM), sets: [], from: 0, faq: [] };
  const page = (content: object, releases = 0, more: object = {}) => ({ id: "ecrrraa", scope: BAY, ownerId: id.ida, draft: content, live: releases || null, log: [], releases: Array.from({ length: releases }, (_, i) => ({ n: i + 1, content, note: "", restored: null, ...mine("ida") })), ...more });
  const shown = async () => ((await rest("rpc/public_site", ANON, {})).data.files as { assetId: string; picture: string; film: string }[]).filter((x) => x.assetId.startsWith("acrrr")).map((x) => [x.assetId, x.picture, x.film]).sort();
  const opens = async (f: string) => (await rest("rpc/site_file", ANON, { file: f })).status;
  const season = await said(save("ida", ["season", { id: "n-41", n: 41, title: "Bays", ...mine("ida") }]));
  expect(season).toBe("");
  // A draft is nobody's business outside.
  expect(await said(save("ida", ["siteevent", page(event)]))).toBe("");
  expect([await shown(), await opens(film)]).toEqual([[], 404]);
  expect(await said(save("ida", ["siteevent", page({ ...event, picture: ref(FAR) }), 1]))).toMatch(/^4(03|22|24) /);
  for (const [change, why] of [[{ picture: ref(DRAFT) }, "The picture: This version is not approved."], [{ film: ref(LATER) }, "The film: Its permission starts later."], [{ alt: " " }, "Describe the picture for people who cannot see it."]] as const)
    expect(await said(save("ida", ["siteevent", page({ ...event, ...change }, 1), 1]))).toBe(`422 ${why}`);
  expect(await said(save("ida", ["siteevent", page(event, 1), 1]))).toBe("");
  // The original is heavy, so visitors get the small picture, and the original stays closed.
  expect(await shown()).toEqual([[FILM, "", address(film, "a.mp4")], [HEAVY, address(small), ""]]);
  expect([await opens(small), await opens(film), await opens(heavy), await opens(photo), await opens(randomUUID())]).toEqual([200, 200, 404, 404, 404]);
  // Withdrawn: gone at once, and the page stays.
  const was = (await must("rpc/my_business", key.ida, { only_these: [`mediafile:${FILM}`] }) as Saved[])[0];
  expect(await said(save("ida", ["mediafile", { ...was.record, blocked: { kind: "withdrawn", reason: "No", ...mine("ida") } }, was.version]))).toBe("");
  expect([(await shown()).length, await opens(film), await must("rpc/held_files", key.ida, { assets: [FILM] })]).toEqual([1, 404, { [FILM]: "withdrawn" }]);
});
