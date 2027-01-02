/** Finding, downloading and deleting what the portal knows about one person, against the real database. Everybody here is made up. */
import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), DOVE = "dove-personal";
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
type Row = { place: string; id: string; kind: string; title: string; why: string; via: string | null; sure: boolean; action: string };
type Terms = { names?: string[]; emails?: string[]; phones?: string[] };
const id: Record<string, string> = {}, key: Record<string, string> = {}, password = randomUUID();
const ANA: Terms = { names: ["Ana Žerić"], emails: ["ana.zeric@erase.test"], phones: ["+351 912 345 678"] };
const find = async (terms: Terms, who = "ada") => (await must("rpc/personal_find", key[who], { terms })) as { rows: Row[]; seen: string };
const erase = (terms: Terms, rows: { place: string; id: string }[], seen: string, who = "ada") => rest("rpc/personal_erase", key[who], { terms, chosen: rows.map(({ place, id }) => ({ place, id })), seen, reason: "asked" });
const business = async (x: string) => (await must(`business_records?id=eq.${x}&select=data,version`, SERVICE))[0] as { data: Record<string, unknown>; version: number } | undefined;
const put = (kind: string, x: string, data: object) => must("business_records", SERVICE, { kind, id: x, scope_id: DOVE, data: { id: x, ...data } });
const act = { by: "x", at: "2026-12-01T10:00:00.000Z" };

