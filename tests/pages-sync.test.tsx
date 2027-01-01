import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PagesScreen } from "@/components/shared/pages";
import { WorkspaceProvider } from "@/components/workspace";
import { signInAs, type Me } from "@/data/me";
import { syncPages } from "@/data/pages-sync";
import { resetSetup } from "@/data/setup-store";
import { newBlock, SAMPLE_SHARED, type Page } from "@/data/shared";
import { isEntryInput, pageEntries, toEntryInput, type EntryInput, type SavedEntry } from "@/data/shared-pages";
import { makeLink } from "@/data/page-share";
import { isSharedId } from "@/data/numbering";
import { changeLinks, getShared, postPageComment, removeDate, removePage, resetShared, resolveComment, saveShared } from "@/data/shared-store";

const ask = vi.hoisted(() => ({ page: "" }));
vi.mock("next/navigation", () => ({ usePathname: () => "/pages", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(ask) }));
const LIS = "s2-e03", ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222", AT = "2026-12-30T10:00:00.000Z";
const person = (id: string): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: LIS, name: "Lis Be Freaks", role: "creative" }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] });
const page = (id: string, more: Partial<Page> = {}): Page => ({ id, title: "Doors", scope: LIS, module: "", blocks: [{ id: "b1", type: "text", text: "At ten" }], updatedAt: AT, ...more });
let db: Map<string, SavedEntry>, puts: EntryInput[], deleted: string[], refuse: number, offline: boolean, who: string, stop: () => void;
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const here = (id: string) => getShared().pages.find((p) => p.id === id);
const put = (p: Page, version = 1) => db.set(`page:${p.id}`, { id: `page:${p.id}`, kind: "page", version, record: { creatorId: BEN, ...p } });
const begin = async (id = ANA) => { stop(); who = id; signInAs(person(id)); stop = syncPages(id); await tick(); };

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetSetup(); resetShared();
  globalThis.fetch = async () => Response.json([]);
  syncPages("nobody")();
  db = new Map(); puts = []; deleted = []; refuse = 0; offline = false; stop = () => {};
  globalThis.fetch = async (to, init) => {
    if (offline) throw new Error("offline");
    const url = String(to);
    if (init?.method === "DELETE") {
      if (refuse) return Response.json({ error: "Only its maker." }, { status: refuse });
      const id = decodeURIComponent(url.split("=")[1]);
      deleted.push(id); db.delete(id);
      for (const [k, e] of db) if (e.kind === "comment" && `page:${e.record.pageId}` === id) db.delete(k);
      return Response.json({});
    }
    expect(url).toBe("/api/pages");
    if (init?.method !== "PUT") return Response.json([...db.values()]);
    const e = JSON.parse(String(init.body)) as EntryInput, id = `${e.kind}:${e.record.id as string}`, old = db.get(id);
    puts.push(e);
    expect(isEntryInput(e), JSON.stringify(e)).toBe(true);
    if (refuse) return Response.json({ error: "Not yours." }, { status: refuse });
    if (e.kind === "comment" && !db.has(`page:${e.record.pageId as string}`)) return Response.json({}, { status: 424 });
    if (!old && e.version) return Response.json({}, { status: 410 });
    if ((old?.version ?? 0) !== e.version) return Response.json({}, { status: 409 });
    const more = e.kind === "comment" ? { authorId: who, at: AT, resolved: e.record.resolved ? { by: who, at: AT } : null } : { creatorId: who, updatedAt: AT };
    db.set(id, { id, kind: e.kind, version: e.version + 1, record: { ...e.record, ...more } } as never);
    return Response.json({ version: e.version + 1 });
  };
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); });

