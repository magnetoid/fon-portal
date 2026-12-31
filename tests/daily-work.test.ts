/** Order of work, history, and the calendar file. */
import { expect, it } from "vitest";
import { calendarFile, type FileEntry } from "@/data/calendar-file";
import { holdsUp, lateAndWaitedFor, makesLoop, waitProblem, waitsFor } from "@/data/dependencies";
import { newTasks, SAMPLE_EPISODES, taskId } from "@/data/setup";
import { createItem, filterWork, NO_OWNER, personName, type WorkItem } from "@/data/work";
import { changesIn, changeText, toHistory, type SavedLine } from "@/data/work-changes";

const today = "2026-12-26";
const task = (id: string, more: Partial<WorkItem> = {}): WorkItem => ({ ...createItem(id, { type: "task", title: id, scope: "s2-e03" }), ...more });

it("knows what waits for what, and ignores work that does not exist or is done", () => {
  const a = task("a", { due: "2026-12-20" }), b = task("b", { after: ["a", "gone"] }), c = task("c", { after: ["b"] });
  const all = [a, b, c];
  expect(waitsFor(b, all)).toEqual([a]);
  expect(holdsUp(a, all)).toEqual([b]);
  expect(holdsUp({ ...a, status: "done" }, all)).toEqual([]);
  expect(holdsUp(a, [a, { ...b, status: "done" }])).toEqual([]);
  expect([makesLoop(all, "a", "c"), makesLoop(all, "a", "a"), makesLoop(all, "c", "a")]).toEqual([true, true, false]);
});

it("warns about a late task and about dates in the wrong order", () => {
  const late = task("a", { due: "2026-12-20" }), after = task("b", { due: "2026-12-30" });
  expect(waitProblem(late, after, today)).toBe("late");
  expect(waitProblem(task("a", { due: "2027-01-05" }), after, today)).toBe("order");
  expect(waitProblem(task("a", { due: "2026-12-30" }), after, today)).toBe("");
  expect(waitProblem({ ...late, status: "done" }, after, today)).toBe("");
  expect(waitProblem(late, { ...after, status: "done" }, today)).toBe("");
});

it("shows a late task to its owner, then to the owner of the project, then to those who wait", () => {
  const late = { due: "2026-12-20" }, wait = task("w", { after: ["x"], ownerId: "digital-team" });
  const whose = (all: WorkItem[]) => ["artist-liaison", "creative-lead", "digital-team"].filter((p) => lateAndWaitedFor(all, today, p).length);
  const project = { ...createItem("p", { type: "project", title: "P", scope: "s2-e03" }), ownerId: "creative-lead" };
  expect(whose([task("x", { ...late, ownerId: "artist-liaison", projectId: "p" }), project, wait])).toEqual(["artist-liaison"]);
  expect(whose([task("x", { ...late, projectId: "p" }), project, wait])).toEqual(["creative-lead"]);
  expect(whose([task("x", late), wait])).toEqual(["digital-team"]);
  expect(whose([task("x", late)])).toEqual([]);
});

it("keeps the order of the catalogue in the tasks it makes", () => {
  const club = SAMPLE_EPISODES.find((e) => e.id === "s2-demo")!;
  const made = newTasks([], club, [{ id: "visuals", ownerId: null }, { id: "announcement", ownerId: null }] as never).filter((i) => i.type === "task" && i.after);
  for (const i of made) expect(i.after!.every((id) => id.startsWith(taskId(club.id, "")))).toBe(true);
});

it("finds work without an owner, and does not call a former colleague nobody", () => {
  const all = [task("a"), task("b", { ownerId: "creative-lead" })];
  expect(filterWork(all, { type: "task", episodeId: "all", scopes: [], ownerId: NO_OWNER }).map((i) => i.id)).toEqual(["a"]);
  expect([personName(null), personName("somebody-who-left")]).toEqual(["No owner", "Former colleague"]);
});

it("tells changes in words, and leaves out saves without one", () => {
  const before = task("a", { ownerId: null }), now = { ...before, status: "done" as const, ownerId: "creative-lead", due: "2027-01-05", brief: "Long text" };
  expect(changesIn(before, now).map((c) => changeText(c, []))).toEqual(["Status: Backlog → Done", "Owner: No owner → Creative lead", "Due date: nothing → 5 Jan 2027", "Brief changed"]);
  const row = { title: "A", status: "backlog", due: null, owner_id: null, scope_id: "club", details: { priority: "Normal" } } as NonNullable<SavedLine["after"]>;
  const lines: SavedLine[] = [{ id: 3, at: "2026-12-26T10:00:00Z", who: "", before: row, after: { ...row, status: "done" } }, { id: 2, at: "", who: "Ben", before: row, after: row }, { id: 1, at: "", who: "Ben", before: null, after: row }];
  expect(toHistory(lines).map((l) => [l.id, l.by, l.made, l.changes.length])).toEqual([["3", "Former colleague", false, 1], ["1", "Ben", true, 0]]);
});

it("writes a calendar file that other calendars read", () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  const entry: FileEntry = { id: "b 1", kind: "schedule", title: "Doors; bar, and żółć ".repeat(6).trim(), date: "2027-06-12", time: { start: "2027-06-12T23:00", end: "2027-06-13T01:30", zone: "Europe/Lisbon" }, place: "Club", href: "/schedule" };
  const day: FileEntry = { id: "d1", kind: "work", title: "Send offers", date: "2026-12-31", place: "Club", href: "/projects-tasks?record=d1" };
  const file = calendarFile([entry, day], "https://portal.test", now);
  const lines = file.split("\r\n");
  expect(lines.every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  expect(file.replaceAll("\r\n", "")).not.toMatch(/[\r\n]/);
  const whole = file.replaceAll("\r\n ", "");
  // Lisbon has summer time in June, so eleven in the evening is ten in UTC.
  expect(whole).toContain("DTSTART:20270612T220000Z\r\nDTEND:20270613T003000Z");
  expect(whole).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101");
  expect(whole).toContain("SUMMARY:Doors\\; bar\\, and żółć");
  expect(whole).toContain("UID:schedule-b-1@fon-portal");
  // The same record later: the same entry, but newer.
  const n = (f: string) => Number(/SEQUENCE:(\d+)/.exec(f)![1]);
  expect(n(calendarFile([entry], "", now + 1000))).toBeGreaterThan(n(file));
});
