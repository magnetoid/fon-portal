import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mayChange, signInAs, type Me } from "@/data/me";
import { newEpisode, SAMPLE_EPISODES } from "@/data/setup";
import { resetSetup, saveSetup } from "@/data/setup-store";
import { isSharedWork, isWorkInput, toWorkInput, toWorkItem, type SavedWork, type WorkInput } from "@/data/shared-work";
import { createItem, SAMPLE_WORK, type WorkItem } from "@/data/work";
import { addComment, addWork, getWork, moveWork, resetWork, setWork, updateWork } from "@/data/work-store";
import { syncWork } from "@/data/work-sync";

const LIS = "s2-e03", ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222";
const person = (id: string, role = "creative"): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: LIS, name: "Lis Be Freaks", role }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] });
let db: Map<string, SavedWork>, puts: WorkInput[], posts: string[], fail: number | null, stop: () => void;
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const here = (id: string) => getWork().find((i) => i.id === id);
const stored = (id: string, version: number, more: Partial<WorkItem> = {}): SavedWork => ({ ...toWorkInput(createItem(id, { type: "task", title: "Call the venue", scope: LIS, ...more }), version), creatorId: more.creatorId ?? BEN, comments: more.comments ?? [] });
const begin = (who = ANA) => { stop(); signInAs(person(who)); stop = syncWork(who); };

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetSetup(); resetWork();
  // Another person forgets the versions the last test left in memory.
  globalThis.fetch = async () => Response.json([]);
  syncWork("nobody")();
  db = new Map(); puts = []; posts = []; fail = null; stop = () => {};
  globalThis.fetch = async (to, init) => {
    if (fail === 0) throw new Error("offline");
    if (fail) return Response.json({ error: "You do not belong to this event." }, { status: fail });
    if (init?.method === "POST") {
      const c = JSON.parse(String(init.body)) as { id: string; workId: string; text: string }, w = db.get(c.workId);
      posts.push(c.text);
      if (!w) return Response.json({ error: "Not saved yet." }, { status: 424 });
      if (!w.comments.some((x) => x.id === c.id)) db.set(w.id, { ...w, comments: [...w.comments, { id: c.id, authorId: ANA, text: c.text, at: "2026-12-30T10:00:00+00:00" }] });
      return Response.json({});
    }
    if (init?.method !== "PUT") return Response.json([...db.values()]);
    expect(String(to)).toBe("/api/work");
    const w = JSON.parse(String(init.body)) as WorkInput, old = db.get(w.id);
    puts.push(w);
    if (w.projectId && !db.has(w.projectId)) return Response.json({ error: "Not saved yet." }, { status: 424 });
    if ((old?.version ?? 0) !== w.version) return Response.json({ error: "Somebody else changed this." }, { status: 409 });
    db.set(w.id, { ...w, version: w.version + 1, creatorId: old?.creatorId ?? ANA, comments: old?.comments ?? [] });
    // Like the database: the tasks of a project move with it.
    if (old && old.scope !== w.scope) for (const t of [...db.values()].filter((x) => x.projectId === w.id)) db.set(t.id, { ...t, scope: w.scope, version: t.version + 1 });
    return Response.json({ version: w.version + 1 });
  };
});
afterEach(() => { stop(); signInAs(null); vi.useRealTimers(); });

it("sends work and gets the same back, with a real owner or a sample role", () => {
  for (const ownerId of [null, ANA, "marketing-lead"]) {
    const item = createItem("t1", { type: "task", title: "Call", scope: LIS, ownerId, due: "2027-01-05", links: ["https://example.com/a"], template: { id: "x", version: 1, due: null }, creatorId: ANA });
    const input = JSON.parse(JSON.stringify(toWorkInput(item, 0))) as WorkInput;
    expect(isWorkInput(input)).toBe(true);
    expect(input.ownerId).toBe(ownerId === ANA ? ANA : null);
    expect(toWorkItem({ ...input, creatorId: ANA, comments: [] })).toEqual(item);
  }
  expect(isWorkInput(toWorkInput({ ...createItem("t2", { type: "task", title: "Call", scope: LIS }), after: ["t1"] }, 0))).toBe(true);
  const good = toWorkInput(createItem("t1", { type: "task", title: "Call", scope: LIS }), 0), d = good.details;
  const bad = [{ ...good, title: " " }, { ...good, id: "../x" }, { ...good, status: "later" }, { ...good, due: "2027-02-31" }, { ...good, ownerId: "marketing-lead" }, { ...good, type: "project", projectId: "p" },
    { ...good, details: { ...d, links: ["javascript:alert(1)"] } }, { ...good, details: { ...d, secret: 1 } }, null, []];
  expect(bad.map(isWorkInput)).toEqual(bad.map(() => false));
});

