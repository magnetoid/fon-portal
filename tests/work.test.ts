import { beforeEach, describe, expect, it } from "vitest";
import { createItem, dueLabel, filterWork, isOverdue, safeLink, SAMPLE_WORK, sortWork, tasksOf, weekOf, workQueue } from "@/data/work";

const TODAY = "2026-12-23";
const task = (id: string, extra = {}) => createItem(id, { type: "task", title: id, ownerId: "creative-lead", ...extra });
const ids = (items: { id: string }[]) => items.map((i) => i.id);

describe("sample work", () => {
  it("has unique ids, and every task belongs to a project", () => {
    expect(new Set(ids(SAMPLE_WORK)).size).toBe(SAMPLE_WORK.length);
    const projects = ids(SAMPLE_WORK.filter((i) => i.type === "project"));
    for (const t of SAMPLE_WORK.filter((i) => i.type === "task")) expect(projects).toContain(t.projectId);
  });
});

describe("episode filter", () => {
  const items = [task("a", { scope: "company" }), task("b", { scope: "s2-demo" }), task("c", { scope: "s2-e03" })];
  const seen = (episodeId: string) => ids(filterWork(items, { type: "task", episodeId, scopes: [] }));
  it("keeps each episode's work apart", () => {
    expect(seen("all")).toEqual(["a", "b", "c"]);
    expect(seen("global")).toEqual(["a"]);
    expect(seen("s2-demo")).toEqual(["b"]);
  });
});

describe("queue", () => {
  const items = [
    task("doing", { status: "in-progress" }), task("review", { status: "review", due: "2026-12-20" }), task("todo", { due: "2026-12-30" }),
    task("later", { due: "2026-12-31" }), task("done", { status: "done", due: "2026-12-01" }), task("other", { ownerId: "finance-lead" }),
  ];
  const queue = (extra = {}) => workQueue(items, { episodeId: "all", scopes: [], today: TODAY, ownerId: "creative-lead", ...extra });
  it("splits my work into waiting and ready, undated last", () => {
    expect(ids(queue().waiting)).toEqual(["review", "doing"]);
    expect(ids(queue().ready)).toEqual(["todo", "later"]);
    expect(queue().completed).toEqual([]);
  });
  it("shows completed work only when asked", () => {
    expect(ids(queue({ showCompleted: true }).completed)).toEqual(["done"]);
  });
  it("filters by due date", () => {
    expect(ids(queue({ due: "overdue", showCompleted: true }).waiting)).toEqual(["review"]);
    expect(queue({ due: "overdue", showCompleted: true }).completed).toEqual([]);
    expect(ids(queue({ due: "next-7" }).ready)).toEqual(["todo"]);
    expect(ids(queue({ due: "none" }).waiting)).toEqual(["doing"]);
  });
});

describe("dates", () => {
  it("names today and tomorrow, and shows the year only when it differs", () => {
    expect(dueLabel(TODAY, TODAY)).toBe("Today");
    expect(dueLabel("2026-12-24", TODAY)).toBe("Tomorrow");
    expect(dueLabel("2026-12-30", TODAY)).toBe("30 Dec");
    expect(dueLabel("2027-01-05", TODAY)).toBe("5 Jan 2027");
    expect(dueLabel(null, TODAY)).toBe("No date");
  });
  it("starts weeks on Monday, across a year end and for a Sunday", () => {
    expect(weekOf("2027-01-01")[0]).toBe("2026-12-28");
    expect(weekOf("2027-01-03")).toEqual(weekOf("2026-12-28"));
  });
  it("never calls finished work overdue", () => {
    expect(isOverdue(task("a", { due: "2026-12-22" }), TODAY)).toBe(true);
    expect(isOverdue(task("a", { due: "2026-12-22", status: "done" }), TODAY)).toBe(false);
  });
  it("keeps undated work last in both directions", () => {
    const items = [task("none"), task("early", { due: "2026-01-01" }), task("late", { due: "2026-02-01" })];
    expect(ids(sortWork(items, "due-first"))).toEqual(["early", "late", "none"]);
    expect(ids(sortWork(items, "due-last"))).toEqual(["late", "early", "none"]);
  });
});

it("accepts only complete https links", () => {
  expect(safeLink(" https://www.figma.com/file/1 ")).toBe("https://www.figma.com/file/1");
  for (const bad of ["", "figma.com", "http://a.com", "javascript:alert(1)", "https://user:pw@a.com"]) expect(safeLink(bad)).toBeNull();
});

describe("store", () => {
  beforeEach(() => localStorage.clear());
  it("adds a project with a task for each action item, and saves it", async () => {
    const { addWork } = await import("@/data/work-store");
    const id = addWork({ type: "project", title: "New", scope: "s2-e03", department: "Finance" }, ["One", "Two"]);
    const saved = JSON.parse(localStorage.getItem("fon-work-v1")!);
    expect(tasksOf(saved, id).map((t) => [t.title, t.scope, t.department])).toEqual([["One", "s2-e03", "Finance"], ["Two", "s2-e03", "Finance"]]);
  });
});
