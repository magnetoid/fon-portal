/** The six portals of people outside FoN against the real database: links, sign-in, what each of them sees, and every answer they can send. */
import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Act } from "@/data/cases";
import { signInAs } from "@/data/me";
import { endAccess, invite, inviteAgain, setSections, writeArrival, type Access, type InviteInput, type Portal, type Role, type Section, type Sources } from "@/data/portal";
import { EMPTY_PORTAL } from "@/data/portal-sample";
import type { ActionName, InputOf } from "@/data/portal-actions";
import { businessEntries, isBusinessInput, toBusiness, toBusinessEntry, toBusinessInput, whyNotSaved, type Business, type SavedBusiness } from "@/data/shared-business";
import { draftWords, drawPage, runAction, todayAtFon, type Loaded } from "@/lib/outside";
import { real, realRecords, toRows } from "./outside-records";

const { AUTH_URL, REST_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
function token(role: string) {
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
}
const SERVICE = token("service_role"), OUTSIDE = token("fon_outside"), ANON = token("anon"), TODAY = todayAtFon(), QUAY = "quay-out", REEF = "reef-out";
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
const said = (r: { status: number; data: { message?: string } | null }) => [r.status, r.data?.message];
const password = randomUUID();
const signIn = (email: string, secret: string = password) => call(AUTH_URL, "token?grant_type=password", "", { email, password: secret });
const id: Record<string, string> = {}, key: Record<string, string> = {}, guest: Record<string, string> = {};
const GONE = "This link does not work with this email address. Check the address, or ask your FoN contact for a new link.";

/* ---------- As staff ---------- */

let all: Business, tick = 0;
const act = (who: string): Act => ({ by: id[who], at: new Date(Date.now() - 600_000 + tick++ * 1000).toISOString() });
const ok = <T,>(x: T | string): T => { if (typeof x === "string") throw new Error(x); return x; };
const see = async (who: string) => (await must("rpc/my_business", key[who], {})) as SavedBusiness[];
const reload = async () => { all = toBusiness((await see("kim")).map(toBusinessEntry), realRecords(id.kim, QUAY, REEF).growth); };
const d = (): Sources => ({ ...all, portal: all.growth.portal, commercial: all.growth.commercial, finance: all.growth.finance, episodes: [] });
/** Sends what a change of the portal made, the way the browser of a member of staff does. */
async function save(who: string, next: Portal | string) {
  const now = new Map((await see(who)).map((x) => [x.id, x])), was = new Set(businessEntries(all));
  const changed = businessEntries({ ...all, growth: { ...all.growth, portal: ok(next) } }).filter((e) => !was.has(e)).map((e) => {
    const x = JSON.parse(JSON.stringify(toBusinessInput(e, now.get(e.id)?.version ?? 0)));
    expect(isBusinessInput(x), JSON.stringify(x)).toBe(true);
    expect(whyNotSaved(e.kind, now.get(e.id)?.record ?? null, x.record, id[who])).toBe("");
    return x;
  });
  const r = await rest("rpc/save_business", key[who], { entries: changed });
  await reload();
  return r;
}
const asKim = <T,>(run: () => T) => { signInAs({ id: id.kim, name: "Kim", title: "", isAdmin: false, events: [], colleagues: [] }); try { return run(); } finally { signInAs(null); } };
const input = (role: Role, ref: string, email: string, more: Partial<InviteInput> = {}): InviteInput => ({ name: email.split("@")[0], email, role, scope: QUAY, ref: real(ref), sections: [], ...more });
const find = (email: string, ref: string) => all.growth.portal.accesses.findLast((a) => a.ref === real(ref) && all.growth.portal.contacts.find((c) => c.id === a.contactId)?.email === email)!;
async function invited(role: Role, ref: string, email: string, more: Partial<InviteInput> = {}): Promise<Access> {
  const r = await save("kim", asKim(() => invite(d(), input(role, ref, email, more), TODAY, act("kim"))));
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  return find(email, ref);
}
async function link(access: string, who = "kim") {
  const hash = createHash("sha256").update(randomBytes(32)).digest("hex"), r = await rest("rpc/make_portal_link", key[who], { access, hash });
  return { hash, r };
}

/* ---------- As the person outside ---------- */

const look = (hash: string, mail: string) => rest("rpc/outside_look", OUTSIDE, { hash, mail });
const enter = (hash: string, mail: string, secret: string = password) => rest("rpc/outside_enter", OUTSIDE, { hash, mail, secret });
async function inside(role: Role, ref: string, email: string, more: Partial<InviteInput> = {}) {
  const a = await invited(role, ref, email, more), { hash, r } = await link(a.id);
  expect(r.status, JSON.stringify(r.data)).toBe(200);
  if (guest[email]) expect((await rest("rpc/outside_accept", OUTSIDE, { guest: guest[email], hash })).status).toBe(204);
  else {
    expect((await enter(hash, email)).status).toBe(204);
    const s = await signIn(email);
    expect(s.status, JSON.stringify(s.data)).toBe(200);
    guest[email] = s.data.user.id;
    key[email] = s.data.access_token;
  }
  await reload();
  return a.id;
}
const load = async (email: string) => (await must("rpc/outside_load", OUTSIDE, { guest: guest[email] })) as Loaded;
const page = async (email: string, access = "") => drawPage(await load(email), access);
const seen = async (email: string, access: string) => (await page(email, access)).view!;
async function does<N extends ActionName>(email: string, access: string, name: N, x: InputOf<N>): Promise<string> {
  const entries = runAction(await load(email), access, name, x);
  if (typeof entries === "string") return entries;
  const r = await rest("rpc/outside_save", OUTSIDE, { guest: guest[email], access, entries });
  return r.status === 204 ? "" : `${r.status} ${r.data?.message}`;
}

beforeAll(async () => {
  await must("scopes", SERVICE, [{ id: QUAY, name: "Quay" }, { id: REEF, name: "Reef" }]);
  // Kim runs both events. Lou runs only the reef. Vic looks after suppliers at the quay and reads the arrival instructions.
  for (const name of ["kim", "lou", "vic"]) {
    id[name] = (await must("people", SERVICE, { name, email: `${name}@staff.test` }))[0].id;
    await call(AUTH_URL, "admin/users", SERVICE, { email: `${name}@staff.test`, password, email_confirm: true });
    key[name] = (await signIn(`${name}@staff.test`)).data.access_token;
  }
  await must("memberships", SERVICE, [{ person_id: id.kim, scope_id: QUAY, preset_id: "full" }, { person_id: id.kim, scope_id: REEF, preset_id: "full" }, { person_id: id.kim, scope_id: "company", preset_id: "full" }, { person_id: id.lou, scope_id: REEF, preset_id: "full" }, { person_id: id.vic, scope_id: QUAY, preset_id: "local-hero" }]);
  await must("grants", SERVICE, ["read", "edit"].map((right) => ({ scope_id: QUAY, person_id: id.vic, preset_id: null, function_name: "Vendors & venue", right, allowed: true })));
  await must("business_records", SERVICE, toRows(realRecords(id.kim, QUAY, REEF), QUAY));
  await reload();
  expect((await save("kim", asKim(() => writeArrival(d(), QUAY, 0, "Come through the river gate.", act("kim"))))).status).toBe(200);
});

// The sign-in tests run next in the same database and look at all exceptions.
afterAll(() => must(`grants?scope_id=eq.${QUAY}`, SERVICE, undefined, "DELETE"));

it("lets staff invite only for work they look after, and never to a colleague", async () => {
  const a = await invited("vendor", "v1", "first@hire.test"), without = { ...all.growth.portal, contacts: all.growth.portal.contacts.filter((c) => c.id !== a.contactId), accesses: [] };
  const all0 = async (who: string) => (await see(who)).filter((x) => ["outsider", "access", "arrival"].includes(x.kind)).map((x) => x.kind).sort();
  expect([await all0("kim"), await all0("vic"), await all0("lou")]).toEqual([["access", "arrival", "outsider"], ["access", "arrival", "outsider"], []]);
  // A person without anything to see, a colleague, a second time the same, and somebody else's application.
  expect(without.accesses).toEqual([]);
  const entries = asKim(() => (ok(invite(d(), input("vendor", "v3", "x@hire.test"), TODAY, act("kim")))));
  const wire = (p: Portal) => businessEntries({ ...all, growth: { ...all.growth, portal: p } }).filter((e) => !businessEntries(all).includes(e)).map((e) => JSON.parse(JSON.stringify(toBusinessInput(e, 0))));
  const [person, access] = wire(entries), send = async (who: string, ...x: object[]) => said(await rest("rpc/save_business", key[who], { entries: x }));
  expect(await send("kim", person)).toEqual([422, "Choose what this person may see."]);
  expect((await send("kim", { ...person, record: { ...person.record, email: "lou@staff.test" } }, access))[1]).toMatch(/works at FoN/);
  expect((await send("lou", person, access))[0]).toBe(403);
  expect((await send("kim", person, { ...access, record: { ...access.record, activated: act("kim").at } }))[0]).toBe(422);
  expect((await send("kim", person, { ...access, record: { ...access.record, ref: "vzzzzzz" } }))[0]).toBe(424);
  expect((await send("kim", person, { ...access, record: { ...access.record, role: "partner", ref: real("c3") } }))[1]).toMatch(/another event/);
  expect((await send("kim", person, { ...access, record: { ...access.record, role: "candidate", ref: real("a3") } }))[1]).toMatch(/email from the application/);
  expect((await send("kim", person, { ...access, record: { ...access.record, invitations: [{ ...access.record.invitations[0], until: "2099-01-01" }] } }))[0]).toBe(422);
  const twice = { ...access, record: { ...access.record, contactId: a.contactId, ref: a.ref } };
  expect((await send("kim", twice))[1]).toMatch(/already has this access/);
  // Only the person outside confirms what they read.
  expect((await send("kim", { kind: "reading", version: 0, record: { id: "qbcdfgh", accessId: a.id, key: "x", at: act("kim").at } }))[0]).toBe(424);
});

it("opens with the newest link and the right email only, once, and says nothing else", async () => {
  const mail = "links@hire.test", a = await invited("vendor", "v3", mail), first = await link(a.id), second = await link(a.id);
  expect([first.r.status, second.r.status, (await link(a.id, "lou")).r.status, (await link("ezzzzzz")).r.status]).toEqual([200, 200, 403, 424]);
  for (const r of [await look(first.hash, mail), await look(second.hash, "other@hire.test"), await look("0".repeat(64), mail), await enter(first.hash, mail)]) expect(said(r)).toEqual([404, GONE]);
  const shown = await look(second.hash, ` ${mail.toUpperCase()} `);
  expect([shown.status, shown.data.known, shown.data.purpose, drawPage(shown.data, a.id).places[0].title]).toEqual([200, false, "invitation", "Paper Tide Print"]);
  expect([(await enter(second.hash, mail, "short"))?.status, (await enter(second.hash, mail, "é".repeat(40))).status]).toEqual([422, 422]);
  // A new invitation ends the link of the one before it, and an old one works no more. The work behind it stays.
  expect((await save("kim", asKim(() => inviteAgain(all.growth.portal, a.id, TODAY, act("kim"))))).status).toBe(200);
  expect(said(await look(second.hash, mail))).toEqual([404, GONE]);
  const last = await link(a.id);
  await must(`portal_keys?access_id=eq.${a.id}`, SERVICE, { until: "2026-01-01T00:00:00Z" }, "PATCH");
  expect(said(await enter(last.hash, mail))).toEqual([404, GONE]);
  const fresh = await link(a.id);
  expect((await enter(fresh.hash, mail)).status).toBe(204);
  expect(said(await enter(fresh.hash, mail))).toEqual([404, GONE]);
  await reload();
  const now = find(mail, "v3");
  expect([!!now.activated, now.invitations.length]).toEqual([true, 2]);
  const version = (await see("kim")).find((x) => x.id === `access:${a.id}`)!.version;
  expect(said(await rest("rpc/save_business", key.kim, { entries: [{ kind: "access", version, record: { ...now, activated: null } }] }))).toEqual([422, "What was already sent or written down cannot change."]);
  // Nobody but the server of the portal gets this far, and the hash is all that is kept.
  for (const k of [ANON, key.kim]) for (const [f, x] of [["outside_look", { hash: fresh.hash, mail }], ["outside_enter", { hash: fresh.hash, mail, secret: password }], ["outside_load", { guest: randomUUID() }]] as const) expect([401, 403, 404]).toContain((await rest(`rpc/${f}`, k, x)).status);
  expect([401, 403]).toContain((await rest("portal_keys", key.kim)).status);
  for (const t of ["people", "business_records", "portal_keys", "rpc/my_business"]) expect([401, 403, 404], t).toContain((await rest(t, OUTSIDE)).status);
});

it("gives a guest nothing by themselves: no staff rights and no table", async () => {
  const mail = "alone@hire.test";
  await inside("vendor", "v1", mail);
  const k = key[mail];
  for (const f of ["my_business", "colleagues"]) { const r = await rest(`rpc/${f}`, k, {}); expect(r.status >= 400 || JSON.stringify(r.data) === "[]", f).toBe(true); }
  for (const t of ["people", "events", "scopes", "memberships", "work", "business_records"]) { const r = await rest(t, k); expect(r.status >= 400 || r.data.length === 0, t).toBe(true); }
  expect([401, 403, 404]).toContain((await rest("rpc/outside_load", k, { guest: guest[mail] })).status);
  // Without the mark of a guest, or with the number of staff, there is no portal.
  for (const x of [randomUUID(), id.kim]) expect((await rest("rpc/outside_load", OUTSIDE, { guest: x })).status).toBe(401);
});

it("Local Hero: sends papers and reads the arrival instructions", async () => {
  const mail = "lead@casa.test", a = await inside("local-hero", "c6", mail), v = await seen(mail, a);
  expect([v.title, v.work!.id, v.arrival!.text]).toEqual(["Casa do Cais", real("c6"), "Come through the river gate."]);
  const item = v.work!.items.find((i) => i.title === "Local crew list")!;
  expect(await does(mail, a, "send", { itemId: item.id, seen: 0, text: "Twelve people", link: "" })).toBe("");
  expect(await does(mail, a, "send", { itemId: item.id, seen: 0, text: "Twice", link: "" })).toMatch(/already sent/);
  expect(await does(mail, a, "say", { text: "See you there" })).toBe("");
  const other = v.work!.items.find((i) => i.title === "Venue and access plan")!;
  expect([await does(mail, a, "stuck", { itemId: other.id, text: "The city is closed" }), await does(mail, a, "read", { key: v.arrival!.key })]).toEqual(["", ""]);
  const now = await seen(mail, a), c = (await see("kim")).find((x) => x.id === `case:${real("c6")}`)!.record as Business["cases"][number];
  expect([now.work!.items.find((i) => i.id === item.id)!.revisions[0].receipt.length > 3, !!now.arrival!.confirmed, c.items.find((i) => i.id === item.id)!.revisions[0].by, c.messages.at(-1)!.text]).toEqual([true, true, "party", "See you there"]);
  // The team sees who sent it, by the number of the person.
  const [change] = await must(`record_changes?kind=eq.case&record_id=eq.${real("c6")}&outsider=not.is.null&order=id.desc&limit=1`, SERVICE);
  expect([change.person_id, change.outsider]).toEqual([null, find(mail, "c6").contactId]);
});

it("candidate: offer, case, hours, and another role", async () => {
  const leo = "leo.marsh@example.com", a = await inside("candidate", "a4", leo);
  expect(await does(leo, a, "offer", { n: 1, kind: "change", change: "" })).toMatch(/Say what should change/);
  expect(await does(leo, a, "offer", { n: 1, kind: "accepted", change: "" })).toBe("");
  const v = await seen(leo, a);
  expect([v.candidate!.seen.status, v.work!.items.some((i) => i.title === "Signed contract")]).toEqual(["Accepted", true]);
  const words = { contactId: v.candidate!.contactId, vacancyId: real("v1"), phone: "", availability: "All summer", experience: "", portfolio: "", answers: ["Yes"] }, x = draftWords({ ...words, availability: "All" })!;
  expect((await rest("rpc/outside_draft", OUTSIDE, { guest: guest[leo], ...x })).status).toBe(204);
  expect([(await seen(leo, a)).candidate!.jobs.find((j) => j.id === real("v1"))!.draft!.availability, JSON.stringify(await see("kim")).includes('"availability":"All"')]).toEqual(["All", false]);
  expect(await does(leo, a, "apply", { draft: words })).toBe("");
  const p = await page(leo, a);
  expect([p.places.length, p.view!.candidate!.jobs.some((j) => j.id === real("v1"))]).toEqual([2, false]);
  const vale = "ana.vale@example.com", b = await inside("candidate", "a3", vale), [shift] = (await seen(vale, b)).candidate!.shifts;
  const hours = { shiftId: shift.id, start: "2026-12-20T10:00", end: "2026-12-20T18:00", pause: 30, expenses: 0, receipt: "", note: "" };
  expect([await does(vale, b, "hours", hours), await does(vale, b, "hours", { ...hours, pause: 45 }), await does(leo, a, "hours", hours)]).toEqual(["", "", "This changed in the meantime. Look at it again."]);
  const reed = "tomas.reed@example.com", c = await inside("candidate", "a2", reed), times = (await seen(reed, c)).candidate!.seen.times;
  expect(times.length).toBe(3);
  expect([await does(reed, c, "book", { slotId: times[0].id }), await does(reed, c, "write", { text: "Thank you" })]).toEqual(["", ""]);
  expect(await does(reed, c, "withdraw", {})).toBe("");
  expect((await seen(reed, c)).closed).toBe(true);
});

it("supplier: quote, question, order, solution and paper", async () => {
  const hire = "desk@hire.test", a = await inside("vendor", "v1", hire), v = await seen(hire, a), [p] = v.supplier!.list;
  const quote = { currency: "EUR", freight: 0, taxIncluded: false, taxRate: 23, leadDays: 5, validUntil: "2099-01-01", terms: "", note: "", link: "", lines: p.seen.lines.map((l) => ({ lineId: l.id, quantity: l.quantity, price: 10 })) };
  expect([await does(hire, a, "quote", { purchaseId: p.id, seen: p.seen.versions, quote: { ...quote, validUntil: "2020-01-01" } }), await does(hire, a, "quote", { purchaseId: p.id, seen: p.seen.versions, quote })]).toEqual(["Pick a day that has not passed.", ""]);
  expect([await does(hire, a, "ask", { purchaseId: p.id, text: "Which gate?" }), await does(hire, a, "paper", { title: "Insurance", link: "https://files.example/i", until: null })]).toEqual(["", ""]);
  expect(JSON.stringify(await page(hire, a))).not.toContain("Paper Tide");
  const print = "desk@print.test", b = await inside("vendor", "v3", print), [q] = (await seen(print, b)).supplier!.list, [o] = q.seen.orders;
  expect(await does(print, b, "order", { orderId: o.id, n: 2, kind: "accepted", note: "" })).toBe("");
  expect(await does(print, b, "fix", { orderId: o.id, problemId: o.problems[0].id, kind: "replacement", note: "Friday" })).toBe("");
  expect(await does(hire, a, "order", { orderId: o.id, n: 2, kind: "accepted", note: "" })).toBe("This changed in the meantime. Look at it again.");
});

it("artist and agent: an answer to the offer, an approval, and only the parts that were opened", async () => {
  const agent = "agent@north.test", a = await inside("artist", "b2", agent), b = await inside("artist", "b1", agent);
  expect((await page(agent)).places.map((x) => x.title).sort()).toEqual(["Kilo Waves", "Nova Prado"]);
  expect(await does(agent, a, "respond", { n: 3, kind: "accepted", change: {}, comment: "" })).toBe("This changed in the meantime. Look at it again.");
  expect(await does(agent, a, "respond", { n: 3, kind: "counter", change: { fee: 9000 }, comment: "A bit more" })).toBe("");
  expect(await does(agent, b, "approve", { approvalId: real("p2"), n: 1, kind: "approved", note: "" })).toBe("");
  const tour = "tour@nova.test", c = await inside("artist", "b1", tour, { sections: ["technical", "travel"] as Section[] }), v = await seen(tour, c);
  expect([v.artist!.offer, v.artist!.approvals, v.work!.talks, v.work!.items.some((i) => i.title === "Signed contract"), v.artist!.paid]).toEqual([null, [], false, false, []]);
  const hidden = (await seen(agent, b)).work!.items.find((i) => i.title === "Press photos and biography")!;
  for (const no of [await does(tour, c, "say", { text: "Hi" }), await does(tour, c, "send", { itemId: hidden.id, seen: 0, text: "x", link: "" }), await does(tour, c, "approve", { approvalId: real("p2"), n: 1, kind: "approved", note: "" })]) expect(no).toBe("This changed in the meantime. Look at it again.");
  expect((await save("kim", setSections(all.growth.portal, c, []))).status).toBe(200);
  expect((await seen(tour, c)).work!.talks).toBe(true);
});

it("partner and sponsor: their own item and proof, never a note of staff or another partner", async () => {
  const mail = "programme@harbour.test", a = await inside("partner", "c1", mail), v = await seen(mail, a), item = v.work!.items.find((i) => i.state === "returned")!;
  expect(await does(mail, a, "send", { itemId: item.id, seen: item.revisions.length, text: "Corrected", link: "" })).toBe("");
  const notes = all.cases.flatMap((c) => c.notes.map((n) => n.text)), text = JSON.stringify(await page(mail, a));
  expect(notes.length).toBeGreaterThan(0);
  for (const no of [...notes, "Sunny Drinks", "Casa do Cais", id.kim]) expect(text, no).not.toContain(no);
  const brand = "brand@sunny.test", b = await inside("sponsor", "o1", brand), s = (await seen(brand, b)).sponsor!, benefit = s.benefits.find((x) => x.proofs.length === 2)!;
  expect([await does(brand, b, "proof", { benefitId: benefit.id, n: 1, kind: "accepted", note: "" }), await does(brand, b, "proof", { benefitId: benefit.id, n: 2, kind: "accepted", note: "" })]).toEqual(["A newer proof was added. Look at that one.", ""]);
});

it("shows the same page from what the database picks as from everything there is", async () => {
  // Open jobs of every event are public, and Kim runs only two of the events.
  const everything = (await see("kim")) as SavedBusiness[];
  // The list of open jobs has no order of its own.
  const sorted = (v: ReturnType<typeof drawPage>["view"]) => v && { ...v, candidate: v.candidate && { ...v.candidate, jobs: v.candidate.jobs.toSorted((a, b) => a.id.localeCompare(b.id)) } };
  for (const [mail, guestId] of Object.entries(guest)) {
    const l = await load(mail), own = l.records.filter((r) => r.kind === "access" || r.kind === "outsider").map((r) => r.id);
    const full = { ...l, records: [...everything.filter((r) => r.kind !== "access" && r.kind !== "outsider"), ...l.records.filter((r) => own.includes(r.id) || (r.kind === "vacancy" && !everything.some((x) => x.id === r.id)))] };
    for (const p of drawPage(l, "").places) expect(sorted(drawPage(l, p.id).view), `${mail} ${guestId} ${p.title}`).toEqual(sorted(drawPage(full, p.id).view));
  }
});

it("refuses a made-up answer, whatever the server of the portal says", async () => {
  const hire = "desk@hire.test", a = find(hire, "v1").id, mine = (await load(hire)).records, order = (await see("kim")).find((x) => x.kind === "order")!;
  const send = async (...entries: object[]) => (await rest("rpc/outside_save", OUTSIDE, { guest: guest[hire], access: a, entries })).status;
  const vendor = mine.find((x) => x.kind === "vendor")!, record = vendor.record as { documents: object[] };
  expect(await send({ kind: "order", version: order.version, record: order.record })).toBe(403);
  expect(await send({ kind: "vendor", version: vendor.version, record: { ...record, name: "Other" } })).toBe(403);
  expect(await send({ kind: "vendor", version: vendor.version - 1, record })).toBe(409);
  expect(await send({ kind: "access", version: 0, record: { ...find(hire, "v1"), id: "ebcdfgh" } })).toBe(403);
  expect(await send({ kind: "case", version: 0, record: { ...all.cases[0], id: "cbcdfgh" } })).toBe(403);
  const other = find("desk@print.test", "v3").id;
  expect((await rest("rpc/outside_save", OUTSIDE, { guest: guest[hire], access: other, entries: [{ kind: "vendor", version: vendor.version, record }] })).status).toBe(403);
  expect(runAction(await load(hire), other, "say", { text: "Hi" })).toBe("You do not have access to this.");
});

it("sets a new password, and ends the old one and every sign-in with it", async () => {
  const mail = "desk@hire.test", a = find(mail, "v1"), next = randomUUID(), { hash, r } = await link(a.id), refresh = (await signIn(mail)).data.refresh_token;
  expect([r.data.purpose, (await look(hash, mail)).data.known]).toEqual(["password", true]);
  expect((await enter(hash, mail, next)).status).toBe(204);
  expect([(await signIn(mail)).status, (await signIn(mail, next)).status, (await call(AUTH_URL, "token?grant_type=refresh_token", "", { refresh_token: refresh })).status]).toEqual([400, 200, 400]);
  // An invitation to somebody who is in never touches their password.
  const again = await invited("partner", "c1", mail), l = await link(again.id);
  expect((await enter(l.hash, mail, randomUUID())).status).toBe(409);
  expect((await signIn(mail, next)).status).toBe(200);
  // Vic looks after suppliers only, so Vic cannot change a password that also opens a partner agreement.
  expect((await rest("rpc/outside_accept", OUTSIDE, { guest: guest[mail], hash: l.hash })).status).toBe(204);
  expect((await link(a.id, "vic")).r.status).toBe(403);
  // A link for somebody else does not open with this sign-in.
  const stranger = await link((await invited("partner", "c1", "new@harbour.test")).id);
  expect(said(await rest("rpc/outside_accept", OUTSIDE, { guest: guest[mail], hash: stranger.hash }))).toEqual([404, GONE]);
});

it("ends one access at once and keeps the rest, and turns nobody into staff by accident", async () => {
  const mail = "agent@north.test", a = find(mail, "b2");
  await reload();
  expect((await save("kim", endAccess(all.growth.portal, a.id, "The tour ended", act("kim")))).status).toBe(200);
  const p = await page(mail, a.id);
  expect([p.view, p.places.map((x) => x.title)]).toEqual([null, ["Nova Prado"]]);
  expect(await does(mail, a.id, "respond", { n: 4, kind: "declined", change: {}, comment: "" })).toBe("You do not have access to this.");
  expect((await link(a.id)).r.status).toBe(422);
  // Somebody from outside starts to work here: the old sign-in ends, and no new row joins it.
  const [x] = await must("people", SERVICE, { name: "Agent", email: mail });
  expect([x.user_id, (await signIn(mail)).status, (await rest("rpc/outside_load", OUTSIDE, { guest: guest[mail] })).status]).toEqual([null, 400, 401]);
});