it("never shares sample work, what was added to it, or work of drafts and sample events", async () => {
  const shared = (i: WorkItem) => isSharedWork(i, [...SAMPLE_WORK, i], SAMPLE_EPISODES);
  expect(SAMPLE_WORK.some(shared)).toBe(false);
  const task = (more: Partial<WorkItem>) => createItem("n", { type: "task", title: "N", ...more });
  expect([task({}), task({ scope: LIS }), task({ scope: "s2-demo" }), task({ scope: LIS, projectId: "identity" }), task({ scope: "gone" })].map(shared)).toEqual([true, true, false, false, false]);
  const before = JSON.stringify(SAMPLE_WORK);
  begin(); await tick();
  saveSetup("episodes", { ...newEpisode("idea"), name: "Idea" });
  updateWork("identity", { title: "Mine" }); addComment("identity", "Hi"); addWork({ type: "task", title: "Under a sample", scope: LIS, projectId: "identity" }); addWork({ type: "task", title: "Of a draft", scope: "idea" });
  await tick(5000);
  expect([puts, posts, noticeNow()]).toEqual([[], [], ""]);
  expect(JSON.stringify(SAMPLE_WORK)).toBe(before);
});

it("sends a project before its tasks, and shows what others add without a reload", async () => {
  begin(); await tick();
  const id = addWork({ type: "project", title: "Night", scope: LIS }, ["One", "Two"]);
  expect(here(id)!.creatorId).toBe(ANA);
  await tick(1000);
  expect(puts.map((p) => p.title)).toEqual(["Night", "One", "Two"]);
  db.set("theirs", stored("theirs", 1)); await tick(30_000);
  expect(here("theirs")!.title).toBe("Call the venue");
  db.delete("theirs"); await tick(30_000);
  expect([here("theirs"), !!here(id), noticeNow()]).toEqual([undefined, true, ""]);
});

it("also sends an older project from this browser when a task is added to it", async () => {
  setWork([...getWork(), createItem("old", { type: "project", title: "Old", scope: LIS })]);
  begin(); await tick(2000);
  expect(puts).toEqual([]);
  addWork({ type: "task", title: "New", scope: LIS, projectId: "old" }); await tick(1000);
  expect(puts.map((p) => p.title)).toEqual(["Old", "New"]);
});

it("takes the other person's version and says so, but not when only the answer got lost", async () => {
  db.set("t", stored("t", 1)); begin(); await tick();
  db.set("t", stored("t", 2, { status: "done" })); updateWork("t", { status: "blocked" }); await tick(1000);
  expect([here("t")!.status, noticeNow()]).toEqual(["done", expect.stringMatching(/Somebody else changed the status of Call the venue/)]);
  sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null, storageArea: sessionStorage }));
  db.set("t", stored("t", 3, { status: "review" })); updateWork("t", { status: "review" }); await tick(1000);
  expect([here("t")!.status, noticeNow()]).toEqual(["review", ""]);
});

it("keeps changes and comments without a network, and sends them once later", async () => {
  db.set("t", stored("t", 1)); begin(); await tick();
  fail = 0; updateWork("t", { status: "done" }); addComment("t", "Finished"); await tick(1000);
  expect(noticeNow()).toMatch(/keeps trying/);
  expect(here("t")!.comments[0]).toMatchObject({ text: "Finished", unsent: true });
  fail = null; await tick(31_000);
  expect([db.get("t")!.status, db.get("t")!.comments.length, posts]).toEqual(["done", 1, ["Finished"]]);
  expect(here("t")!.comments).toEqual([{ id: expect.any(String), authorId: ANA, text: "Finished", at: "2026-12-30T10:00:00+00:00" }]);
});

