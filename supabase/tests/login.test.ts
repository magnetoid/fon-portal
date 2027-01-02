/** Uses the built portal the way a visitor does: opens pages, sends the real forms, keeps the cookies. */
import { createHash, createHmac, randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { real, realRecords, toRows } from "./outside-records";

const { AUTH_URL, REST_URL, PORTAL_URL, JWT_SECRET } = process.env as Record<string, string>;
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 600 })}`;
const SERVICE = `${body}.${createHmac("sha256", JWT_SECRET).update(body).digest("base64url")}`;
async function admin(url: string, method: string, data?: object) {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${SERVICE}`, "Content-Type": "application/json", Prefer: "return=representation" }, body: data && JSON.stringify(data) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${r.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
const link = async (type: "invite" | "recovery", email: string) => `${type}.${(await admin(`${AUTH_URL}/admin/generate_link`, "POST", { type, email })).hashed_token}`;

class Visitor {
  cookies = new Map<string, string>();
  lastSet: string[] = [];
  constructor(private address = `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`) {}
  async go(path: string, init: RequestInit = {}) {
    const r = await fetch(PORTAL_URL + path, { redirect: "manual", ...init, headers: { ...init.headers, "X-Forwarded-For": `1.2.3.4, ${this.address}`, Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
    this.lastSet = r.headers.getSetCookie();
    for (const line of this.lastSet) {
      const [pair, ...rest] = line.split("; "), at = pair.indexOf("=");
      if (rest.some((x) => x.toLowerCase() === "max-age=0")) this.cookies.delete(pair.slice(0, at)); else this.cookies.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return { status: r.status, to: r.headers.get("location"), cache: r.headers.get("cache-control"), headers: r.headers, text: await r.text() };
  }
  /** Fills in the form of a page and sends it, without scripts, like a browser does. */
  async send(path: string, values: Record<string, string>, origin = PORTAL_URL, page = "") {
    // `page` is the answer to the step before, for a form with two steps.
    const text = page || (await this.go(path)).text;
    const form = new FormData();
    for (const [tag] of text.matchAll(/<input[^>]*type="hidden"[^>]*>/g)) form.set(/name="([^"]*)"/.exec(tag)![1], (/value="([^"]*)"/.exec(tag)?.[1] ?? "").replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
    for (const [k, v] of Object.entries(values)) form.set(k, v);
    return this.go(path, { method: "POST", body: form, headers: { Origin: origin } });
  }
}
const password = randomUUID(), next = randomUUID();
const alert = (html: string) => /role="alert"[^>]*>([^<]*)</.exec(html)?.[1];

beforeAll(async () => {
  for (let i = 0; i < 60; i++) { if ((await fetch(`${PORTAL_URL}/website`).catch(() => null))?.ok) break; await new Promise((r) => setTimeout(r, 500)); }
  const [mila] = await admin(`${REST_URL}/people`, "POST", { email: "mila@fon.test", name: "Mila Test" });
  await admin(`${REST_URL}/memberships`, "POST", { person_id: mila.id, scope_id: "s2-e03", preset_id: "creative" });
  await admin(`${AUTH_URL}/admin/users`, "POST", { email: "nobody@fon.test", password, email_confirm: true });
});

describe("without a sign-in", () => {
  it("sends every portal page to the sign-in, also in the forms Next.js asks for data in", async () => {
    const v = new Visitor();
    expect(await v.go("/")).toMatchObject({ status: 307, to: "/login" });
    for (const path of ["/budget", "/settings", "/portal", "/show-day", "/settings.rsc", "/settings.txt", "/settings/", "/SETTINGS", "/%73ettings", "/websites", "/login/x"]) {
      const r = await v.go(path);
      expect([307, 308, 404], path).toContain(r.status);
      expect(r.text, path).not.toMatch(/Preview as role/);
      if (r.status === 307) expect(r.to, path).toMatch(/^\/login/);
    }
    expect((await v.go("/budget?a=1")).to).toBe("/login?next=%2Fbudget%3Fa%3D1");
    for (const headers of [{ RSC: "1" }, { RSC: "1", "Next-Router-Prefetch": "1" }, { "x-middleware-subrequest": "src/proxy:src/proxy:src/proxy:src/proxy:src/proxy" }] as Record<string, string>[]) {
      expect((await v.go("/budget", { headers })).status, JSON.stringify(headers)).toBe(307);
    }
    expect((await v.go("/api/me")).status).toBe(401);
  });
  it("keeps the website, shared pages and the offline script open", async () => {
    for (const path of ["/website", "/website/events", "/shared-page", "/login", "/set-password", "/sw.js"]) expect((await new Visitor().go(path)).status, path).toBe(200);
  });
  it("shows only what is published, and takes an application and a question from anybody", async () => {
    const v = new Visitor(), at = "2027-01-01T10:00:00.000Z", nobody = randomUUID(), json = (body: object | string) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
    const content = { name: "Lantern Walk", slug: "lantern-walk", season: 31, kind: "event", summary: "With lanterns.", start: "2099-06-01", end: null, when: "", doors: "", zone: "Europe/Lisbon", city: "Porto", venue: "Park", tickets: "https://tickets.example/walk", access: "", picture: null, alt: "", film: null, sets: [], from: 0, faq: [] };
    const page = (id: string, draft: object, live: number | null) => ({ kind: "siteevent", id, scope_id: "company", data: { id, scope: "", ownerId: nobody, draft: { ...draft, summary: "Not yet public words" }, live, log: [], releases: live ? [{ n: 1, content: draft, note: "", restored: null, by: nobody, at }] : [] } });
    await admin(`${REST_URL}/business_records`, "POST", [page("elanter", content, 1), page("ehidden", { ...content, name: "Hidden Walk", slug: "hidden-walk" }, null)]);
    const vacancy = { id: "vlanter", code: "J-LANTER", scope: "s2-e03", teamId: "production", title: "Lantern keeper", description: "", requirements: "", location: "", contract: "Freelance", start: null, end: null, closes: null, places: 3, fee: null, per: "day", ownerId: nobody, questions: [], state: "open" };
    await admin(`${REST_URL}/business_records`, "POST", { kind: "vacancy", id: "vlanter", scope_id: "s2-e03", data: vacancy });
    const [list, one, hidden, job] = await Promise.all(["/website/events", "/website/events/lantern-walk", "/website/events/hidden-walk", "/website/jobs/j-lanter"].map((x) => v.go(x)));
    expect([list.text.includes("Lantern Walk"), one.text.includes("<title>Lantern Walk"), job.text.includes("Lantern keeper"), hidden.text.includes("Page not found")]).toEqual([true, true, true, true]);
    for (const x of [list, one, hidden, job]) expect([x.text.includes("Hidden Walk"), x.text.includes("Not yet public"), x.text.includes(nobody), x.text.includes("Harbour Night")]).toEqual([false, false, false, false]);
    const form = { name: "Lee", email: "lee@lantern.test", phone: "", availability: "June", experience: "", portfolio: "", answers: [] };
    const sent = await v.go("/api/website/apply", json({ job: "J-LANTER", form }));
    expect([sent.status, JSON.parse(sent.text).code]).toEqual([200, expect.stringMatching(/^A-/)]);
    expect([(await v.go("/api/website/apply", json({ job: "J-LANTER", form: { ...form, email: "x" } }))).status, (await v.go("/api/website/apply", json("{"))).status, (await v.go("/api/website/apply", json({ job: "J-LANTER", form: { ...form, experience: "x".repeat(70_000) } }))).status]).toEqual([422, 400, 400]);
    const key = "K".repeat(43), look = (k: string) => v.go("/api/website/questions", { headers: { "X-Talk": k } });
    const asked = await v.go("/api/website/questions", json({ key, about: "elanter", text: "Where can I buy tickets?" }));
    expect([asked.status, JSON.parse(asked.text).lines[1].text]).toEqual([200, expect.stringContaining("https://tickets.example/walk")]);
    expect([(await look(key)).status, (await look("L".repeat(43))).status, (await look("x")).status, (await v.go("/api/website/questions", json({ key, about: "ehidden", text: "Hi" }))).status]).toEqual([200, 404, 404, 422]);
    // A CV, sent before the application and without an account.
    const secret = "C".repeat(43), as = { "X-Fon-Link": `cv.J-LANTER.${secret}` }, words = "%PDF-Lee's work", bytes = new Uint8Array(Buffer.from(words));
    const files = (method: string, body: BodyInit, query = "", more: Record<string, string> = {}) => v.go(`/api/files${query}`, { method, body, headers: { "Content-Type": "application/json", ...as, ...more } });
    expect([(await files("POST", JSON.stringify({ name: "cv.zip", size: 5 }))).status, (await files("POST", JSON.stringify({ name: "cv.pdf", size: 30_000_000 }))).status]).toEqual([422, 422]);
    const { id: cv } = JSON.parse((await files("POST", JSON.stringify({ name: "Lee.pdf", size: bytes.length }))).text);
    expect((await files("PUT", bytes, `?id=${cv}&at=0`, { "Content-Type": "application/octet-stream", "X-Sha256": createHash("sha256").update(bytes).digest("hex") })).status).toBe(200);
    expect((await files("POST", JSON.stringify({ id: cv }))).status).toBe(200);
    const again = await v.go("/api/website/apply", json({ job: "J-LANTER", form: { ...form, email: "kim@lantern.test", cv: { id: cv, key: secret } } }));
    expect(again.status, again.text).toBe(200);
    expect((await admin(`${REST_URL}/business_records?data->>code=eq.${JSON.parse(again.text).code}`, "GET"))[0].data.cv).toBe(`/files/${cv}/CV.pdf`);
    expect((await v.go(`/files/${cv}/CV.pdf`)).text).not.toContain("Lee's work");
    // Nothing else opened with it.
    for (const path of ["/api/website", "/api/website/other", "/api/website/apply/x"]) expect((await v.go(path)).status, path).toBe(401);
    for (let i = 0; i < 10; i++) await v.go("/api/website/apply", json("{"));
    expect([(await v.go("/api/website/apply", json({ job: "J-LANTER", form }))).status, (await new Visitor().go("/api/website/apply", json({ job: "J-LANTER", form }))).status]).toEqual([429, 200]);
  });
  it("refuses made-up cookies", async () => {
    const v = new Visitor();
    v.cookies.set("fon-session", `base64-${Buffer.from(JSON.stringify({ access_token: SERVICE, refresh_token: "x", expires_at: 9999999999, token_type: "bearer", user: { id: randomUUID() } })).toString("base64url")}`);
    expect((await v.go("/budget")).to).toMatch(/^\/login/);
  });
});

describe("signing in", () => {
  it("sets a first password with a link that works once", async () => {
    const v = new Visitor(), secret = await link("invite", "mila@fon.test");
    expect(alert((await v.send("/set-password", { link: secret, password: "short", again: "short" })).text)).toMatch(/12 characters/);
    expect(alert((await v.send("/set-password", { link: secret, password, again: next })).text)).toMatch(/not the same/);
    expect(await v.send("/set-password", { link: secret, password, again: password })).toMatchObject({ status: 303, to: "/" });
    expect((await v.go("/budget")).status).toBe(200);
    expect(alert((await new Visitor().send("/set-password", { link: secret, password: next, again: next })).text)).toMatch(/used already/);
  });

  it("signs in, goes to the page that was asked for, and says who is in", async () => {
    const v = new Visitor();
    expect(await v.send("/login?next=%2Fbudget", { email: " MILA@fon.test ", password })).toMatchObject({ status: 303, to: "/budget" });
    expect(v.lastSet.length).toBeGreaterThan(0);
    for (const line of v.lastSet) expect(line).toMatch(/HttpOnly.*SameSite=lax|SameSite=lax.*HttpOnly/i);
    expect(v.lastSet.every((x) => /; Secure/i.test(x))).toBe(true);
    const page = await v.go("/budget");
    expect(page.status).toBe(200);
    expect(page.cache).toMatch(/no-store/);
    const person = JSON.parse((await v.go("/api/me")).text);
    expect(person).toMatchObject({ name: "Mila Test", title: "", isAdmin: false, events: [{ id: "s2-e03", name: "Lis Be Freaks", role: "creative" }] });
    expect(person.colleagues).toContainEqual({ id: person.id, name: "Mila Test", team: "" });
    expect(JSON.stringify(person)).not.toContain("@");
    expect(await v.go("/api/events")).toMatchObject({ status: 200, text: "[]" });
    const event = { id: "s2-e03", code: "S2/E03", name: "Lis Be Freaks", archived: false, version: 0, details: { city: "Lisbon" }, plan: { streams: {}, advances: [], costs: [] } };
    const put = (body: object) => v.go("/api/events", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    expect((await put(event)).status).toBe(403);
    expect((await put({ ...event, name: "" })).status).toBe(400);
    await admin(`${REST_URL}/memberships?scope_id=eq.s2-e03`, "PATCH", { preset_id: "full" });
    expect(await put(event)).toMatchObject({ status: 200, text: '{"version":1}' });
    expect((await put(event)).status).toBe(409);
    expect(JSON.parse((await v.go("/api/events")).text)).toEqual([{ ...event, version: 1 }]);
    const task = { id: "t-1", type: "task", title: "Call the venue", scope: "s2-e03", projectId: null, status: "backlog", due: "2027-01-05", ownerId: person.id, version: 0, details: { department: "Production", priority: "High", brief: "", links: ["https://example.com/plan"] } };
    const sendTask = (body: object) => v.go("/api/work", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    expect(await sendTask(task)).toMatchObject({ status: 200, text: '{"version":1}' });
    expect((await sendTask(task)).status).toBe(409);
    expect((await sendTask({ ...task, id: "t-2", details: { ...task.details, links: ["javascript:alert(1)"] } })).status).toBe(400);
    expect((await sendTask({ ...task, id: "t-2", scope: "company" })).status).toBe(403);
    const comment = { id: randomUUID(), workId: "t-1", text: "They call back" };
    expect((await v.go("/api/work/comments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(comment) })).status).toBe(200);
    expect(JSON.parse((await v.go("/api/work")).text)).toEqual([{ ...task, version: 1, creatorId: person.id, movedAt: expect.any(String), comments: [{ id: comment.id, authorId: person.id, text: comment.text, at: expect.any(String) }] }]);
    expect(JSON.parse((await v.go("/api/work/history?id=t-1")).text)).toMatchObject([{ by: expect.any(String), made: true, changes: [] }]);
    for (const path of ["/api/work", "/api/work/history?id=t-1", "/api/business", "/api/pages", "/api/chat", "/api/records", "/api/feedback", `/api/feedback/picture?id=${comment.id}`]) expect((await new Visitor().go(path)).status, path).toBe(401);
    const json = (method: string, body: object) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const fact = { id: "f-1", scope: "s2-e03", access: "staff", rights: "internal", owner: "Mila", source: "Venue", reviewBy: null, title: "Doors", text: "At ten", version: 1, released: null };
    const record = { kind: "knowledge", recordId: "f-1", scope: "s2-e03", version: 0, data: fact };
    expect(await v.go("/api/records", json("PUT", record))).toMatchObject({ status: 200, text: '{"version":1}' });
    expect((await v.go("/api/records", json("PUT", { ...record, data: { ...fact, secret: 1 } }))).status).toBe(400);
    expect((await v.go("/api/records", json("PUT", { ...record, recordId: "f-2", scope: "company", data: { ...fact, id: "f-2", scope: "company", released: { title: "Doors", text: "At ten", version: 1 } } }))).status).toBe(403);
    // The other tests left records of the company in the same database, and staff may see those.
    expect(JSON.parse((await v.go("/api/records")).text).filter((r: { scope: string }) => r.scope === "s2-e03")).toEqual([{ ...record, version: 1, id: "knowledge:f-1", creatorId: person.id, at: expect.any(String) }]);
    const paper = { company: "FoN", identity: "", header: "", footer: "", pages: "of" };
    const draft = { kind: "document", recordId: "d-1", scope: "s2-e03", version: 0, data: { id: "d-1", title: "Offer", templateId: "nda", templateVersion: 1, body: "{{fee}}", signers: [], values: { fee: "900" }, stationery: paper, version: 1 } };
    expect(await v.go("/api/records", json("PUT", draft))).toMatchObject({ status: 200, text: '{"version":1}' });
    expect((await v.go("/api/records", json("PUT", { ...draft, version: 1, data: { ...draft.data, body: "Other" } }))).status).toBe(422);
    expect((await v.go("/api/records", json("PUT", { kind: "letterhead", recordId: "workspace", scope: "company", version: 0, data: paper }))).status).toBe(403);
    expect((await v.go("/api/records", json("PUT", { kind: "letterhead", recordId: "workspace", scope: "company", version: 0, data: { ...paper, logo: "https://evil.test/a.png" } }))).status).toBe(400);
    expect(JSON.parse((await v.go("/api/records?part=setup")).text).filter((r: { kind: string }) => r.kind === "document")).toEqual([{ ...draft, version: 1, id: "document:d-1", creatorId: person.id, at: expect.any(String) }]);
    expect((await v.go("/api/records")).text).not.toContain("document:d-1");
    const context = { path: "/budget", title: "Budget", episode: "", role: "", person: "", dialog: "", browser: "", screen: "", language: "", zone: "", errors: [], steps: [] };
    const report = { id: randomUUID(), kind: "idea", text: "Bigger letters", done: false, version: 0, context }, photo = `/api/feedback/picture?id=${report.id}`;
    // As large as the portal lets through, because every server on the way has to take it.
    const bytes = new Uint8Array(700_000).fill(7); bytes.set([0xff, 0xd8, 0xff]);
    const sendPhoto = (body: Uint8Array<ArrayBuffer>) => v.go(photo, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body });
    expect((await sendPhoto(bytes)).status).toBe(424);
    expect((await v.go("/api/feedback", json("PUT", report))).status).toBe(200);
    expect((await sendPhoto(new Uint8Array([1, 2, 3, 4]))).status).toBe(400);
    expect((await sendPhoto(new Uint8Array(700_001))).status).toBe(413);
    expect((await sendPhoto(bytes)).status).toBe(200);
    expect(JSON.parse((await v.go("/api/feedback")).text)).toEqual([{ ...report, version: 1, context: { ...context, person: "Mila Test" }, picture: true, by: person.id, at: expect.any(String) }]);
    const back = await fetch(PORTAL_URL + photo, { headers: { Cookie: [...v.cookies].map(([k, x]) => `${k}=${x}`).join("; ") } });
    expect([back.headers.get("content-type"), back.headers.get("x-content-type-options"), Buffer.from(await back.arrayBuffer()).equals(Buffer.from(bytes))]).toEqual(["image/jpeg", "nosniff", true]);
    expect((await v.go(`/api/feedback?id=${report.id}`, { method: "DELETE" })).status).toBe(200);
    expect([(await v.go("/api/feedback")).text, (await v.go(photo)).status]).toEqual(["[]", 404]);
    // Pages, dates and chat, through the same routes the browser uses.
    const notes = { id: "pg-1", title: "Handover", scope: "s2-e03", module: "", blocks: [{ id: "b1", type: "todo", text: "Radios", done: false }] };
    expect(await v.go("/api/pages", json("PUT", { kind: "page", version: 0, record: notes }))).toMatchObject({ status: 200, text: '{"version":1}' });
    const about = { id: randomUUID(), pageId: "pg-1", blockId: "b1", quote: "Radios", text: "How many?", parentId: null, resolved: false };
    expect((await v.go("/api/pages", json("PUT", { kind: "comment", version: 0, record: about }))).status).toBe(200);
    expect((await v.go("/api/pages", json("PUT", { kind: "date", version: 0, record: { id: "d-1", kind: "hold", title: "Load-in", scope: "s2-e03", date: "2027-02-01" } }))).status).toBe(200);
    expect((await v.go("/api/pages", json("PUT", { kind: "page", version: 0, record: { ...notes, id: "pg-2", scope: "elsewhere" } }))).status).toBe(424);
    expect(JSON.parse((await v.go("/api/pages")).text)).toEqual([
      { id: "page:pg-1", kind: "page", version: 1, record: { ...notes, updatedAt: expect.stringMatching(/Z$/), creatorId: person.id } },
      { id: "date:d-1", kind: "date", version: 1, record: { id: "d-1", kind: "hold", title: "Load-in", scope: "s2-e03", date: "2027-02-01", creatorId: person.id } },
      { id: `comment:${about.id}`, kind: "comment", version: 1, record: { ...about, resolved: null, authorId: person.id, at: expect.stringMatching(/Z$/) } },
    ]);
    expect([(await v.go("/api/pages?id=page:pg-1", { method: "DELETE" })).status, (await v.go("/api/pages?id=comment:x", { method: "DELETE" })).status]).toEqual([200, 400]);
    const op = { do: "message", id: randomUUID(), roomId: "c-1", text: "Hello", parentId: null, workId: null, assetIds: [] };
    expect((await v.go("/api/chat", json("POST", op))).status).toBe(424);
    expect((await v.go("/api/chat", json("POST", { do: "channel", id: "c-1", name: "doors", scope: "s2-e03" }))).status).toBe(200);
    for (const x of [op, { do: "react", id: op.id, emoji: "❤️", on: true }, { do: "seen", roomId: "c-1", at: "2026-01-01T00:00:00.000Z" }]) expect((await v.go("/api/chat", json("POST", x))).status, x.do).toBe(200);
    const chat = JSON.parse((await v.go("/api/chat")).text);
    // The company channel of the access tests is there too, as it should be for staff.
    chat.rooms = chat.rooms.filter((r: { id: string }) => r.id === "c-1"); chat.messages = chat.messages.filter((m: { roomId: string }) => m.roomId === "c-1");
    expect(chat).toEqual({ rooms: [{ id: "c-1", kind: "channel", name: "doors", scope: "s2-e03", people: [] }], messages: [{ id: op.id, roomId: "c-1", authorId: person.id, text: "Hello", at: expect.stringMatching(/Z$/), parentId: null, reactions: { "❤️": [person.id] } }], seen: { "c-1": "2026-01-01T00:00:00.000Z" }, after: expect.any(Number), more: false });
    expect(JSON.parse((await v.go(`/api/chat?after=${chat.after}`)).text).messages).toEqual([]);
    expect((await v.go("/api/chat?after=x")).status).toBe(400);
    expect((await v.go("/api/chat", json("POST", { do: "channel", id: "c-own", name: "own", scope: "s2-e03", members: [] }))).status).toBe(200);
    expect(JSON.parse((await v.go("/api/chat")).text).rooms.find((r: { id: string }) => r.id === "c-own")).toEqual({ id: "c-own", kind: "channel", name: "own", scope: "s2-e03", people: [person.id], private: true, madeBy: person.id });
    expect((await v.go("/api/chat", json("POST", { do: "people", id: "c-own", add: [], remove: [person.id] }))).status).toBe(422);
    // A supplier, through the same route. What was written down stays, and nobody writes under another name.
    const vendor = { id: "vabcdef", name: "Low Tide Sound", category: "Transport", contact: "Lee", email: "lee@v.test", city: "", documents: [{ id: "d1", title: "Insurance", link: "https://example.com/i", until: null }] };
    const buy = (record: object, version: number, kind = "vendor") => v.go("/api/business", json("PUT", [{ kind, version, record }]));
    expect(await buy(vendor, 0)).toMatchObject({ status: 200, text: '{"versions":{"vendor:vabcdef":1}}' });
    expect([(await buy({ ...vendor, secret: 1 }, 1)).status, (await buy({ ...vendor, id: "v1" }, 0)).status, (await buy({ ...vendor, documents: [] }, 1)).status, (await buy({ ...vendor, city: "Porto" }, 0)).status, (await buy({ ...vendor, city: "Porto" }, 1)).status]).toEqual([400, 400, 422, 409, 200]);
    const party = { id: "cabcdef", code: "C-ABCDEF", typeId: "crew", scope: "s2-e03", party: "Ana Test", contact: "", ownerId: person.id, stage: 0, outcome: null, items: [], documents: [], notes: [{ id: "n1", by: "somebody", at: "2027-01-01T10:00:00.000Z", text: "x" }], messages: [], history: [] };
    expect([(await buy(party, 0, "case")).text, (await buy({ ...party, notes: [{ ...party.notes[0], by: person.id }] }, 0, "case")).status]).toEqual(['{"error":"This was written under another name."}', 200]);
    expect(JSON.parse((await v.go("/api/business")).text).filter((x: { id: string }) => x.id === "vendor:vabcdef")).toEqual([{ id: "vendor:vabcdef", kind: "vendor", version: 2, record: { ...vendor, city: "Porto" } }]);
    // Only administrators see people and rights, and what they change counts at once.
    const people = async () => v.go("/api/people");
    expect([(await people()).status, (await new Visitor().go("/api/people")).status]).toEqual([403, 401]);
    const dora = { id: randomUUID(), name: "Dora", email: "dora@fon.test", title: "", team: "", isAdmin: false, active: true, places: { "s2-e03": "creative" }, version: 0 };
    expect((await v.go("/api/people", json("PUT", dora))).status).toBe(403);
    await admin(`${REST_URL}/people?id=eq.${person.id}`, "PATCH", { is_admin: true });
    expect(await v.go("/api/people", json("PUT", dora))).toMatchObject({ status: 200, text: '{"version":1}' });
    expect((await v.go("/api/people", json("PUT", { ...dora, places: { "s2-e03": "owner" } }))).status).toBe(400);
    const right = { scope: "s2-e03", person: null, preset: "creative", fn: "Offers", right: "approve", was: null, allowed: true };
    expect((await v.go("/api/people/rights", json("PUT", [right]))).status).toBe(200);
    expect((await v.go("/api/people/rights", json("PUT", [right]))).status).toBe(409);
    const all = JSON.parse((await people()).text);
    expect(all.people.find((p: { id: string }) => p.id === dora.id)).toEqual({ ...dora, ends: {}, version: 1, joined: false });
    expect(all.grants).toEqual({ "s2-e03|role:creative|Offers|approve": "allow" });
    expect(all.places[0]).toEqual({ id: "company", label: "Company" });
    expect(JSON.parse((await v.go("/api/me")).text).grants).toEqual(all.grants);
    // A last day goes through the portal, and a day that is over does not.
    const days = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    expect((await v.go("/api/people", json("PUT", { ...dora, version: 1, ends: { "s2-e03": days(-3) } }))).status).toBe(422);
    expect((await v.go("/api/people", json("PUT", { ...dora, version: 1, ends: { "s2-e03": "soon" } }))).status).toBe(400);
    expect((await v.go("/api/people", json("PUT", { ...dora, version: 1, ends: { "s2-e03": days(5) } }))).status).toBe(200);
    expect(JSON.parse((await people()).text).people.find((p: { id: string }) => p.id === dora.id).ends).toEqual({ "s2-e03": days(5) });
    await admin(`${REST_URL}/people?id=eq.${person.id}`, "PATCH", { is_admin: false });
    // After the last day in every place the same sign-in opens nothing, and with one place open it works again.
    const own = await admin(`${REST_URL}/memberships?person_id=eq.${person.id}`, "GET") as { scope_id: string }[];
    expect(own.length).toBeGreaterThan(0);
    await admin(`${REST_URL}/memberships?person_id=eq.${person.id}`, "PATCH", { ends_on: days(-3) });
    expect([(await v.go("/")).to, (await v.go("/api/business")).status, (await v.go("/api/me")).status]).toEqual(["/login?why=no-access", 401, 401]);
    await admin(`${REST_URL}/memberships?person_id=eq.${person.id}`, "PATCH", { ends_on: days(3) });
    expect(JSON.parse((await v.go("/api/me")).text).events.every((e: { until?: string }) => e.until === days(3))).toBe(true);
    await admin(`${REST_URL}/memberships?person_id=eq.${person.id}`, "PATCH", { ends_on: null });
    expect((await v.go("/login")).to).toBe("/");
    expect(await new Visitor().send("/login?next=%2F%2Fevil.example", { email: "mila@fon.test", password })).toMatchObject({ status: 303, to: "/" });
  });

  it("says the same for a wrong password and an unknown email", async () => {
    const v = new Visitor();
    const wrong = alert((await v.send("/login", { email: "mila@fon.test", password: "wrong" })).text);
    expect(wrong).toMatch(/not right/);
    expect(alert((await v.send("/login", { email: "who@fon.test", password: "wrong" })).text)).toBe(wrong);
    expect((await v.go("/")).to).toBe("/login");
  });

  it("does not let in an account that nobody added", async () => {
    const v = new Visitor();
    expect(alert((await v.send("/login", { email: "nobody@fon.test", password })).text)).toMatch(/do not have access/);
    expect((await v.go("/")).to).toBe("/login");
  });

  it("stops guessing after ten tries, but not for everybody else", async () => {
    const v = new Visitor();
    for (let i = 0; i < 10; i++) await v.send("/login", { email: "mila@fon.test", password: `wrong ${i}` });
    expect(alert((await v.send("/login", { email: "mila@fon.test", password })).text)).toMatch(/Too many tries/);
    expect((await new Visitor().send("/login", { email: "mila@fon.test", password })).status).toBe(303);
  });

  it("refuses a form sent from another site", async () => {
    const v = new Visitor();
    const r = await v.send("/login", { email: "mila@fon.test", password }, "https://evil.example");
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(v.cookies.size).toBe(0);
  });
});

describe("leaving", () => {
  const enter = async (pass: string) => { const v = new Visitor(); expect((await v.send("/login", { email: "mila@fon.test", password: pass })).status).toBe(303); return v; };
  it("ends the old sign-ins when the password is changed with a new link", async () => {
    const old = await enter(password);
    expect((await new Visitor().send("/set-password", { link: await link("recovery", "mila@fon.test"), password: next, again: next })).status).toBe(303);
    expect((await old.go("/budget")).to).toMatch(/^\/login/);
    expect(alert((await new Visitor().send("/login", { email: "mila@fon.test", password })).text)).toMatch(/not right/);
  });
  it("puts a person out at once when an administrator switches them off", async () => {
    const v = await enter(next);
    await admin(`${REST_URL}/people?email=eq.mila@fon.test`, "PATCH", { active: false });
    expect((await v.go("/budget")).to).toMatch(/^\/login\?why=no-access/);
    expect((await v.go("/login?why=no-access")).status).toBe(200);
    await admin(`${REST_URL}/people?email=eq.mila@fon.test`, "PATCH", { active: true });
    expect((await v.go("/budget")).status).toBe(200);
  });
});

describe("people outside FoN", () => {
  const mail = "partner@outside.test", json = (body: object) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), STEM = "mnpq", ref = real("c1", STEM), open = "emnpqaa";
  const staff = new Visitor(), guest = new Visitor();
  const portal = async (v: Visitor, path = "") => { const r = await v.go(`/api/portal${path}`); return { status: r.status, cache: r.cache, page: JSON.parse(r.text) }; };
  const row = (kind: string, id: string, data: object) => ({ kind, id, scope_id: "s2-e03", data: { id, ...data } });
  let mila = "", link = "", lent: string[] = [];

  it("opens the portal with a personal link and an own password, and nothing else of FoN", async () => {
    expect((await staff.send("/login", { email: "mila@fon.test", password: next })).status === 303 || (await staff.send("/login", { email: "mila@fon.test", password })).status === 303).toBe(true);
    mila = JSON.parse((await staff.go("/api/me")).text).id;
    await admin(`${REST_URL}/scopes`, "POST", { id: "s2-away", name: "Away" });
    await admin(`${REST_URL}/business_records`, "POST", toRows(realRecords(mila, "s2-e03", "s2-away", STEM), "s2-e03").filter((x) => x.kind === "case"));
    const until = new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10), at = new Date().toISOString();
    const access = (id: string, contactId: string, to: string) => row("access", id, { contactId, role: "partner", scope: "s2-e03", ref: to, sections: [], invitations: [{ n: 1, by: mila, at, until }], activated: null, ended: null });
    await admin(`${REST_URL}/business_records`, "POST", [row("outsider", "kmnpqaa", { name: "Pat Outside", email: mail }), access(open, "kmnpqaa", ref), row("outsider", "kmnpqab", { name: "Other", email: "other@outside.test" }), access("emnpqab", "kmnpqab", ref)]);
    const nobody = new Visitor();
    expect([(await nobody.go("/my-portal")).to, (await nobody.go("/api/portal")).status, (await nobody.go("/api/portal/link", json({ access: open }))).status, (await nobody.go("/welcome")).status]).toEqual(["/login?next=%2Fmy-portal", 401, 401, 200]);
    const made = await staff.go("/api/portal/link", json({ access: open }));
    expect(made.status, made.text).toBe(200);
    link = JSON.parse(made.text).key;
    const wrong = await guest.send("/welcome", { link, email: "somebody@else.test" }), short = await guest.send("/welcome", { link: "x", email: mail });
    expect([alert(wrong.text), alert(short.text)]).toEqual([expect.stringMatching(/does not work with this email/), expect.stringMatching(/not complete/)]);
    expect(wrong.text + short.text).not.toMatch(/Harbour Arts|Pat Outside|Mila/);
    const first = await guest.send("/welcome", { link, email: mail });
    expect(first.text).toContain("Harbour Arts Collective");
    const uneven = await guest.send("/welcome", { link, email: mail, password, again: next }, PORTAL_URL, first.text);
    expect(alert(uneven.text)).toMatch(/not the same/);
    expect(await guest.send("/welcome", { link, email: mail, password, again: password }, PORTAL_URL, uneven.text)).toMatchObject({ status: 303, to: `/my-portal?open=${open}` });
    expect(guest.lastSet.every((x) => /HttpOnly/i.test(x) && /; Secure/i.test(x))).toBe(true);
    expect(alert((await new Visitor().send("/welcome", { link, email: mail })).text)).toMatch(/does not work/);
    const mine = await guest.go("/my-portal");
    expect([mine.status, mine.text.includes("Projects &amp; Tasks")]).toEqual([200, false]);
    for (const path of ["/", "/budget", "/portal", "/outside-access", "/login", "/settings"]) expect((await guest.go(path)).to, path).toBe("/my-portal");
    for (const path of ["/api/me", "/api/business", "/api/people", "/api/events", "/api/portal/link", "/api/portal/other"]) expect((await guest.go(path)).status, path).toBe(401);
  });

  it("sends an answer that staff read, and shows nobody else's work", async () => {
    const { status, cache, page } = await portal(guest);
    expect([status, cache, page.name, page.view.title, page.places.length]).toEqual([200, "private, no-store", "Pat Outside", "Harbour Arts Collective", 1]);
    expect((await portal(guest, "?open=emnpqab")).page.view).toBeNull();
    const item = page.view.work.items.find((i: { state: string }) => i.state === "returned"), send = (input: object, to = open, what = "send") => guest.go("/api/portal", json({ access: to, do: what, input }));
    const words = { itemId: item.id, seen: item.revisions.length, text: "Sent from outside", link: "" }, sent = await send(words);
    expect([sent.status, JSON.parse(sent.text).view.work.items.find((i: { id: string }) => i.id === item.id).state]).toEqual([200, "submitted"]);
    expect([(await send(words)).status, (await send(words, "emnpqab")).status, (await send({ ...words, more: 1 })).status, (await send({}, open, "constructor")).status, (await guest.go("/api/portal", json({}))).status]).toEqual([422, 422, 422, 422, 400]);
    expect((await staff.go("/api/business")).text).toContain("Sent from outside");
    expect([(await staff.go("/my-portal")).to, (await portal(staff)).status]).toEqual(["/portal", 401]);
    const again = new Visitor();
    expect(await again.send("/login?next=%2Fbudget", { email: mail, password })).toMatchObject({ status: 303, to: "/my-portal" });
    expect((await portal(again)).page.view.work.items.find((i: { id: string }) => i.id === item.id).revisions.at(-1).text).toBe("Sent from outside");
  });

  const PIECE = 900 * 1024, fileAt = (id: string, name: string) => `https://fon.test/files/${id}/${name}`;
  const put = (v: Visitor, id: string, at: number, bytes: Uint8Array<ArrayBuffer>, hash = createHash("sha256").update(bytes).digest("hex")) => v.go(`/api/files?id=${id}&at=${at}`, { method: "PUT", body: bytes, headers: { "Content-Type": "application/octet-stream", "X-Sha256": hash } });
  const begin = async (v: Visitor, name: string, size: number) => JSON.parse((await v.go("/api/files", json({ name, size }))).text).id as string;
  const send = async (v: Visitor, name: string, text: string) => { const bytes = new Uint8Array(Buffer.from(text, "latin1")), id = await begin(v, name, bytes.length); expect((await put(v, id, 0, bytes)).status).toBe(200); expect((await v.go("/api/files", json({ id }))).status).toBe(200); return id; };
  const statuses = (id: string, ...who: Visitor[]) => Promise.all(who.map(async (v) => (await v.go(`/files/${id}/x`)).status));

  it("finds the words inside an uploaded PDF, on their page, and says when a file has none", async () => {
    const page = (words: string) => `BT /F1 12 Tf 20 100 Td (${words}) Tj ET`, objects = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>", ...[5, 6].map((n) => `<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents ${n} 0 R/Resources<</Font<</F1 7 0 R>>>>>>`),
      ...["Welcome", "Quartzite stage opens late"].map((w) => `<</Length ${page(w).length}>>stream\n${page(w)}\nendstream`), "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
    let pdf = "%PDF-1.4\n"; const places = objects.map((o, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; }), table = pdf.length;
    pdf += `xref\n0 8\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer<</Size 8/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
    const id = await send(staff, "Stage plan.pdf", pdf), broken = await send(staff, "broken-quartz.pdf", "%PDF-1.4 nothing here");
    const ask = async (v: Visitor, body: object) => { const r = await v.go("/api/files/text", json(body)); return { status: r.status, data: JSON.parse(r.text || "null") }; };
    for (const [file, state] of [[id, "ready"], [broken, "failed"]]) await vi.waitFor(async () => expect((await ask(staff, { file })).data).toEqual({ state }), { timeout: 20_000, interval: 300 });
    const found = (await ask(staff, { find: "quartz" })).data;
    expect(found.find((f: { id: string }) => f.id === id)).toEqual({ id, name: "Stage plan.pdf", href: `/files/${id}/Stage%20plan.pdf#page=2`, label: "Page 2", state: "ready", before: "", hit: "Quartz", after: "ite stage opens late" });
    expect(found.find((f: { id: string }) => f.id === broken)).toMatchObject({ state: "failed", hit: "" });
    expect([(await ask(new Visitor(), { find: "quartz" })).status, (await ask(staff, { find: 5 })).status, (await ask(staff, { file: randomUUID() })).status]).toEqual([401, 400, 404]);
  });

  it("takes a file in pieces, goes on after a break, and gives back exactly what came", async () => {
    const whole = new Uint8Array(PIECE + 1000).map((_, i) => i % 251); whole.set(Buffer.from("%PDF-1.7\n"));
    const nobody = new Visitor(), id = await begin(staff, "Plan & façade.pdf", whole.length);
    expect((await put(staff, id, PIECE, whole.slice(PIECE))).status).toBe(409);
    expect((await put(staff, id, 0, whole.slice(0, PIECE), "0".repeat(64))).status).toBe(409);
    expect((await put(staff, id, 0, whole.slice(0, PIECE))).text).toBe(`{"have":${PIECE}}`);
    expect([(await staff.go(`/api/files?id=${id}`)).text, (await staff.go("/api/files", json({ id }))).status, (await staff.go(`/files/${id}`)).status, (await put(guest, id, PIECE, whole.slice(PIECE))).status, (await put(nobody, id, 0, whole.slice(0, 9))).status]).toEqual([`{"have":${PIECE}}`, 409, 404, 404, 401]);
    expect([(await put(staff, id, PIECE, whole.slice(PIECE))).status, (await staff.go("/api/files", json({ id }))).status, (await put(staff, id, 0, whole.slice(0, 9))).status]).toEqual([200, 200, 404]);
    const r = await fetch(`${PORTAL_URL}/files/${id}/any`, { headers: { Cookie: [...staff.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
    expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(whole))).toBe(true);
    expect([r.headers.get("content-type"), r.headers.get("cache-control"), r.headers.get("x-content-type-options"), r.headers.get("content-disposition")]).toEqual(["application/pdf", "private, no-store", "nosniff", "inline; filename*=UTF-8''Plan%20%26%20fa%C3%A7ade.pdf"]);
    const some = await staff.go(`/files/${id}/any`, { headers: { Range: "bytes=1-4" } });
    expect([some.status, some.text, some.headers.get("content-range"), (await staff.go(`/files/${id}/any`, { headers: { Range: `bytes=${whole.length}-` } })).status]).toEqual([206, "PDF-", `bytes 1-4/${whole.length}`, 416]);
    expect([await statuses(id, guest, nobody), (await staff.go("/files/..%2f..%2fetc%2fpasswd")).status, (await staff.go("/files/x")).status]).toEqual([[404, 307], 404, 404]);
    expect((await staff.go("/api/files", json({ name: "a.html", size: 5 }))).status).toBe(422);
    const fake = await begin(staff, "a.png", 6);
    await put(staff, fake, 0, new Uint8Array(Buffer.from("<html>")));
    expect((await staff.go("/api/files", json({ id: fake }))).text).toMatch(/does not fit its name/);
    expect((await staff.go(`/files/${await send(staff, "list.csv", "a;b")}`)).headers.get("content-disposition")).toMatch(/^attachment/);
  });

  it("shows somebody outside only the files on their own page, and staff what they send", async () => {
    const secret = await send(staff, "inside.pdf", "%PDF-1"), shared = await send(staff, "shared.pdf", "%PDF-2"), theirs = await send(guest, "photo.png", "\x89PNG1");
    expect([await statuses(theirs, guest, staff), await statuses(shared, guest, staff)]).toEqual([[200, 404], [404, 200]]);
    const saved = async () => JSON.parse((await staff.go("/api/business")).text).find((x: { id: string }) => x.id === `case:${ref}`);
    const c = await saved(), doc = (n: number, id: string, open: boolean) => ({ id: `d9${n}`, title: `Paper ${n}`, link: fileAt(id, "x.pdf"), shared: open });
    const kept = await staff.go("/api/business", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify([{ kind: "case", version: c.version, record: { ...c.record, documents: [...c.record.documents, doc(1, secret, false), doc(2, shared, true)] } }]) });
    expect(kept.status, kept.text).toBe(200);
    expect([await statuses(secret, guest, staff), await statuses(shared, guest, staff)]).toEqual([[404, 200], [200, 200]]);
    const item = (await portal(guest)).page.view.work.items.find((i: { state: string }) => i.state === "submitted");
    const answer = (id: string) => guest.go("/api/portal", json({ access: open, do: "send", input: { itemId: item.id, seen: item.revisions.length, text: "", link: fileAt(id, "photo.png") } }));
    expect((await answer(secret)).status).toBe(403);
    const sent = await answer(theirs);
    expect(sent.status, sent.text).toBe(200);
    expect(await statuses(theirs, guest, staff)).toEqual([200, 200]);
    lent = [shared, theirs];
  });

  it("closes at once when the access ends", async () => {
    const [saved] = await admin(`${REST_URL}/business_records?kind=eq.access&id=eq.${open}`, "GET");
    await admin(`${REST_URL}/business_records?kind=eq.access&id=eq.${open}`, "PATCH", { data: { ...saved.data, ended: { reason: "Done", by: mila, at: new Date().toISOString() } } });
    expect((await portal(guest)).page).toEqual({ name: "", places: [], view: null });
    for (const id of lent) expect(await statuses(id, guest, staff)).toEqual([403, 200]);
    expect((await guest.go("/api/files", json({ name: "a.pdf", size: 5 }))).status).toBe(403);
    expect((await staff.go("/api/portal/link", json({ access: open }))).status).toBe(422);
  });
});

describe("a link out of the library", () => {
  const staff = new Visitor(), press = new Visitor(), stranger = new Visitor(), EVENT = "s2-e03", at = new Date().toISOString();
  const json = (body: object, headers: Record<string, string> = {}): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  const fileAt = (id: string) => `https://fon.test/files/${id}/a.jpg`, use = { channels: ["Website"], territory: "", from: null, until: null };
  const upload = async (v: Visitor, text: string, as: Record<string, string> = {}) => {
    const bytes = new Uint8Array(Buffer.from(text, "latin1")), begun = await v.go("/api/files", json({ name: "a.jpg", size: bytes.length }, as));
    expect(begun.status, begun.text).toBe(200);
    const id = JSON.parse(begun.text).id as string;
    expect((await v.go(`/api/files?id=${id}&at=0`, { method: "PUT", body: bytes, headers: { "Content-Type": "application/octet-stream", "X-Sha256": createHash("sha256").update(bytes).digest("hex"), ...as } })).status).toBe(200);
    expect((await v.go("/api/files", json({ id }, as))).status).toBe(200);
    return id;
  };
  const save = (kind: string, version: number, record: object) => staff.go("/api/business", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify([{ kind, version, record }]) });
  const saved = async (id: string) => JSON.parse((await staff.go("/api/business")).text).find((x: { id: string }) => x.id === id);
  const open = (v: Visitor, key: string, more: object = {}) => v.go("/api/shared", json({ key, ...more }));
  let who = "", big = "", small = "", hidden = "";

  beforeAll(async () => {
    const [person] = await admin(`${REST_URL}/people`, "POST", { email: "lena@fon.test", name: "Lena Test" });
    who = person.id;
    await admin(`${REST_URL}/memberships`, "POST", { person_id: who, scope_id: EVENT, preset_id: "full" });
    await admin(`${AUTH_URL}/admin/users`, "POST", { email: "lena@fon.test", password, email_confirm: true });
    expect((await staff.send("/login", { email: "lena@fon.test", password })).status).toBe(303);
    big = await upload(staff, "\xff\xd8\xffbig"); small = await upload(staff, "\xff\xd8\xffsmall"); hidden = await upload(staff, "\xff\xd8\xffhidden");
    const version = (link: string, preview = "") => ({ n: 1, link, filename: "a.jpg", preview, change: "", use, reviewerId: "", review: { answer: "approved", note: "", by: who, at }, notes: [], by: who, at });
    for (const [id, link, preview] of [["amzzzaa", fileAt(big), fileAt(small)], ["amzzzab", fileAt(hidden), ""]]) {
      const r = await save("mediafile", 0, { id, name: id, kind: "image", folderId: "", scope: EVENT, ownerId: who, credit: "", description: "", tags: [], versions: [version(link, preview)], blocked: null, log: [] });
      expect(r.status, r.text).toBe(200);
    }
  });

  it("shows the chosen files only, without the original unless it may be downloaded, and closes at once", async () => {
    const share = { id: "lmzzzaa", code: "SH-MZZZAA", scope: EVENT, title: "Press pictures", audience: "Press", channel: "Website", refs: [{ assetId: "amzzzaa", pin: null }], download: false, until: null, revoked: null, log: [], by: who, at };
    expect((await staff.go("/api/media/link", json({ kind: "mediashare", id: share.id }))).status).toBe(424);
    expect((await save("mediashare", 0, share)).status).toBe(200);
    expect((await stranger.go("/api/media/link", json({ kind: "mediashare", id: share.id }))).status).toBe(401);
    const { key } = JSON.parse((await staff.go("/api/media/link", json({ kind: "mediashare", id: share.id }))).text);
    // The page itself opens for everybody and says nothing. Only the secret brings the files.
    const page = await press.go("/shared");
    expect([page.status, page.text.includes("Press pictures"), /noindex/.test(page.text)]).toEqual([200, false, true]);
    const first = await open(press, key), files = JSON.parse(first.text).view.files, tag = files[0].preview.split("/")[3];
    expect([first.status, first.cache, files.length, files[0].link]).toEqual([200, "private, no-store", 1, ""]);
    expect(first.text).not.toMatch(new RegExp(`${big}|${who}|fon\\.test`));
    expect(press.lastSet.join()).toMatch(new RegExp(`Path=/shared/files/${tag};.*HttpOnly`, "i"));
    const seen = (v: Visitor, id: string) => v.go(`/shared/files/${tag}/${id}/a.jpg`).then((r) => r.status);
    expect([await seen(press, small), await seen(press, big), await seen(press, hidden), await seen(stranger, small)]).toEqual([200, 404, 404, 404]);
    // The cookie of the link opens nothing else.
    expect([(await press.go(`/files/${small}`)).status, (await press.go("/media-library")).status, (await open(stranger, "x".repeat(43))).status, (await open(stranger, "x")).status]).toEqual([307, 307, 404, 404]);
    expect((await save("mediashare", 1, { ...share, download: true })).status).toBe(200);
    expect([await seen(press, big), await seen(press, hidden), (await press.go(`/shared/files/${tag}/${big}/a.jpg?save`)).headers.get("content-disposition")]).toEqual([200, 404, expect.stringMatching(/^attachment/)]);
    // A file taken out of use closes at once, and so does a link that is switched off.
    const asset = await saved("mediafile:amzzzaa");
    expect((await save("mediafile", asset.version, { ...asset.record, blocked: { kind: "withdrawn", reason: "No", by: who, at } })).status).toBe(200);
    expect([await seen(press, big), JSON.parse((await open(press, key)).text).view.files]).toEqual([404, []]);
    expect((await save("mediafile", asset.version + 1, { ...asset.record, blocked: null })).status).toBe(200);
    expect(await seen(press, big)).toBe(200);
    expect((await save("mediashare", 2, { ...share, download: true, revoked: { by: who, at } })).status).toBe(200);
    expect([await seen(press, big), (await open(press, key)).status]).toEqual([404, 404]);
  });

  it("packs originals in one ZIP, for staff and for a link that may download, and names what stays out", async () => {
    const zip = (r: { text: string }) => [r.text.startsWith("PK"), ...["Contents.csv", "Files/a.jpg", "Files/a (2).jpg"].map((x) => r.text.includes(x))];
    const list = JSON.parse((await staff.go("/api/package?files=amzzzaa.1,amzzzab.1,amzzzaz.1&list=1")).text);
    expect([list.files.map((f: { name: string; size: number }) => [f.name, f.size]), list.left.map((f: { why: string }) => f.why)]).toEqual([[["amzzzaa", 6], ["amzzzab", 9]], ["It is not here, or you do not have access to it."]]);
    const pack = await staff.go("/api/package?files=amzzzaa.1,amzzzab.1");
    expect([pack.status, pack.cache, pack.headers.get("content-type"), ...zip(pack)]).toEqual([200, "private, no-store", "application/zip", true, true, true, true]);
    expect([(await stranger.go("/api/package?files=amzzzaa.1")).status, (await staff.go("/api/package?files=../x.1")).status, (await staff.go("/api/package")).status, (await staff.go("/api/package?guide=g-none-1")).status]).toEqual([401, 400, 400, 404]);
    for (const download of [false, true]) {
      const share = { id: download ? "lmzzzab" : "lmzzzac", code: download ? "SH-MZZZAB" : "SH-MZZZAC", scope: EVENT, title: "Two", audience: "Press", channel: "Website", refs: ["amzzzaa", "amzzzab"].map((assetId) => ({ assetId, pin: null })), download, until: null, revoked: null, log: [], by: who, at };
      expect((await save("mediashare", 0, share)).status).toBe(200);
      const v = new Visitor(), { key } = JSON.parse((await staff.go("/api/media/link", json({ kind: "mediashare", id: share.id }))).text);
      await open(v, key);
      const tag = /Path=\/shared\/files\/([0-9a-f]{16})/.exec(v.lastSet.join())![1], r = await v.go(`/shared/files/${tag}/package`);
      if (download) expect([r.status, ...zip(r)]).toEqual([200, true, true, true, true]); else expect(r.status).toBe(403);
      expect((await stranger.go(`/shared/files/${tag}/package`)).status).toBe(404);
      expect((await save("mediashare", 1, { ...share, revoked: { by: who, at } })).status).toBe(200);
      expect((await v.go(`/shared/files/${tag}/package`)).status).toBe(404);
    }
  });

  it("opens an issued guide for somebody outside, with its files in one package, until it is switched off", async () => {
    await admin(`${REST_URL}/pages`, "POST", { id: "p-outside", scope_id: EVENT, title: "Brand guide", module: "Creative & Content", blocks: [] });
    const f = { assetId: "amzzzaa", name: "Door", n: 1, filename: "a.jpg", link: fileAt(big), preview: fileAt(small) };
    const guide = { id: "g-p-outside-1", pageId: "p-outside", scope: EVENT, n: 1, title: "Brand guide", blocks: [{ id: "b1", type: "text", text: "Use the blue door." }], files: [f], print: "0".repeat(16), note: "Only for us", by: who, at };
    const link = { id: "umzzzaa", code: "GL-MZZZAA", scope: EVENT, guideId: guide.id, audience: "Print shop", download: true, until: null, revoked: null, log: [], by: who, at };
    for (const [kind, record] of [["guide", guide], ["guidelink", link]] as const) { const r = await save(kind, 0, record); expect(r.status, r.text).toBe(200); }
    const { key } = JSON.parse((await staff.go("/api/media/link", json({ kind: "guidelink", id: link.id }))).text), v = new Visitor(), first = await open(v, key), { kind, view } = JSON.parse(first.text);
    expect([first.status, first.cache, kind, view.title, view.blocks[0].text, view.newer]).toEqual([200, "private, no-store", "guide", "Brand guide", "Use the blue door.", null]);
    expect(first.text).not.toMatch(new RegExp(`${who}|Print shop|Only for us|Lena|fon\\.test`));
    const tag = view.files[0].link.split("/")[3], pack = await v.go(`/shared/files/${tag}/package`);
    expect([(await v.go(view.files[0].link)).status, (await stranger.go(view.files[0].link)).status, (await v.go(`/shared/files/${tag}/${hidden}/a.jpg`)).status]).toEqual([200, 404, 404]);
    expect([pack.status, ...["Guide.html", "Use the blue door.", 'href="Files/a.jpg"', "Contents.csv"].map((x) => pack.text.includes(x)), pack.text.includes("fon.test")]).toEqual([200, true, true, true, true, false]);
    expect((await save("guidelink", 1, { ...link, download: false })).status).toBe(200);
    expect([(await v.go(`/shared/files/${tag}/package`)).status, (await v.go(view.files[0].link)).status, (await v.go(view.files[0].preview)).status]).toEqual([403, 404, 200]);
    expect((await save("guidelink", 2, { ...link, download: false, revoked: { by: who, at } })).status).toBe(200);
    expect([(await open(v, key)).status, (await v.go(view.files[0].preview)).status]).toEqual([404, 404]);
  });

  it("gives visitors of the website the picture of a public page, and no other file", async () => {
    const event = { name: "Picture Night", slug: "picture-night", season: 31, kind: "event", summary: "", start: "2099-07-01", end: null, when: "", doors: "", zone: "Europe/Lisbon", city: "Porto", venue: "Pier", tickets: "", access: "", picture: { assetId: "amzzzaa", pin: 1 }, alt: "A blue door", film: null, sets: [], from: 0, faq: [] };
    await admin(`${REST_URL}/business_records`, "POST", { kind: "siteevent", id: "epicture", scope_id: EVENT, data: { id: "epicture", scope: EVENT, ownerId: who, draft: event, live: 1, log: [], releases: [{ n: 1, content: event, note: "", restored: null, by: who, at }] } });
    const page = await stranger.go("/website/events/picture-night"), seen = await stranger.go(`/website/files/${big}/a.jpg`);
    expect([page.text.includes(`/website/files/${big}/a.jpg`), page.text.includes("fon.test"), seen.status, seen.cache, seen.text.endsWith("big")]).toEqual([true, false, 200, "private, max-age=300", true]);
    expect([(await stranger.go(`/website/files/${hidden}/a.jpg`)).status, (await stranger.go("/website/files/x/a.jpg")).status, (await stranger.go(`/files/${big}/a.jpg`)).status]).toEqual([404, 404, 307]);
  });

  it("takes files from somebody without an account, for one request", async () => {
    const intake = { id: "rmzzzaa", code: "IN-MZZZAA", scope: EVENT, title: "Doors", wanted: "", party: "Mina", kinds: ["image"], channels: ["Website"], until: null, due: null, ownerId: who, closed: false, receipts: [], by: who, at };
    expect((await save("mediaintake", 0, intake)).status).toBe(200);
    const { key } = JSON.parse((await staff.go("/api/media/link", json({ kind: "mediaintake", id: intake.id }))).text), as = { "X-Fon-Link": key };
    expect(JSON.parse((await open(press, key)).text).view).toMatchObject({ title: "Doors", contact: "Lena Test", receipts: [] });
    for (const bad of ["x".repeat(43), "x"]) expect((await stranger.go("/api/files", json({ name: "a.jpg", size: 5 }, { "X-Fon-Link": bad }))).status).toBe(404);
    const file = await upload(press, "\xff\xd8\xffdoor", as), input = (id: string) => ({ send: { credit: "Mina Kos", declared: true, files: [{ name: "Door", kind: "image", link: fileAt(id), replaces: "" }] } });
    // Nobody reads it yet: not even its sender, whose link only adds.
    expect([(await staff.go(`/files/${file}`)).status, (await press.go(`/files/${file}`, { headers: as })).status]).toEqual([404, 307]);
    expect((await open(press, key, input(hidden))).status).toBe(403);
    const done = await open(press, key, input(file));
    expect([done.status, JSON.parse(done.text).view.receipts], done.text).toEqual([200, [expect.objectContaining({ credit: "Mina Kos", files: [expect.objectContaining({ name: "Door", state: "waiting" })] })]]);
    expect([(await staff.go(`/files/${file}`)).status, (await open(press, key, input(file))).status]).toEqual([200, 422]);
    const now = await saved("mediaintake:rmzzzaa");
    expect((await save("mediaintake", now.version, { ...now.record, closed: true })).status).toBe(200);
    expect([(await press.go("/api/files", json({ name: "a.jpg", size: 5 }, as))).status, (await open(press, key)).status]).toEqual([422, 200]);
  });

  it("opens a copy of a page for somebody outside, with a small picture only, until it is switched off", async () => {
    const put = (kind: string, version: number, record: object) => staff.go("/api/pages", { ...json({ kind, version, record }), method: "PUT" });
    const blocks = [{ id: "b1", type: "text", text: "Doors at ten" }, { id: "b2", type: "image", text: "The street", assetId: "amzzzaa", pin: null }, { id: "b3", type: "image", text: "No", assetId: "amzzzzz", pin: null }];
    const page = await put("page", 0, { id: "pg-http", title: "For the venue", scope: EVENT, module: "", blocks: [...blocks, { id: "b4", type: "text", text: "secret draft" }] });
    expect(page.status, page.text).toBe(200);
    const link = { id: "gmzzzab", pageId: "pg-http", audience: "Venue", channel: "Website", download: false, until: null, n: 1, title: "For the venue", blocks, off: false };
    expect((await put("link", 0, link)).status).toBe(200);
    const { key } = JSON.parse((await staff.go("/api/pages/link", json({ id: link.id }))).text), seen = await open(press, key), view = JSON.parse(seen.text).view;
    expect([seen.status, view.title, view.parts.map((p: { id: string }) => p.id), /secret draft|Lena|fon\.test\/files/.test(seen.text)]).toEqual([200, "For the venue", ["b1", "b2"], false]);
    const picture = view.parts[1].file.picture as string;
    expect([(await press.go(picture)).text.endsWith("small"), view.parts[1].link, (await press.go(picture.replace(small, big))).status, (await press.go(picture.replace(small, hidden))).status]).toEqual([true, "", 404, 404]);
    expect((await put("link", 1, { ...link, off: true })).status).toBe(200);
    expect([(await open(press, key)).status, (await press.go(picture)).status]).toEqual([404, 404]);
  });
});

describe("agents and password links", () => {
  const staff = new Visitor(), boss = new Visitor(), json = (method: string, body: object): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let who = "";
  beforeAll(async () => {
    for (const [name, isAdmin] of [["nina", false], ["olga", true]] as const) {
      const [p] = await admin(`${REST_URL}/people`, "POST", { email: `${name}@fon.test`, name: `${name} Test`, is_admin: isAdmin });
      if (!isAdmin) { who = p.id; await admin(`${REST_URL}/memberships`, "POST", ["s2-e03", "company"].map((scope_id) => ({ person_id: who, scope_id, preset_id: "full" }))); }
      await admin(`${AUTH_URL}/admin/users`, "POST", { email: `${name}@fon.test`, password, email_confirm: true });
      expect((await (isAdmin ? boss : staff).send("/login", { email: `${name}@fon.test`, password })).status).toBe(303);
    }
  });
  const makeKey = async (mayChange: boolean) => JSON.parse((await staff.go("/api/agents", json("POST", { name: mayChange ? "Janus" : "Reader", mayChange, days: 7 }))).text).key as string;
  const ask = async (key: string, method: string, params: object = {}, headers: Record<string, string> = {}) => {
    const r = await fetch(`${PORTAL_URL}/api/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${key}`, ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    return { status: r.status, data: JSON.parse(await r.text()) };
  };
  const use = async (key: string, name: string, args: object = {}) => { const { data } = await ask(key, "tools/call", { name, arguments: args }), t = data.result.content[0].text as string; return data.result.isError ? t : JSON.parse(t); };

  it("lets an agent find and change work over MCP, as the person who made the key", async () => {
    const key = await makeKey(true);
    expect(key).toMatch(/^fon_[\w-]{43}$/);
    expect((await ask(key, "initialize", { protocolVersion: "2025-06-18" })).data.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "fon-portal" } });
    expect((await ask(key, "tools/list")).data.result.tools.map((t: { name: string }) => t.name)).toContain("save_task");
    expect(await use(key, "portal_overview")).toMatchObject({ workingFor: { id: who, name: "nina Test" }, mayChange: true });
    const made = await use(key, "save_task", { title: "Call the venue", event: "s2-e03", due: "2027-03-01", brief: "Ask about doors" });
    expect(made).toMatchObject({ saved: true, version: 1 });
    expect(await use(key, "save_task", { id: made.id, version: 1, status: "review" })).toMatchObject({ version: 2 });
    expect(await use(key, "save_task", { id: made.id, version: 1, title: "Old" })).toMatch(/Somebody changed it/);
    expect(await use(key, "save_task", { id: made.id, status: "done" })).toMatch(/A person approves it/);
    expect(await use(key, "comment_on_task", { id: made.id, text: "They open at ten." })).toEqual({ saved: true });
    expect(await use(key, "read_task", { id: made.id })).toMatchObject({ title: "Call the venue", status: "review", brief: "Ask about doors", comments: [{ authorId: who, text: "They open at ten.\n\nWritten by Janus (AI)" }] });
    expect(await use(key, "find_tasks", { text: "doors", event: "s2-e03" })).toMatchObject({ found: 1, shown: [{ id: made.id }] });
    const page = await use(key, "save_page", { title: "Notes", event: "s2-e03", add: [{ type: "heading", text: "Venue" }, { type: "todo", text: "Call" }] });
    const read = await use(key, "read_page", { id: page.id });
    expect(await use(key, "save_page", { id: page.id, version: 1, change: [{ id: read.blocks[1].id, done: true }], add: [{ type: "text", text: "Done" }] })).toMatchObject({ version: 2 });
    expect((await use(key, "read_page", { id: page.id })).blocks.map((b: { text: string; done?: boolean }) => [b.text, b.done])).toEqual([["Venue", undefined], ["Call", true], ["Done", undefined]]);
    expect(await use(key, "add_date", { title: "Doors", date: "2027-03-05", event: "s2-e03" })).toMatchObject({ saved: true });
    expect(await use(key, "find_dates", { from: "2027-03-05", until: "2027-03-05" })).toMatchObject({ found: 1 });
    expect((await staff.go(`/api/work/history?id=${made.id}`)).text).toContain("nina Test with Janus");
  });
  it("changes plain fields of a record, and leaves decisions, money and deleting to people", async () => {
    const key = await makeKey(true), files = await use(key, "find_records", { kind: "mediafile", text: "amzzzaa" });
    expect(files.found).toBe(1);
    const file = await use(key, "read_record", { id: "mediafile:amzzzaa" });
    expect(await use(key, "change_record", { id: file.id, version: file.version, changes: { description: "The street at night" } })).toMatchObject({ saved: true });
    expect(await use(key, "change_record", { id: file.id, version: file.version, changes: { description: "Old" } })).toMatch(/Read the record again/);
    expect(await use(key, "change_record", { id: file.id, version: file.version + 1, changes: { blocked: { kind: "withdrawn", reason: "x", by: who, at: new Date().toISOString() } } })).toMatch(/A person does that/);
    expect((await use(key, "read_record", { id: file.id })).record.description).toBe("The street at night");
  });
  it("takes a list from a file, adds it only when the person approves it, and never twice", async () => {
    const key = await makeKey(true), source = "Vendors.xlsx, Sheet1", sup = (k: string, name: string, more: object = {}) => ({ key: k, where: `Row ${k}`, values: { name, ...more } });
    const mine = async () => JSON.parse((await staff.go("/api/imports")).text), decide = (id: string, seen: string, skip: string[] = []) => staff.go("/api/imports", json("POST", { id, seen, skip }));
    expect(await use(key, "propose_import", { kind: "supplier", source, rows: [sup("1", "Nova Tents", { email: "x" })] })).toMatch(/only these are taken/);
    expect(await use(key, "propose_import", { kind: "supplier", source, rows: [sup("1", "Nova Tents, call ana@tents.test")] })).toMatch(/Personal data is not imported yet/);
    const rows = [sup("1", "Nova Tents", { category: "Staging" }), sup("2", "Nova Lights", { category: "Sound and light", city: "Bor" }), sup("3", "Nova Signs", { category: "Signs" }), sup("4", "NOVA TENTS Ltd.")];
    expect(await use(key, "propose_import", { kind: "supplier", source, rows })).toMatchObject({ waiting: true, new: 2, problems: 2 });
    expect(await use(key, "find_records", { kind: "vendor", text: "nova" })).toMatchObject({ found: 0 });
    const [first] = (await mine()).waiting;
    expect(first).toMatchObject({ agent: "Janus", source });
    expect((await boss.go("/api/imports")).text).not.toContain("Nova");
    expect((await decide(first.id, "0".repeat(64))).status).toBe(409);
    expect(JSON.parse((await decide(first.id, first.seen, ["2"])).text)).toEqual({ added: 1, changed: 0, same: 0, left: 3 });
    expect((await decide(first.id, first.seen)).status).toBe(404);
    // The same file again: the row that came in is known, also after it moved and changed.
    expect(await use(key, "propose_import", { kind: "supplier", source, rows: [sup("1", "Nova Tents", { category: "Staging" })] })).toMatchObject({ waiting: false, already_there: 1 });
    expect(await use(key, "propose_import", { kind: "supplier", source, rows: [rows[1], sup("1", "Nova Tents", { category: "Transport" })] })).toMatchObject({ waiting: true, new: 1, changed: 1 });
    const [second] = (await mine()).waiting;
    expect(JSON.parse((await decide(second.id, second.seen)).text)).toMatchObject({ added: 1, changed: 1 });
    const found = await use(key, "find_records", { kind: "vendor", text: "nova" });
    expect(found.found).toBe(2);
    // Costs and tasks go the same way.
    const cost = (k: string, more: object = {}) => ({ key: k, where: `Row ${k}`, values: { supplier: "Nova Tents", title: "Tents", amount: 1200.5, currency: "EUR", due: "2027-05-01", invoice: `N-${k}`, ...more } });
    expect(await use(key, "propose_import", { kind: "cost", source: "Costs", rows: [cost("1")] })).toMatch(/Choose the event/);
    expect(await use(key, "propose_import", { kind: "cost", event: "s2-e03", source: "Costs", rows: [cost("1"), cost("2", { amount: "1.200,50" }), cost("3", { currency: "RSD" })] })).toMatchObject({ new: 1, problems: 2 });
    expect(await use(key, "propose_import", { kind: "task", event: "s2-e03", source: "Plan", rows: [{ key: "a", where: "Row 2", values: { title: "Order nova tents", due: "2027-04-01", owner: who } }] })).toMatchObject({ new: 1 });
    expect(await use(key, "propose_import", { kind: "company", source: "Sponsors", rows: [{ key: "a", where: "Row 2", values: { name: "Nova Drinks", domain: "https://www.nova-drinks.test/home" } }] })).toMatchObject({ new: 1 });
    for (const i of (await mine()).waiting) { const r = await decide(i.id, i.seen); expect([r.status, r.text]).toEqual([200, expect.stringContaining('"added":1')]); }
    expect(await use(key, "find_tasks", { text: "nova tents" })).toMatchObject({ found: 1, shown: [{ owner: who, due: "2027-04-01" }] });
    const spent = await use(key, "find_records", { kind: "expense", text: "N-1" });
    expect((await use(key, "read_record", { id: spent.shown[0].id })).record).toMatchObject({ amount: 1200.5, approved: null, by: who, scope: "s2-e03" });
    expect((await use(key, "find_imports")).map((i: { state: string }) => i.state)).toEqual(Array(5).fill("approved"));
    expect(JSON.parse((await staff.go("/api/imports?count=1")).text)).toEqual({ waiting: 0 });
    const reader = await makeKey(false);
    expect(await use(reader, "propose_import", { kind: "supplier", source, rows })).toBe("This key may only read.");
  });
  it("adds 300 rows in one go", async () => {
    const key = await makeKey(true), rows = Array.from({ length: 300 }, (_, n) => ({ key: `${n}`, where: `Row ${n}`, values: { name: `Bulk ${n} works`, category: "Other" } }));
    expect(await use(key, "propose_import", { kind: "supplier", source: "Bulk", rows })).toMatchObject({ new: 300 });
    const [i] = JSON.parse((await staff.go("/api/imports")).text).waiting, from = Date.now();
    expect(JSON.parse((await staff.go("/api/imports", json("POST", { id: i.id, seen: i.seen, skip: [] }))).text)).toMatchObject({ added: 300 });
    expect(Date.now() - from).toBeLessThan(8000);
  }, 30_000);
  it("keeps a reading key to reading, and everybody without a working key out", async () => {
    const key = await makeKey(false);
    expect((await ask(key, "tools/list")).data.result.tools.map((t: { name: string }) => t.name)).not.toContain("save_task");
    expect(await use(key, "save_task", { title: "No" })).toBe("This key may only read.");
    expect((await use(key, "find_tasks")).found).toBeGreaterThan(0);
    expect([(await ask("fon_x", "ping")).status, (await ask(`fon_${"x".repeat(43)}`, "ping")).status, (await ask(key, "ping", {}, { Origin: "https://evil.test" })).status, (await ask(key, "resources/list")).data.error.code]).toEqual([401, 401, 403, -32601]);
    // The key opens nothing else of the portal.
    expect((await fetch(`${PORTAL_URL}/api/work`, { headers: { Authorization: `Bearer ${key}` } })).status).toBe(401);
    const all = JSON.parse((await staff.go("/api/agents")).text) as { id: string; name: string; usedAt: string | null }[], mine = all.find((k) => k.name === "Reader")!;
    expect([!!mine.usedAt, JSON.stringify(all).includes(key.slice(4))]).toEqual([true, false]);
    expect((await staff.go(`/api/agents?id=${mine.id}`, { method: "DELETE" })).status).toBe(200);
    expect((await ask(key, "ping")).status).toBe(401);
  });
  it("connects Google with a key that only the server can open, shows a folder, and hides it when Google does", async () => {
    const google = process.env.GOOGLE_URL!, set = (x: object) => fetch(`${google}/test/set`, { method: "POST", body: JSON.stringify(x) });
    const key = await (await fetch(`${google}/test/key`)).json() as { client_email: string; private_key: string };
    const get = async (v: Visitor, path: string) => JSON.parse((await v.go(path)).text), send = async (v: Visitor, path: string, method: string, body: object = {}) => { const r = await v.go(path, json(method, body)); return { status: r.status, data: JSON.parse(r.text) }; };
    await set({});
    // Somebody who works in one event only.
    const guest = new Visitor(), [p] = await admin(`${REST_URL}/people`, "POST", { email: "gita@fon.test", name: "Gita Test" });
    await admin(`${REST_URL}/memberships`, "POST", { person_id: p.id, scope_id: "s2-e03", preset_id: "creative" });
    await admin(`${AUTH_URL}/admin/users`, "POST", { email: "gita@fon.test", password, email_confirm: true });
    await guest.send("/login", { email: "gita@fon.test", password });

    expect((await new Visitor().go("/api/connections", json("POST", key))).status).toBe(401);
    expect((await send(guest, "/api/connections", "POST", key)).status).toBe(403);
    expect((await send(staff, "/api/connections", "POST", { type: "authorized_user" })).status).toBe(400);
    expect((await send(staff, "/api/connections", "POST", { ...key, client_email: "other@pretend.iam.gserviceaccount.com" })).data.error).toMatch(/does not accept the key/);
    await set({ off: true });
    expect((await send(staff, "/api/connections", "POST", key)).data.error).toMatch(/Google Drive API is not switched on/);
    await set({});
    const made = await send(staff, "/api/connections", "POST", key);
    expect(made.data).toMatchObject([{ service: "google", account: key.client_email, problem: "" }]);
    const [kept] = await admin(`${REST_URL}/service_connections`, "GET");
    expect(JSON.stringify([made.data, kept])).not.toContain("PRIVATE KEY");
    expect(Buffer.from(kept.sealed, "base64").toString("latin1")).not.toContain("gserviceaccount");

    const place = { link: "https://drive.google.com/drive/folders/folder-main-0001?usp=sharing", scope: "s2-e03", audience: "staff" };
    expect((await send(staff, "/api/google", "POST", { ...place, link: "https://example.com/folders/folder-main-0001" })).status).toBe(400);
    expect((await send(staff, "/api/google", "POST", { ...place, link: "https://drive.google.com/drive/folders/never-shared-01" })).data.error).toMatch(/Share it with the address/);
    expect((await send(guest, "/api/google", "POST", place)).status).toBe(403);
    expect((await send(staff, "/api/google", "POST", place)).status).toBe(200);
    const read = (v: Visitor, now = true) => send(v, "/api/google/refresh", "POST", { id: "folder-main-0001", now });
    const again = () => admin(`${REST_URL}/google_places?id=eq.folder-main-0001`, "PATCH", { tried_at: null });
    expect((await read(guest, false)).data).toEqual({ read: true });
    // A second visitor right after does not ask Google again.
    const before = (await (await fetch(`${google}/test/asked`)).json()).asked;
    expect((await read(staff)).data).toEqual({ read: false });
    expect((await (await fetch(`${google}/test/asked`)).json()).asked).toBe(before);
    const files = async (v: Visitor) => (await get(v, "/api/google"))[0].files.map((f: { name: string; path: string }) => `${f.path}/${f.name}`).sort();
    expect(await files(guest)).toEqual(["/Stage notes", "Site/Plan.pdf", "Site/Supplier's list"]);
    expect(await get(guest, "/api/google/file?id=doc-notes-00001")).toEqual({ kind: "text", text: "Doors open at 18:00.", cut: false });
    expect(await get(guest, "/api/google/file?id=sheet-list-0001")).toMatchObject({ kind: "rows", sheets: ["It's first", "Second"], sheet: "It's first", rows: [["Company", "Price"], ["Example Lights", "1200"]] });
    expect(await get(guest, "/api/google/file?id=sheet-list-0001&sheet=Second")).toMatchObject({ rows: [["Other"]] });
    expect(await get(guest, "/api/google/file?id=pdf-plan-000001")).toEqual({ kind: "none" });
    expect((await guest.go("/api/google/file?id=folder-main-0001")).status).toBe(404);
    expect((await guest.go("/google-files")).status).toBe(200);

    // A broken key keeps the last list and tells whoever looks after it. Nobody else sees the connection.
    await set({ works: false }); await again();
    expect((await read(guest)).data).toEqual({ read: false });
    expect(await files(guest)).toHaveLength(3);
    expect((await get(staff, "/api/connections"))[0].problem).toMatch(/does not accept the key/);
    expect(await get(guest, "/api/connections")).toEqual([]);
    await set({});
    expect((await send(staff, "/api/connections", "PUT")).data[0].problem).toBe("");
    // Access that ends at Google ends here too, and the connection itself still works.
    await set({ closed: ["folder-main-0001"] }); await again(); await read(guest);
    expect((await get(guest, "/api/google"))[0]).toMatchObject({ files: [], problem: expect.stringMatching(/does not show this/) });
    expect((await get(staff, "/api/connections"))[0].problem).toBe("");
    // Money only for people who may see it.
    await send(staff, "/api/google", "POST", { ...place, audience: "finance" }).then(() => set({}));
    await send(staff, "/api/google", "POST", { ...place, audience: "finance" });
    expect([(await get(guest, "/api/google")).length, (await get(staff, "/api/google")).length]).toEqual([0, 1]);
    expect((await read(guest)).status).toBe(200);
    await again(); await read(staff);
    expect((await guest.go("/api/google/file?id=doc-notes-00001")).status).toBe(404);
    expect((await send(guest, "/api/connections", "DELETE")).status).toBe(403);
    expect((await send(staff, "/api/connections", "DELETE")).data).toEqual([]);
    expect((await get(staff, "/api/google"))[0].files).toEqual([]);
    expect((await staff.go("/api/google?id=folder-main-0001", { method: "DELETE" })).status).toBe(200);
    const log = JSON.stringify(await admin(`${REST_URL}/access_changes?table_name=in.(service_connections,google_places)`, "GET"));
    expect(log).not.toContain("sealed"); expect(log).toContain(key.client_email);
  }, 60_000);
  it("gives a colleague a new password with a link from the Users screen", async () => {
    expect((await staff.go("/api/people/link", json("POST", { person: who }))).status).toBe(403);
    const { key } = JSON.parse((await boss.go("/api/people/link", json("POST", { person: who }))).text), fresh = new Visitor(), pass = randomUUID();
    const r = await fresh.send("/set-password", { link: key, password: pass, again: pass });
    expect([r.status, (await fresh.go("/")).status]).toEqual([303, 200]);
    expect((await staff.go("/api/me")).status).toBe(401);
    expect((await new Visitor().send("/set-password", { link: key, password: next, again: next })).status).toBe(200);
  });
});

/** The real Janus in portal mode, with pretend-model.mjs in place of the AI model. */
describe("Janus", () => {
  const { MODEL_URL, JANUS_TEST_URL } = process.env as Record<string, string>;
  const mia = new Visitor(), leo = new Visitor(), json = (method: string, body: object): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const ids: Record<string, string> = {}, place = { scope: "s2-e03", page: "Tasks", record: "", name: "" };
  type Turn = { id: string; state: string; answer: string; problem: string; model: string; sources: { title: string; href: string }[]; changes: { id: string; title: string; state: string; href: string; lines: { name: string; from: string; to: string }[] }[] };
  beforeAll(async () => {
    for (const [name, v, preset] of [["mia", mia, "full"], ["leo", leo, "creative"]] as const) {
      const [p] = await admin(`${REST_URL}/people`, "POST", { email: `janus-${name}@fon.test`, name: `${name} Test` });
      ids[name] = p.id;
      await admin(`${REST_URL}/memberships`, "POST", [{ person_id: p.id, scope_id: "s2-e03", preset_id: preset }, ...(name === "mia" ? [{ person_id: p.id, scope_id: "company", preset_id: preset }] : [])]);
      await admin(`${AUTH_URL}/admin/users`, "POST", { email: `janus-${name}@fon.test`, password, email_confirm: true });
      expect((await v.send("/login", { email: `janus-${name}@fon.test`, password })).status).toBe(303);
    }
    for (let i = 0; i < 100 && !(await fetch(`${JANUS_TEST_URL}/health`).catch(() => null))?.ok; i++) await new Promise((go) => setTimeout(go, 500));
  }, 60_000);
  const ask = async (v: Visitor, text: string, talk: string = crypto.randomUUID()) => {
    const r = await v.go("/api/janus", json("POST", { talk, text, place }));
    const events = r.status === 200 ? r.text.trim().split("\n").map((l) => JSON.parse(l)) : [];
    return { talk, status: r.status, text: r.text, events, turn: events.at(-1)?.end as Turn };
  };
  const decide = async (v: Visitor, id: string, yes: boolean) => v.go("/api/janus/decide", json("POST", { id, yes }));

  it("is off at first, and only those who run the company switch it on", async () => {
    expect((await ask(mia, "say Hello")).text).toContain("Janus is switched off.");
    expect((await leo.go("/api/janus/settings", json("PUT", { on: true, monthTokens: 20_000_000 }))).status).toBe(403);
    expect(JSON.parse((await mia.go("/api/janus/settings", json("PUT", { on: true, monthTokens: 20_000_000 }))).text)).toMatchObject({ ready: true, on: true, answers: true, model: "pretend" });
  });
  it("answers bit by bit, remembers the conversation, and keeps it to one person", async () => {
    const a = await ask(mia, "say Hello there, this is a longer answer that arrives in more than one piece.");
    expect(a.turn).toMatchObject({ state: "answered", answer: "Hello there, this is a longer answer that arrives in more than one piece.", model: "pretend" });
    expect(a.events.filter((e) => "text" in e).length).toBeGreaterThan(1);
    expect((await ask(mia, "say Again", a.talk)).turn.answer).toBe("Again");
    const seen = await (await fetch(`${MODEL_URL}/test/last`)).json() as { system: string; turns: number; tools: string[] };
    expect(seen.turns).toBe(3);
    expect(seen.system).toContain("You help mia Test."); expect(seen.tools).toContain("find_tasks"); expect(seen.tools.length).toBe(15);
    expect(JSON.parse((await mia.go(`/api/janus?talk=${a.talk}`)).text).map((t: Turn) => t.answer)).toHaveLength(2);
    expect([(await leo.go(`/api/janus?talk=${a.talk}`)).status, (await ask(leo, "say Hi", a.talk)).status, (await leo.go(`/api/janus?talk=${a.talk}`, { method: "DELETE" })).status]).toEqual([404, 404, 404]);
    expect((await mia.go(`/api/janus?talk=${a.talk}`, { method: "DELETE" })).status).toBe(200);
    expect((await mia.go(`/api/janus?talk=${a.talk}`)).status).toBe(404);
  });
  it("reads with the rights of the person who asks, and prepares changes that the person saves", async () => {
    const made = await ask(mia, `call save_task ${JSON.stringify({ title: "Order the lights", event: "s2-e03", due: "2027-04-01", owner: ids.mia })}`);
    expect(made.turn.answer).toContain("Do not say that it is done");
    const [c] = made.turn.changes;
    expect(c).toMatchObject({ title: "Add the task “Order the lights”", state: "waiting" });
    expect(c.lines).toEqual(expect.arrayContaining([{ name: "Owner", from: "", to: "mia Test" }, { name: "Due date", from: "", to: "2027-04-01" }]));
    const find = async (v: Visitor) => JSON.parse((await v.go("/api/work")).text).filter((w: { title: string }) => w.title.startsWith("Order the lights"));
    expect(await find(mia)).toEqual([]);
    expect((await decide(leo, c.id, true)).status).toBe(404);
    const both = await Promise.all([decide(mia, c.id, true), decide(mia, c.id, true)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const [w] = await find(mia);
    expect(w).toMatchObject({ id: c.id, due: "2027-04-01", ownerId: ids.mia, creatorId: ids.mia, version: 1 });
    expect((await mia.go(`/api/work/history?id=${w.id}`)).text).toContain("mia Test with Janus");

    const read = await ask(mia, `call read_task {"id":"${w.id}"}`);
    expect(read.turn.answer).toContain("Order the lights"); expect(read.turn.sources).toEqual([{ title: "Order the lights", href: `/projects-tasks?record=${w.id}` }]); expect(read.events.some((e) => e.step === "Read a task")).toBe(true);
    // Somebody else changed it after Janus prepared this. Nothing is overwritten.
    const late = (await ask(mia, `call save_task {"id":"${w.id}","title":"Order the lights today"}`)).turn.changes[0];
    expect(late.lines).toEqual([{ name: "Title", from: "Order the lights", to: "Order the lights today" }]);
    expect((await mia.go("/api/work", json("PUT", { ...w, due: "2027-04-02" }))).status).toBe(200);
    expect(JSON.parse((await decide(mia, late.id, true)).text)).toMatchObject({ state: "failed", problem: expect.stringMatching(/Somebody changed it/) });
    expect((await find(mia))[0]).toMatchObject({ title: "Order the lights", due: "2027-04-02" });
    expect(JSON.parse((await decide(mia, late.id, false)).text)).toMatchObject({ state: "dropped" });
    // What cannot be saved never becomes a question for the person.
    const bad = await ask(mia, `call save_task {"title":"X","event":"s2-e03","owner":"${crypto.randomUUID()}"}\ncall save_task {"id":"${w.id}","status":"nonsense"}`);
    expect(bad.turn.changes).toEqual([]); expect(bad.turn.answer).toContain("There is no such person");

    // Leo belongs to one event, and sees nothing of the company.
    await mia.go("/api/work", json("PUT", { ...w, id: crypto.randomUUID(), title: "Company secret", scope: "company", version: 0 }));
    expect((await ask(mia, 'call find_tasks {"text":"Company secret"}')).turn.answer).toContain("Company secret");
    const leos = (await ask(leo, 'call find_tasks {"text":"Company secret"}\ncall portal_overview')).turn.answer;
    expect(leos).toContain('"found":0'); expect(leos).toContain("leo Test"); expect(leos).not.toContain("workingFor\":{\"id\":\"" + ids.mia);
  });
  it("prepares pages, dates, comments and lists as well", async () => {
    const t = (await ask(mia, `call save_page {"title":"Lights","event":"s2-e03","add":[{"type":"text","text":"Warm white"}]}\ncall add_date {"title":"Lights arrive","date":"2027-04-02","event":"s2-e03"}\ncall propose_import {"kind":"supplier","source":"Chat","rows":[{"key":"1","where":"Chat","values":{"name":"Lumen Janus"}}]}`)).turn;
    expect(t.changes.map((c) => [c.title, c.state])).toEqual([["Add the page “Lights”", "waiting"], ["Add the date “Lights arrive”", "waiting"]]);
    for (const c of t.changes) expect(JSON.parse((await decide(mia, c.id, true)).text)).toEqual({ state: "applied", problem: "" });
    const pages = (await mia.go("/api/pages")).text;
    expect(pages).toContain("Warm white"); expect(pages).toContain("Lights arrive");
    expect(t.answer).toContain('"waiting":true'); expect((await mia.go("/api/imports")).text).toContain("Lumen Janus");
  });
  it("stops, and saves an answer that nobody waited for", async () => {
    const talk = crypto.randomUUID(), now = async () => (JSON.parse((await mia.go(`/api/janus?talk=${talk}`)).text) as Turn[]).at(-1)!;
    const until = async (state: string) => { for (let i = 0; i < 60; i++) { const t = await now(); if (t.state === state) return t; await new Promise((go) => setTimeout(go, 250)); } return now(); };
    const long = ask(mia, "wait 20 Late", talk);
    await new Promise((go) => setTimeout(go, 1500));
    expect((await now()).state).toBe("running"); expect((await ask(mia, "say More", talk)).status).toBe(409);
    expect((await mia.go("/api/janus/stop", json("POST", { talk }))).status).toBe(200);
    expect((await long).turn.state).toBe("stopped");
    const gone = new AbortController(), left = mia.go("/api/janus", { ...json("POST", { talk, text: "wait 2 Still here", place }), signal: gone.signal }).catch(() => null);
    await new Promise((go) => setTimeout(go, 900)); gone.abort(); await left;
    expect(await until("answered")).toMatchObject({ answer: "Still here" });
  });
  it("lets nobody in without a pass that the portal signed", async () => {
    const mcp = (method: string, headers: Record<string, string> = {}) => fetch(`${PORTAL_URL}/api/janus/mcp`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { name: "find_tasks", arguments: {} } }) });
    const list = await (await mcp("tools/list")).text();
    expect(list).toContain("find_tasks"); expect(list).not.toContain("mia");
    const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url"), claims = { iss: "https://portal.freaks-of-nature", aud: "janus-portal", sub: ids.mia, org_id: "fon", jti: "x", exp: Math.floor(Date.now() / 1000) + 300 };
    for (const pass of ["", "x", `${part({ alg: "none" })}.${part(claims)}.`, `${part({ alg: "ES256" })}.${part(claims)}.${"A".repeat(86)}`]) expect((await mcp("tools/call", { Authorization: `Bearer ${pass}` })).status, pass.slice(0, 20)).toBe(401);
    expect((await mcp("tools/list", { Origin: "https://evil.test" })).status).toBe(403);
    expect((await fetch(`${JANUS_TEST_URL}/api/sessions`)).status).toBe(401);
    expect([(await new Visitor().go("/api/janus")).status, (await new Visitor().go("/api/janus/settings")).status]).toEqual([401, 401]);
  });
});

describe("personal data", () => {
  const json = (method: string, body: object): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  it("gives an administrator a copy of what one person left, and then deletes it, files and sign-in too", async () => {
    const boss = new Visitor(), guest = new Visitor(), helper = new Visitor(), mail = "gone@outside.test", words = "%PDF-my own words";
    for (const [name, isAdmin] of [["ruth", true], ["finn", false]] as const) {
      const [p] = await admin(`${REST_URL}/people`, "POST", { email: `privacy-${name}@fon.test`, name: `${name} Test`, is_admin: isAdmin });
      await admin(`${REST_URL}/memberships`, "POST", { person_id: p.id, scope_id: "company", preset_id: "full" });
      await admin(`${AUTH_URL}/admin/users`, "POST", { email: `privacy-${name}@fon.test`, password, email_confirm: true });
      expect((await (isAdmin ? boss : helper).send("/login", { email: `privacy-${name}@fon.test`, password })).status).toBe(303);
    }
    await admin(`${AUTH_URL}/admin/users`, "POST", { email: mail, password, email_confirm: true, app_metadata: { guest: true } });
    await admin(`${REST_URL}/business_records`, "POST", [{ kind: "outsider", id: "oprivac", scope_id: "s2-e03", data: { id: "oprivac", name: "Pat Gone", email: mail } },
      { kind: "access", id: "xprivac", scope_id: "s2-e03", data: { id: "xprivac", contactId: "oprivac", role: "vendor", scope: "s2-e03", ref: "vprivac", sections: [], invitations: [], activated: "2026-12-20T10:00:00.000Z", ended: null } }]);
    expect((await guest.send("/login", { email: mail, password })).status).toBe(303);
    const bytes = new Uint8Array(Buffer.from(words)), { id } = JSON.parse((await guest.go("/api/files", json("POST", { name: "cv.pdf", size: bytes.length }))).text);
    await guest.go(`/api/files?id=${id}&at=0`, { method: "PUT", body: bytes, headers: { "Content-Type": "application/octet-stream", "X-Sha256": createHash("sha256").update(bytes).digest("hex") } });
    expect((await guest.go("/api/files", json("POST", { id }))).status).toBe(200);
    await admin(`${REST_URL}/business_records`, "POST", { kind: "vendor", id: "vprivac", scope_id: "company", data: { id: "vprivac", name: "Gone Lights", contact: "Pat Gone", email: mail } });

    const terms = { names: ["Pat Gone"], emails: [mail], phones: [] }, call = (v: Visitor, x: object) => v.go("/api/personal", json("POST", x));
    expect([(await call(helper, { do: "find", terms })).status, (await new Visitor().go("/api/personal")).status, (await guest.go("/api/personal")).status]).toEqual([403, 401, 401]);
    expect(JSON.parse((await call(boss, { do: "people", words: "pat gone" })).text)).toMatchObject([{ name: "Pat Gone", email: mail }]);
    const { rows, seen } = JSON.parse((await call(boss, { do: "find", terms })).text) as { rows: { place: string; id: string; kind: string }[]; seen: string };
    expect(rows.map((r) => r.kind).sort()).toEqual(["access", "file", "outsider", "signin", "vendor"]);
    const copy = await call(boss, { do: "download", terms, rows });
    expect([copy.status, copy.headers.get("content-type")]).toEqual([200, "application/zip"]);
    expect(copy.text).toContain(words); expect(copy.text).toContain("Pat Gone");
    const done = await call(boss, { do: "erase", terms, rows, seen, reason: "asked" });
    expect(done.status, done.text).toBe(200);
    const { number } = JSON.parse(done.text);
    expect((await guest.go(`/files/${id}/x`)).status).not.toBe(200);
    expect((await new Visitor().send("/login", { email: mail, password })).status).toBe(200);
    expect((await admin(`${REST_URL}/business_records?id=eq.vprivac`, "GET"))[0].data).toMatchObject({ name: "Gone Lights", contact: `Deleted person ${number}`, email: "deleted@deleted.invalid" });
    expect(JSON.parse((await boss.go("/api/personal")).text).past.find((p: { number: number }) => p.number === number)).toMatchObject({ deleted: 4, cleaned: 1, offsite: 1 });
    expect((await boss.go("/api/personal", json("PUT", { category: "visitors", months: 12, ownerId: null }))).status).toBe(200);
  });
});
