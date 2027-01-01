import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { AlertNote, TeamAlerts } from "@/components/work/alerts";
import { ALERT_RULES, alertOf, leadOf, teamAlerts } from "@/data/alerts";
import { newPerson, type People } from "@/data/people";
import { resetWork, todayHere } from "@/data/work-store";
import { addDays, createItem, type WorkItem } from "@/data/work";

const TODAY = "2027-01-20", LIS = "s2-e03";
const job = (id: string, more: Partial<WorkItem> = {}) => createItem(id, { type: "task", title: id, scope: LIS, ownerId: "ben", status: "in-progress", movedAt: `${TODAY}T08:00:00Z`, ...more });
const at = (more: Partial<WorkItem>) => alertOf(job("t", more), TODAY, ALERT_RULES);
const card = (id: string, managerId: string | null, scope = "company", vacant = false) => ({ ...newPerson(id), name: id, vacant, places: [{ scope, managerId, assistant: false }] });

it("says what is late, blocked, forgotten or taken by nobody, and nothing else", () => {
  expect(at({})).toBeNull();
  expect(at({ due: "2027-01-19" })).toMatchObject({ why: "late", text: "1 day late", above: false });
  expect(at({ due: "2027-01-18" })).toMatchObject({ text: "2 days late", above: true });
  expect(at({ due: "2027-01-10", status: "done" })).toBeNull();
  expect(at({ status: "blocked" })).toMatchObject({ why: "blocked", above: true });
  expect(at({ ownerId: null, due: "2027-01-22" })).toMatchObject({ why: "free", above: true });
  expect(at({ ownerId: null, due: "2027-02-22" })).toBeNull();
  const old = { movedAt: "2027-01-13T08:00:00+00:00" };
  expect(at(old)).toMatchObject({ why: "quiet", text: "Nothing has happened for 7 days", above: false });
  expect(at({ movedAt: "2027-01-11T08:00:00Z" })?.above).toBe(true);
  // A comment is a sign of life. What has not started, and what nobody ever saved, is not stuck.
  expect(at({ ...old, comments: [{ id: "c", authorId: "ben", text: "Waiting for the plan", at: "2027-01-19T10:00:00Z" }] })).toBeNull();
  expect(at({ ...old, status: "backlog" })).toBeNull();
  expect(at({ movedAt: undefined })).toBeNull();
  expect(alertOf(job("t", { due: "2020-01-01" }), "", ALERT_RULES)).toBeNull();
});

it("finds the person above, in the event before the company, and passes over open positions", () => {
  const people: People = [card("ana", null), card("gap", "ana", "company", true), card("ben", "gap"), card("dan", null, LIS)];
  expect(leadOf(people, "ben", LIS)).toBe("ana");
  people[2] = { ...people[2], places: [...people[2].places, { scope: LIS, managerId: "dan", assistant: false }] };
  expect([leadOf(people, "ben", LIS), leadOf(people, "ben", "s2-e04"), leadOf(people, "ana", LIS), leadOf(people, "nobody", LIS)]).toEqual(["dan", "ana", null, null]);
  // A circle in old data must not hang the page.
  expect(leadOf([card("x", "y", "company", true), card("y", "x", "company", true)], "x", LIS)).toBeNull();
});

it("shows others’ late work to one person: above the owner, then the owner of the project, then who runs the event", () => {
  const people: People = [card("ana", null), card("ben", "ana")];
  const work = [job("late", { due: "2027-01-10" }), job("fresh", { due: "2027-01-19" }), job("own", { ownerId: "ana", due: "2027-01-10" }), job("project", { type: "project", ownerId: "eva" }), job("free", { ownerId: null, due: TODAY, projectId: "project" }), job("lost", { ownerId: null, due: "2027-01-15" })];
  const see = (me: string, runs = false) => teamAlerts({ work, cases: [], people, today: TODAY, rules: ALERT_RULES }, me, () => runs).map((a) => a.id);
  expect(see("ana")).toEqual(["late"]);
  expect(see("eva")).toEqual(["free"]);
  expect(see("ben")).toEqual([]);
  // “own” has nobody above it, so it goes to whoever runs the event, but never back to its owner.
  expect(see("boss", true)).toEqual(["own", "lost"]);
  expect(see("ana", true)).toEqual(["late", "lost"]);
});

afterEach(() => { cleanup(); resetWork(); });
it("tells the owner that a task stands still", () => {
  const { rerender } = render(<AlertNote item={job("t", { movedAt: `${addDays(todayHere(), -8)}T08:00:00Z` })} />);
  expect(screen.getByText("Nothing has happened for 8 days")).toBeTruthy();
  rerender(<AlertNote item={job("t", { movedAt: new Date().toISOString() })} />);
  expect(screen.queryByText(/Nothing has/)).toBeNull();
});
it("keeps a long list short until somebody asks for all of it", () => {
  render(<TeamAlerts alerts={Array.from({ length: 7 }, (_, i) => ({ id: `t${i}`, kind: "work" as const, title: `Task ${i}`, text: "3 days late", scope: LIS, ownerId: null, days: 3 }))} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(5);
  fireEvent.click(screen.getByRole("button", { name: "Show all 7" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(7);
});