const TALK = randomUUID(), ROOM = `c-${DOVE}`, DM = `d-${DOVE}`, CV = randomUUID(), SIGNED = randomUUID(), OTHER = randomUUID();
const candidate = { name: "Ana Žerić", email: "ana.zeric@erase.test", phone: "+351 912 345 678" };
const application = { vacancyId: "vperson", candidateId: "nperso1", stage: "interview", caseId: null, reviews: [{ id: "r1", ...act, score: 3, text: "Good" }], offers: [], answers: ["Yes"], experience: "Ten years", history: [] };
beforeAll(async () => {
  await must("scopes", SERVICE, { id: DOVE, name: "Dove" });
  for (const [name, full] of [["ada", "Ada Admin"], ["ben", "Ben Boss"], ["cora", "Cora Costa"]]) {
    id[name] = (await must("people", SERVICE, { name: full, email: `${name}@personal.test`, is_admin: name !== "cora" }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@personal.test`, password, email_confirm: true });
    key[name] = (await call(AUTH_URL, "token?grant_type=password", "", { email: `${name}@personal.test`, password })).data.access_token;
  }
  await must("memberships", SERVICE, { person_id: id.cora, scope_id: "company", preset_id: "full" });
  const guest = await call(AUTH_URL, "admin/users", SERVICE, { email: "ana.zeric@erase.test", password, email_confirm: true, app_metadata: { guest: true } });
  id.guest = guest.data.id;
  await put("candidate", "nperso1", candidate);
  await put("application", "aperso1", { code: "APP-1", ...application });
  await put("slot", "lperso1", { vacancyId: "vperson", at: "2027-01-05T10:00", applicationId: "aperso1" });
  await put("outsider", "operso1", { name: "Ana Žerić", email: "ana.zeric@erase.test" });
  await put("access", "xperso1", { contactId: "operso1", role: "candidate", scope: DOVE, ref: "aperso1", sections: [], invitations: [], activated: null, ended: null });
  await put("reading", "gperso1", { accessId: "xperso1", key: "x", at: act.at });
  await must("portal_keys", SERVICE, { key_hash: "1".repeat(64), access_id: "xperso1", purpose: "invitation", n: 1, until: "2099-01-01T00:00:00Z" });
  await must("portal_drafts", SERVICE, { user_id: id.guest, vacancy_id: "vother1", draft: { phone: "912345678" } });
  await put("conversation", "sperso1", { guest: "Ana", topic: "Tickets", lines: [{ from: "guest", text: "Write to ana.zeric@erase.test, please.", ...act }] });
  await must("visitor_talks", SERVICE, { key_hash: "2".repeat(64), conversation_id: "sperso1" });
  await put("contact", "mperso1", { email: "ana.zeric@erase.test", phone: "+351912345678", market: "Lisbon", key: "k", interests: [{ scope: DOVE }], records: [{ id: "c1", channel: "email", granted: true }] });
  await put("profile", "mperso1", { name: "Ana Z.", market: "Lisbon" });
  await put("booking", "bperso1", { code: "ART-1", scope: DOVE, artist: "The Doves", contact: "ANA  ŽERIĆ", email: "Ana.Zeric@Erase.Test", fee: 900, history: [{ id: "h1", ...act, text: "Accepted by Ana Žerić", signed: { n: 1, name: "Ana Žerić", role: "Agent" } }] });
  await put("payment", "pperso1", { party: "Ana Žerić", title: "Fee, ana.zeric@erase.test", amount: 900, currency: "EUR" });
  // Two people with the same name, and names that only look alike.
  await put("journalist", "jperso2", { name: "Ana Žerić", route: "other@erase.test" });
  await put("promoter", "qperso3", { name: "Mariana Žerićka", email: "xana.zeric@erase.test", phone: "1351912345678" });
  await must("work", SERVICE, { id: "wk-personal", scope_id: DOVE, kind: "task", title: "Call Ana Žerić on 00351 912-345-678", status: "backlog", details: { text: "Her email:\nana.zeric@erase.test" } });
  await must("work_comments", SERVICE, { id: randomUUID(), work_id: "wk-personal", author_id: id.cora, text: "Ana Žerić did not answer" });
  await must("chat_rooms", SERVICE, [{ id: ROOM, kind: "channel", name: "dove", scope_id: DOVE, first_person: null, second_person: null }, { id: DM, kind: "dm", name: "", scope_id: null, first_person: id.ben, second_person: id.cora }]);
  await must("chat_messages", SERVICE, [{ id: randomUUID(), room_id: ROOM, author_id: id.cora, text: "ana.zeric@erase.test wrote", at: act.at, step: 1 }, { id: randomUUID(), room_id: DM, author_id: id.cora, text: "Secret: ana.zeric@erase.test", at: act.at, step: 1 }]);
  await must("janus_talks", SERVICE, { id: TALK, person_id: id.cora, title: "Ask about ana.zeric@erase.test", session_id: "s-personal" });
  await must("files", SERVICE, [{ id: CV, name: "cv.pdf", size: 5, type: "application/pdf", sha256: "a".repeat(64), guest_id: id.guest, ready_at: act.at }, { id: SIGNED, name: "signed.pdf", size: 5, type: "application/pdf", sha256: "a".repeat(64), guest_id: id.guest, ready_at: act.at },
    { id: OTHER, name: "Photo of Ana Žerić.jpg", size: 5, type: "image/jpeg", sha256: "a".repeat(64), guest_id: null, ready_at: act.at }]);
  await must("file_uses", SERVICE, [{ file_id: CV, place: "business", record_id: "application:aperso1" }, { file_id: SIGNED, place: "business", record_id: "case:cperso1" }]);
  const change = (kind: string, record_id: string, before: object | null, after: object) => ({ scope_id: DOVE, kind, record_id, before, after });
  await must("record_changes", SERVICE, [change("application", "aperso1", null, application), change("booking", "bperso1", null, { contact: "Ana Žerić", fee: 900 }), change("vendor", "zperson", null, { email: "ana.zeric@erase.test" }), change("journalist", "jperso2", null, { name: "Ana Žerić" }), change("payment", "pperso1", null, { party: "Ana Žerić", title: "ana.zeric@erase.test" })]);
});
afterAll(async () => {
  await must(`business_records?scope_id=eq.${DOVE}`, SERVICE, undefined, "DELETE"); await must(`work?scope_id=eq.${DOVE}`, SERVICE, undefined, "DELETE"); await must(`chat_rooms?id=in.(${ROOM},${DM})`, SERVICE, undefined, "DELETE");
  await must("retention?category=neq.x", SERVICE, { months: null, owner_id: null }, "PATCH");
});

it("lets only administrators look and delete, and never an agent", async () => {
  const calls: [string, object][] = [["personal_people", { words: "ana" }], ["personal_find", { terms: ANA }], ["personal_export", { terms: ANA, chosen: [] }], ["personal_erase", { terms: ANA, chosen: [], seen: "", reason: "asked" }], ["personal_state", { brief: false }], ["set_retention", { part: "visitors", new_months: 12, new_owner: null }]];
  for (const [fn, x] of calls) {
    expect(said(await rest(`rpc/${fn}`, key.cora, x)), fn).toBe("403 Only administrators can do this.");
    for (const k of [ANON, OUTSIDE]) expect((await rest(`rpc/${fn}`, k, x)).status, fn).toBeGreaterThanOrEqual(401);
    expect(said(await rest(`rpc/${fn}`, key.ada, x, "POST", { "x-with-janus": "1" })), fn).toBe("403 Only a person can do this.");
  }
  for (const t of ["erasures", "erased_records", "erased_files", "retention"]) for (const k of [key.ada, key.cora, ANON, OUTSIDE]) expect((await rest(t, k)).status, t).toBeGreaterThanOrEqual(401);
});

it("finds people by a part of the name, the email or the phone number", async () => {
  const people = (words: string) => must("rpc/personal_people", key.ada, { words }) as Promise<{ name: string; email: string; kinds: string[] }[]>;
  const ana = (await people("zeric@erase")).find((p) => p.email === "ana.zeric@erase.test")!;
  expect(ana.kinds).toEqual(expect.arrayContaining(["booking", "candidate", "contact", "outsider"]));
  expect((await people("912 345 678")).some((p) => p.email === "ana.zeric@erase.test")).toBe(true);
  expect((await people("%%%"))).toEqual([]);
  expect(said(await rest("rpc/personal_people", key.ada, { words: "a" }))).toBe("422 Enter at least 3 letters.");
  for (const [terms, why] of [[{ names: ["A"] }, "A name needs at least 3 letters."], [{ emails: ["ana"] }, "One of these is not an email address."], [{ phones: ["123"] }, "A phone number needs at least 7 digits."], [{}, "Enter a name, an email or a phone number."]] as const) expect(said(await rest("rpc/personal_find", key.ada, { terms }))).toBe(`422 ${why}`);
});

it("shows what belongs to the person, what came along, and what only has the same name", async () => {
  const { rows } = await find(ANA), got = Object.fromEntries(rows.map((r) => [r.place === "business" ? r.id : r.place === "file" ? r.title : r.kind, `${r.sure ? "sure" : "ask"} ${r.action}`]));
  expect(got).toEqual({
    "candidate:nperso1": "sure delete", "application:aperso1": "sure delete", "outsider:operso1": "sure delete", "access:xperso1": "sure delete", "reading:gperso1": "sure delete", signin: "sure delete", draft: "sure delete",
    "conversation:sperso1": "sure delete", "contact:mperso1": "sure clean", "profile:mperso1": "sure delete", "booking:bperso1": "sure clean", "payment:pperso1": "sure keep", "journalist:jperso2": "ask clean",
    task: "sure clean", comment: "ask clean", message: "sure clean", "private message": "sure clean", janus: "sure delete", "cv.pdf": "sure delete", "signed.pdf": "ask delete", "Photo of Ana Žerić.jpg": "ask clean",
  });
  // What is private stays private: no words of it, and not who wrote it.
  expect(rows.filter((r) => ["private message", "janus"].includes(r.kind)).map((r) => r.title)).toEqual(["", ""]);
  expect(JSON.stringify(rows)).not.toContain("Secret");
});

it("does not take an ordinary word for a name", async () => {
  await put("story", "yperso1", { title: "Will it rain?", text: "It will. Ask Will." });
  const r = await find({ names: ["Will"] }), mine = r.rows.filter((x) => x.id === "story:yperso1");
  expect(mine).toMatchObject([{ why: "name", sure: false }]);
  expect(said(await erase({ names: ["Will"] }, mine, r.seen))).toBe("");
  expect((await business("yperso1"))!.data.text).toMatch(/^It will\. Ask Deleted person \d+\.$/);
});

it("gives a download without what colleagues wrote in private", async () => {
  const { rows } = await find(ANA), all = await must("rpc/personal_export", key.ada, { terms: ANA, chosen: rows });
  expect(all.hidden).toBe(2);
  expect(JSON.stringify(all)).not.toContain("Secret");
  expect(all.rows.find((r: Row) => r.id === "booking:bperso1").body).toMatchObject({ fee: 900 });
  expect(all.rows.find((r: Row) => r.id === CV)).toMatchObject({ size: 5 });
  expect((await must("access_changes?table_name=eq.personal_data&select=after", key.ada))[0].after).toMatchObject({ by: id.ada });
});

let log: Record<string, unknown>, number: number;
const before: Record<string, unknown> = {};
it("deletes the person everywhere, and leaves the rest", async () => {
  const { rows, seen } = await find(ANA), chosen = rows.filter((r) => r.sure && r.action !== "keep");
  expect(said(await erase(ANA, chosen, "old"))).toBe("409 Something changed since you looked. Look at the list again.");
  expect(said(await erase(ANA, [], seen))).toBe("422 Choose at least one thing to delete.");
  for (const x of ["nperso1", "aperso1", "bperso1", "mperso1"]) before[x] = (await business(x))!.data;
  const signIn = async () => (await call(AUTH_URL, "token?grant_type=password", "", { email: "ana.zeric@erase.test", password })).status;
  expect(await signIn()).toBe(200);
  const r = await erase(ANA, chosen, seen);
  expect(said(r)).toBe("");
  ({ number, log } = r.data);
  const label = `Deleted person ${number}`;
  expect(r.data.files).toEqual([CV]);
  expect(r.data.sessions).toEqual([{ person: id.cora, session: "s-personal" }]);
  for (const x of ["nperso1", "aperso1", "operso1", "xperso1", "gperso1", "sperso1"]) expect(await business(x), x).toBeUndefined();
  for (const t of [`portal_keys?access_id=eq.xperso1`, `portal_drafts?user_id=eq.${id.guest}`, `visitor_talks?conversation_id=eq.sperso1`, `janus_talks?id=eq.${TALK}`, `files?id=eq.${CV}`]) expect(await must(t, SERVICE), t).toEqual([]);
  expect(await signIn()).toBe(400);
  expect(await must("rpc/test_sign_in_log", SERVICE, { email: "ana.zeric@erase.test" })).toBe(0);
  expect((await business("lperso1"))!.data.applicationId).toBeNull();
  const booking = (await business("bperso1"))!;
  expect(booking).toMatchObject({ version: 2, data: { contact: label, email: "deleted@deleted.invalid", fee: 900, artist: "The Doves", history: [{ text: `Accepted by ${label}`, signed: { name: "Ana Žerić", role: "Agent" } }] } });
  expect((await must("business_records?kind=eq.contact&id=eq.mperso1", SERVICE))[0].data).toEqual({ id: "mperso1", email: "deleted-mperso1@deleted.invalid", phone: "", interests: [], records: [] });
  expect((await must("work?id=eq.wk-personal", SERVICE))[0]).toMatchObject({ title: `Call ${label} on [deleted]`, details: { text: "Her email:\ndeleted@deleted.invalid" }, version: 2 });
  // Accounting, a namesake, and names that only look alike.
  expect((await business("pperso1"))).toMatchObject({ version: 1, data: { party: "Ana Žerić" } });
  expect((await business("jperso2"))!.data.name).toBe("Ana Žerić");
  expect((await business("qperso3"))!.data).toMatchObject({ name: "Mariana Žerićka", email: "xana.zeric@erase.test", phone: "1351912345678" });
  const history = Object.fromEntries((await must(`record_changes?scope_id=eq.${DOVE}&select=record_id,before,after`, SERVICE)).map((c: { record_id: string }) => [c.record_id, c]));
  expect(history).toMatchObject({ aperso1: { before: null, after: null }, bperso1: { after: { contact: label, fee: 900 } }, zperson: { after: { email: "deleted@deleted.invalid" } }, jperso2: { after: { name: "Ana Žerić" } }, pperso1: { after: { party: "Ana Žerić" } } });
  // The log says what, and not who.
  expect(JSON.stringify(log)).not.toMatch(/žeri|erase\.test|912345678/i);
  expect(log).toMatchObject({ reason: "asked", by_person: id.ada, left_out: [] });
  expect((await find(ANA)).rows.filter((x) => x.sure && x.action !== "keep")).toEqual([]);
});

it("does not let a browser that was away bring a record back", async () => {
  const r = await rest("business_records", SERVICE, { kind: "candidate", id: "nperso1", scope_id: DOVE, data: { id: "nperso1", ...candidate } });
  expect(said(r)).toBe("410 This was deleted.");
});

it("does the same again after an old backup was restored", async () => {
  // The database as it was: the records are back, and nobody knows about the deletion.
  await must("erased_records?id=neq.x", SERVICE, undefined, "DELETE"); await must("erased_files?offsite_gone_at=is.null", SERVICE, undefined, "DELETE"); await must(`erasures?id=eq.${number}`, SERVICE, undefined, "DELETE");
  await must("business_records?kind=eq.contact&id=eq.mperso1", SERVICE, undefined, "DELETE"); await must("business_records?kind=eq.booking&id=eq.bperso1", SERVICE, undefined, "DELETE");
  for (const [kind, x] of [["candidate", "nperso1"], ["application", "aperso1"], ["booking", "bperso1"], ["contact", "mperso1"]]) await must("business_records", SERVICE, { kind, id: x, scope_id: DOVE, data: before[x] });
  await must("files", SERVICE, { id: CV, name: "cv.pdf", size: 5, type: "application/pdf", sha256: "a".repeat(64), guest_id: null, ready_at: act.at });
  await must("file_uses", SERVICE, { file_id: CV, place: "business", record_id: "application:aperso1" });
  expect(await must("rpc/test_repeat", SERVICE, { log })).toBe("deleted again");
  expect([await business("nperso1"), await business("aperso1")]).toEqual([undefined, undefined]);
  expect((await business("bperso1"))!.data).toMatchObject({ contact: `Deleted person ${number}`, email: "deleted@deleted.invalid" });
  expect((await business("jperso2"))!.data.name).toBe("Ana Žerić");
  expect(await must(`erased_files?select=id,erasure`, SERVICE)).toEqual([{ id: CV, erasure: number }]);
  expect(await must("rpc/test_repeat", SERVICE, { log })).toBe("already done");
  expect(await must("rpc/test_repeat", SERVICE, { log: { ...log, key: randomUUID(), rows: [] } })).toMatch(/^nobody found/);
});

it("keeps the agreement of somebody who was hired, without the rest of the application", async () => {
  await put("candidate", "nperso4", { name: "Ivo Nobody", email: "ivo@erase.test", phone: "" });
  const offer = (n: number, answer: string) => ({ n, ...act, fee: 100 * n, terms: "For Ivo Nobody", answer, note: "" });
  await put("application", "aperso4", { ...application, candidateId: "nperso4", stage: "hired", caseId: "cperso4", offers: [offer(1, "declined"), offer(2, "accepted")] });
  const cv = randomUUID(), kept = randomUUID(), use = (file_id: string, record_id: string) => must("file_uses", SERVICE, { file_id, place: "business", record_id });
  for (const x of [cv, kept]) { await must("files", SERVICE, { id: x, name: "paper.pdf", size: 5, type: "application/pdf", sha256: "a".repeat(64), ready_at: act.at }); await use(x, "application:aperso4"); }
  await use(kept, "case:cperso4");
  const terms = { names: ["Ivo Nobody"], emails: ["ivo@erase.test"] }, { rows, seen } = await find(terms);
  expect(rows.map((r) => `${r.kind} ${r.action}`).sort()).toEqual(["application clean", "candidate clean", "file delete"]);
  const r = await erase(terms, rows, seen), label = `Deleted person ${r.data.number}`;
  expect(r.data.files).toEqual([cv]);
  expect((await business("nperso4"))!.data).toMatchObject({ name: label, email: "deleted@deleted.invalid" });
  expect((await business("aperso4"))!.data).toMatchObject({ caseId: "cperso4", reviews: [], experience: "", answers: [""], offers: [{ n: 2, fee: 200, terms: `For ${label}`, answer: "accepted" }] });
});

it("deletes a colleague, but what they did keeps an author", async () => {
  await must("profiles", SERVICE, { id: id.cora, data: { whatsapp: "+351 900 000 111" } });
  // A card that only mentions somebody belongs to somebody else.
  await must("profiles", SERVICE, { id: id.ben, data: { away: "Ask cora@personal.test" } });
  const terms = { names: ["Cora Costa"], emails: ["cora@personal.test"] }, { rows, seen } = await find(terms);
  expect(rows.filter((r) => r.kind === "staff")).toHaveLength(2);
  const r = await erase(terms, rows, seen), label = `Deleted person ${r.data.number}`;
  expect(said(r)).toBe("");
  expect((await must(`people?id=eq.${id.cora}`, SERVICE))[0]).toMatchObject({ name: label, active: false, is_admin: false, user_id: null });
  expect((await must(`people?id=eq.${id.ben}`, SERVICE))[0]).toMatchObject({ name: "Ben Boss", active: true });
  expect((await must(`profiles?id=in.(${id.ben},${id.cora})&select=id,data`, SERVICE))).toEqual([{ id: id.ben, data: { away: "Ask deleted@deleted.invalid" } }]);
  expect((await must("work_comments?work_id=eq.wk-personal", SERVICE))[0].author_id).toBe(id.cora);
  expect((await call(AUTH_URL, "token?grant_type=password", "", { email: "cora@personal.test", password })).status).toBe(400);
  expect(JSON.stringify(await must("access_changes?table_name=in.(people,memberships)", key.ada))).not.toContain("cora@personal.test");
  const me = { emails: ["ada@personal.test"] }, mine = await find(me);
  expect(said(await erase(me, mine.rows, mine.seen))).toBe("422 You cannot delete yourself. Ask another administrator.");
});

it("says what is older than the period, and deletes nothing by itself", async () => {
  await put("conversation", "sperso9", { guest: "Uma Guest", topic: "Parking", lines: [] });
  await must("business_records?id=eq.sperso9", SERVICE, { updated_at: "2025-01-01T00:00:00Z" }, "PATCH");
  const state = async () => (await must("rpc/personal_state", key.ada, { brief: false })) as { periods: { category: string; months: number | null; ownerId: string | null; older: number; oldest: { name: string }[] }[]; past: { number: number; deleted: number; offsite: number }[] };
  const visitors = async () => (await state()).periods.find((p) => p.category === "visitors");
  expect(await visitors()).toMatchObject({ months: null, older: 0 });
  expect(said(await rest("rpc/set_retention", key.ada, { part: "visitors", new_months: 0, new_owner: null }))).toBe("422 Choose between 1 month and 20 years.");
  expect(said(await rest("rpc/set_retention", key.ada, { part: "visitors", new_months: 12, new_owner: id.cora }))).toBe("422 Only an administrator can look after this.");
  await must("rpc/set_retention", key.ada, { part: "visitors", new_months: 12, new_owner: id.ben });
  expect(await visitors()).toMatchObject({ months: 12, ownerId: id.ben, older: 1, oldest: [{ name: "Uma Guest" }] });
  expect([await must("rpc/personal_state", key.ben, { brief: true }), await must("rpc/personal_state", key.ada, { brief: true })]).toEqual([{ older: 1 }, { older: 0 }]);
  expect(await business("sperso9")).toBeDefined();
  expect((await state()).past.find((p) => p.number === number)).toMatchObject({ offsite: 1 });
});