it("accepts everything the screens make, and refuses unknown kinds, fields and days", () => {
  const all = [...pageEntries(SAMPLE_SHARED), ...pageEntries({ pages: [page("n", { blocks: [newBlock("table"), newBlock("divider"), { ...newBlock("link"), url: "https://x.te", preview: "large" }, { ...newBlock("image"), assetId: "a2", pin: null }] })], dates: [] })].map((e) => toEntryInput(e, 0));
  const uuid = (r: EntryInput) => (r.kind === "comment" ? { ...r, record: { ...r.record, id: ANA } } : r.kind === "link" ? { ...r, record: { ...r.record, id: "gmzzzaa" } } : r);
  expect(all.map((r) => isEntryInput(uuid(JSON.parse(JSON.stringify(r)))))).toEqual(all.map(() => true));
  const p = toEntryInput(pageEntries({ pages: [page("n")], dates: [] })[0], 0), d = { kind: "date", version: 0, record: { id: "d", kind: "hold", title: "T", scope: LIS, date: "2027-02-01" } };
  const bad = [{ ...p, kind: "toString" }, { ...p, record: { ...p.record, creatorId: BEN } }, { ...p, record: { ...p.record, title: " " } }, { ...p, record: { ...p.record, module: "Other" } }, { ...p, record: { ...p.record, blocks: [{ id: "b", type: "script", text: "" }] } }, { ...p, record: { ...p.record, id: "a:b" } }, { ...d, record: { ...d.record, date: "2027-02-31" } }, { ...d, record: { ...d.record, date: null } }, { ...d, version: -1 }, null];
  expect(bad.map(isEntryInput)).toEqual(bad.map(() => false));
});

it("shares new pages, dates and comments, and never the samples or what is about them", async () => {
  await begin();
  saveShared("pages", { ...SAMPLE_SHARED.pages[0], title: "Mine" });
  postPageComment(SAMPLE_SHARED.pages[0], { blockId: null, parentId: null, text: "Sample" }, "k");
  saveShared("pages", page("demo", { scope: "s2-demo" }));
  await tick(2000);
  expect(puts).toEqual([]);
  saveShared("pages", page("a"));
  postPageComment(page("a"), { blockId: "b1", parentId: null, text: "Why ten?" }, "k");
  saveShared("dates", { id: "d", kind: "hold", title: "Load-in", scope: LIS, date: "2027-02-01" });
  await tick(2000);
  expect(puts.map((e) => e.kind)).toEqual(["page", "comment", "date"]);
  expect(db.size).toBe(3);
  expect(getShared().pages.some((p) => p.id === "p-handover")).toBe(true);
});

it("shows what others write, and takes their version when both changed it", async () => {
  put(page("a")); await begin();
  expect(here("a")?.creatorId).toBe(BEN);
  put(page("a", { title: "Ben's" }), 2);
  saveShared("pages", { ...here("a")!, title: "Ana's" });
  await tick(2000);
  expect([here("a")?.title, noticeNow()]).toEqual(["Ben's", expect.stringMatching(/Somebody else changed the title of Ben's.*Ana's/)]);
  put(page("a", { title: "Later" }), 3); await tick(20_000);
  expect(here("a")?.title).toBe("Later");
});

it("deletes a page with its comments for everybody, also when the network comes back later", async () => {
  await begin(); saveShared("pages", page("a")); saveShared("dates", { id: "d", kind: "hold", title: "Load-in", scope: LIS, date: "2027-02-01" });
  postPageComment(page("a"), { blockId: null, parentId: null, text: "Hm" }, "k"); await tick(2000);
  offline = true; removePage("a"); removeDate("d"); await tick(1000);
  expect(deleted).toEqual([]);
  offline = false; await tick(20_000);
  expect([deleted, db.size, here("a")]).toEqual([["page:a", "date:d"], 0, undefined]);
});

it("brings back a page that may not be deleted, and says why", async () => {
  put(page("a")); await begin();
  refuse = 403; removePage("a"); await tick(100);
  expect([here("a")?.title, noticeNow()]).toEqual(["Doors", "It was not deleted. Only its maker."]);
});