it("shows a comment by somebody else, although the task itself did not change", async () => {
  db.set("t", stored("t", 1)); begin(); await tick();
  db.set("t", { ...db.get("t")!, comments: [{ id: "c", authorId: BEN, text: "Ready?", at: "2026-12-30T09:00:00+00:00" }] }); await tick(30_000);
  expect(here("t")!.comments.map((c) => c.text)).toEqual(["Ready?"]);
});

it("keeps what one person could not send for them, away from the next person", async () => {
  db.set("t", stored("t", 1)); begin(); await tick();
  fail = 0; updateWork("t", { title: "Ana's words" }); addWork({ type: "task", title: "Ana's task", scope: LIS }); await tick(1000);
  fail = null; puts = []; db.clear(); begin(BEN); await tick(2000);
  expect([puts, getWork().length]).toEqual([[], SAMPLE_WORK.length]);
  db.set("t", stored("t", 1)); begin(ANA); await tick(2000);
  expect([db.get("t")!.title, [...db.values()].map((w) => w.title).includes("Ana's task")]).toEqual(["Ana's words", true]);
});

it("puts a refused change back, keeps refused new work, and says why", async () => {
  db.set("t", stored("t", 1)); begin(); await tick();
  const real = globalThis.fetch;
  globalThis.fetch = async (to, init) => (init?.method === "PUT" ? Response.json({ error: "The owner does not belong to this event." }, { status: 422 }) : real(to, init));
  updateWork("t", { title: "Not allowed" }); await tick(1000);
  expect([here("t")!.title, noticeNow()]).toEqual(["Call the venue", "Not allowed was not saved. The owner does not belong to this event."]);
  const id = addWork({ type: "project", title: "New", scope: LIS }, ["Part"]); await tick(1000);
  expect([!!here(id), noticeNow()]).toEqual([true, "New was not saved. The owner does not belong to this event. It stays in this browser only."]);
});

it("moves a project with its tasks, and does not move shared work into a sample event", async () => {
  begin(); await tick();
  const id = addWork({ type: "project", title: "Night", scope: LIS }, ["One"]); await tick(1000); puts = [];
  moveWork(id, "company"); await tick(1000);
  expect([puts.map((p) => [p.title, p.scope]), getWork().filter((i) => i.projectId === id).map((i) => i.scope)]).toEqual([[["Night", "company"]], ["company"]]);
  puts = []; moveWork(id, "s2-demo"); await tick(1000);
  expect([puts, here(id)!.scope, noticeNow()]).toEqual([[], "company", expect.stringMatching(/cannot move/)]);
});

it("lets the owner, the maker and full access change it", () => {
  const item = createItem("t", { type: "task", title: "T", scope: LIS, creatorId: BEN });
  const may = (me: Me | null, i = item) => { signInAs(me); return mayChange(i); };
  expect([may(null), may(person(BEN)), may(person(ANA)), may(person(ANA), { ...item, ownerId: ANA }), may(person(ANA, "full")), may(person(ANA, "full"), { ...item, scope: "company" }), may({ ...person(ANA), isAdmin: true }), may(person(ANA), SAMPLE_WORK[0])])
    .toEqual([true, true, false, true, true, false, true, true]);
});

it("brings back the sample without touching shared work", async () => {
  db.set("t", stored("t", 1)); begin(); await tick();
  updateWork("identity", { title: "Changed" }); resetWork(); await tick(1000);
  expect([here("identity")!.title, !!here("t"), db.size]).toEqual(["Episode identity", true, 1]);
});

it("follows what another tab of the same person saved", async () => {
  db.set("t", stored("t", 1)); begin(); await tick();
  const saved = stored("t", 2, { status: "review" }); db.set("t", saved);
  localStorage.setItem("fon-work-v1", JSON.stringify(getWork().map((i) => (i.id === "t" ? toWorkItem(saved) : i))));
  localStorage.setItem("fon-work-sync-v1", JSON.stringify({ personId: ANA, versions: { t: 2 }, waiting: [] }));
  setWork(JSON.parse(localStorage.getItem("fon-work-v1")!));
  window.dispatchEvent(new StorageEvent("storage", { key: "fon-work-sync-v1", storageArea: localStorage }));
  updateWork("t", { title: "Call them again" }); await tick(1000);
  expect([puts.at(-1)!.version, db.get("t")!.title, noticeNow()]).toEqual([2, "Call them again", ""]);
});
