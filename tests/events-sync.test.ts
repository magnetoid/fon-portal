import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { isEventInput, toEpisode, toInput, type EventInput, type SavedEvent } from "@/data/events";
import { syncEvents } from "@/data/events-sync";
import { emptyPlan } from "@/data/plan";
import { newEpisode, SAMPLE_EPISODES, type Episode } from "@/data/setup";
import { changeEpisode, getEpisodes, resetSetup, saveSetup } from "@/data/setup-store";

const LIS = "s2-e03";
let db: Map<string, SavedEvent>, puts: EventInput[], fail: number | null, stop: () => void;
const noticeNow = () => JSON.parse(sessionStorage.getItem("fon-event-notice-v1") ?? '""') as string;
const city = () => getEpisodes().find((e) => e.id === LIS)!.city;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const stored = (name: string, version: number, more: Partial<Episode> = {}): SavedEvent => ({ ...toInput({ ...newEpisode(LIS), status: "active", code: "S2/E03", name, ...more }, version) });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); resetSetup();
  db = new Map(); puts = []; fail = null; stop = () => {};
  // Another person forgets the versions the last test left in memory.
  globalThis.fetch = async () => Response.json([]);
  syncEvents("nobody")();
  globalThis.fetch = async (_to, init) => {
    if (fail === 0) throw new Error("offline");
    if (fail) return Response.json({ error: "Only an administrator can create an event." }, { status: fail });
    if (init?.method !== "PUT") return Response.json([...db.values()]);
    const e = JSON.parse(String(init.body)) as EventInput;
    puts.push(e);
    if ((db.get(e.id)?.version ?? 0) !== e.version) return Response.json({ error: "Somebody else changed this event." }, { status: 409 });
    db.set(e.id, { ...e, version: e.version + 1 });
    return Response.json({ version: e.version + 1 });
  };
});
afterEach(() => { stop(); vi.useRealTimers(); });

it("sends an event and gets the same one back", () => {
  const e = SAMPLE_EPISODES.find((x) => x.id === LIS)!;
  const input = JSON.parse(JSON.stringify(toInput(e, 0)));
  expect(isEventInput(input)).toBe(true);
  expect(toEpisode(input)).toEqual(JSON.parse(JSON.stringify(e)));
  expect(toEpisode({ ...input, plan: null }).plan).toEqual(emptyPlan(LIS, e.name, ""));
  expect([{ ...input, name: " " }, { ...input, id: "../x" }, { ...input, version: "1" }, { ...input, plan: {} }, { ...input, plan: { ...input.plan, costs: [{}] } }, null, []].map(isEventInput)).toEqual(Array(7).fill(false));
});

it("shows what the database has, and leaves samples and drafts alone", async () => {
  db.set(LIS, stored("Lis Be Freaks", 4, { city: "Porto" }));
  saveSetup("episodes", { ...newEpisode("mine"), name: "Idea" });
  const others = () => getEpisodes().filter((e) => e.id !== LIS);
  const before = others();
  stop = syncEvents("ana"); await tick();
  expect(city()).toBe("Porto");
  expect(others()).toEqual(before);
  changeEpisode("mine", { city: "Faro" }); changeEpisode("s2-demo", { city: "Faro" }); await tick(2000);
  expect(puts).toEqual([]);
});

it("sends once after typing stops, and again when typing went on meanwhile", async () => {
  stop = syncEvents("ana"); await tick();
  for (const text of ["B", "Br", "Braga"]) { changeEpisode(LIS, { city: text }); await tick(100); }
  await tick(1000);
  expect(puts.map((p) => [p.version, p.details.city])).toEqual([[0, "Braga"]]);
  changeEpisode(LIS, { city: "Faro" }); await tick(1000);
  expect(puts.at(-1)).toMatchObject({ version: 1, details: { city: "Faro" } });
});

it("takes the other person's version when two changed the same event, and says so", async () => {
  db.set(LIS, stored("Lis Be Freaks", 1));
  stop = syncEvents("ana"); await tick();
  db.set(LIS, stored("Lis Be Freaks", 2, { city: "Theirs" }));
  changeEpisode(LIS, { city: "Mine" }); await tick(1000);
  expect(city()).toBe("Theirs");
  expect(noticeNow()).toMatch(/Somebody else changed the city of Lis Be Freaks/);
});

it("keeps a change without a network and sends it later, also after the page was closed", async () => {
  db.set(LIS, stored("Lis Be Freaks", 1));
  stop = syncEvents("ana"); await tick();
  fail = 0; changeEpisode(LIS, { city: "Braga" }); await tick(1000);
  expect(noticeNow()).toMatch(/keeps trying/);
  stop(); fail = null; stop = syncEvents("ana"); await tick(10);
  expect([db.get(LIS)!.details.city, city(), noticeNow()]).toEqual(["Braga", "Braga", ""]);
});

it("never saves the unsent change of one person as another", async () => {
  stop = syncEvents("ana"); await tick();
  fail = 0; changeEpisode(LIS, { city: "Ana's" }); await tick(1000); stop();
  fail = null; stop = syncEvents("ben"); await tick(2000);
  expect(puts).toEqual([]);
});

it("turns a new event back into a draft when the person may not create one", async () => {
  stop = syncEvents("ana"); await tick();
  fail = 403; saveSetup("episodes", { ...newEpisode("new"), code: "S2/E20", name: "New night", status: "active" }); await tick(1000);
  expect(getEpisodes().find((e) => e.id === "new")!.status).toBe("draft");
  expect(noticeNow()).toBe("New night was not saved. Only an administrator can create an event.");
});