it("removes a page that somebody deleted, also while it is being written", async () => {
  put(page("a")); put(page("b")); await begin();
  postPageComment(here("a")!, { blockId: null, parentId: null, text: "Hm" }, "k"); await tick(2000);
  db.clear(); saveShared("pages", { ...here("a")!, title: "Still here" }); await tick(2000);
  expect([here("a"), here("b"), noticeNow()]).toEqual([undefined, undefined, "Somebody deleted Still here, so your last change was not saved."]);
  expect(getShared().comments?.some((c) => c.pageId === "a")).toBe(false);
});

it("sends an answer after its comment, and a decision with the next version", async () => {
  put(page("a")); await begin();
  offline = true; postPageComment(here("a")!, { blockId: null, parentId: null, text: "One" }, "k");
  const root = getShared().comments!.at(-1)!.id;
  postPageComment(here("a")!, { blockId: null, parentId: root, text: "Two" }, "k"); await tick(2000);
  offline = false; puts = []; await tick(20_000);
  expect(puts.map((e) => e.record.text)).toEqual(["One", "Two"]);
  resolveComment(root, true); await tick(2000);
  expect(puts.at(-1)).toMatchObject({ version: 1, record: { id: root, resolved: true } });
  expect(getShared().comments!.find((c) => c.id === root)?.resolved?.by).toBe(ANA);
});

it("keeps what one person could not send away from the next person", async () => {
  await begin(); offline = true; saveShared("pages", page("a")); await tick(2000);
  offline = false; await begin(BEN); await tick(30_000);
  expect([here("a"), puts.length]).toEqual([undefined, 0]);
  await begin(ANA); await tick(2000);
  expect(db.has("page:a")).toBe(true);
});

it("offers to delete only what is yours", async () => {
  put(page("a")); put(page("b", { creatorId: ANA })); await begin(); vi.useRealTimers();
  const deletes = (id: string) => { cleanup(); ask.page = id; render(<WorkspaceProvider><PagesScreen /></WorkspaceProvider>); return !!screen.queryByText("Delete page"); };
  expect([deletes("a"), deletes("b"), deletes("p-start")]).toEqual([false, true, true]);
});

it("shares a link for people outside with the team, and the database writes down who and when", async () => {
  put(page("p1")); await begin();
  const terms = { audience: "Venue", channel: "", download: false, until: null };
  expect(changeLinks((all, a) => makeLink(all, here("p1")!, terms, "2026-12-30", a))).toBe("");
  await tick(1500);
  const sent = puts.find((x) => x.kind === "link")!;
  expect(sent.record).toMatchObject({ pageId: "p1", audience: "Venue", n: 1, title: "Doors", off: false });
  expect([isSharedId(sent.record.id), "copy" in sent.record, "log" in sent.record]).toEqual([true, false, false]);
  // Somebody else switches it off. It closes here too.
  const id = sent.record.id as string, mine = getShared().links!.find((x) => x.id === id)!, off = { by: BEN, at: AT };
  db.set(`link:${id}`, { id: `link:${id}`, kind: "link", version: 2, record: { ...mine, revoked: off } }); await tick(60_000);
  expect(getShared().links!.find((x) => x.id === id)!.revoked).toEqual(off);
});
it("joins what two people wrote in different parts of a page, without a notice", async () => {
  const two = [{ id: "b1", type: "text" as const, text: "At ten" }, { id: "b2", type: "text" as const, text: "North gate" }];
  put(page("p1", { blocks: two })); await begin();
  put(page("p1", { blocks: [two[0], { ...two[1], text: "South gate" }] }), 2);
  saveShared("pages", page("p1", { blocks: [{ ...two[0], text: "At nine" }, two[1]] }));
  await tick(5000);
  expect(here("p1")!.blocks.map((b) => b.text)).toEqual(["At nine", "South gate"]);
  expect(noticeNow()).toBe("");
});
