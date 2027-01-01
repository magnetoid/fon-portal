import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { isStep, merge, tell } from "@/data/merge";
import { METRICS } from "@/data/metrics";

const act = (by: string, at: string) => ({ by, at });
it("keeps what two people changed in different fields", () => {
  const base = { title: "Doors", due: "2027-01-05", tags: ["a"], rows: [{ id: "1", text: "x" }, { id: "2", text: "y" }] };
  const { value, clashes } = merge(base, { ...base, title: "Doors open", tags: ["a", "b"], rows: [{ id: "1", text: "mine" }, base.rows[1]] }, { ...base, due: "2027-01-09", tags: ["a", "c"], rows: [base.rows[0], { id: "2", text: "theirs" }, { id: "3", text: "new" }] });
  expect(clashes).toEqual([]);
  expect(value).toMatchObject({ title: "Doors open", due: "2027-01-09", rows: [{ text: "mine" }, { text: "theirs" }, { text: "new" }] });
  expect(value.tags.toSorted()).toEqual(["a", "b", "c"]);
});
it("shows the current value where both changed the same one, and can put mine back", () => {
  const base = { title: "Doors", due: "1" }, mine = { title: "Mine", due: "1" }, theirs = { title: "Theirs", due: "2" };
  const now = merge(base, mine, theirs);
  expect([now.value, now.clashes.map((c) => [c.path, c.plain])]).toEqual([{ title: "Theirs", due: "2" }, [[["title"], true]]]);
  expect(tell(now.clashes)).toEqual({ fields: "title", yours: "Yours was: “Mine”." });
  expect(merge(base, mine, theirs, true).value).toEqual({ title: "Mine", due: "2" });
});
it("never joins two decisions, two next numbers or a deleted line that somebody changed", () => {
  const open = { review: null as object | null };
  expect(merge(open, { review: { ...act("a", "1"), answer: "yes" } }, { review: { ...act("b", "2"), answer: "no" } }).clashes).toHaveLength(1);
  expect(merge({ versions: [{ n: 1 }] }, { versions: [{ n: 1 }, { n: 2, x: 1 }] }, { versions: [{ n: 1 }, { n: 2, x: 2 }] }).clashes).toEqual([expect.objectContaining({ plain: false })]);
  const was = { rows: [{ id: "1", text: "x" }] };
  expect(merge(was, { rows: [] }, { rows: [{ id: "1", text: "y" }] })).toMatchObject({ value: { rows: [{ text: "y" }] }, clashes: [{ plain: false }] });
  expect(merge(was, { rows: [] }, was)).toMatchObject({ value: { rows: [] }, clashes: [] });
});
it("knows a decision from a plain change", () => {
  const x = { title: "A", status: "open", review: null as object | null, log: [] as object[] };
  expect([{ ...x, title: "B" }, { ...x, status: "done" }, { ...x, review: { ...act("a", "1"), answer: "yes" } }, { ...x, log: [act("a", "1")] }].map((y) => isStep(x, y))).toEqual([false, true, true, true]);
  expect(isStep({ ...x, review: act("a", "1") }, x)).toBe(true);
});
it("gives the database the same figures as the portal, with the right that opens each", () => {
  const sql = readFileSync("supabase/migrations/20270110010000_reports.sql", "utf8");
  const rows = [...sql.matchAll(/^ {2}\('([a-z-]+)', '([^']+)', (true|false)\)/gm)].map((m) => [m[1], m[2], m[3] === "true"]);
  expect(rows).toEqual(METRICS.map((m) => [m.id, m.fn, m.unit === "eur" || m.unit === "times"]));
});
