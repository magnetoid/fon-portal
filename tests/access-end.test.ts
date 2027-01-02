import { expect, it } from "vitest";
import { dayAtFon, endingSoon, endsOf, endText, hasEnded, whyNotEnds } from "@/data/access-end";
import { stillOpen, type Me } from "@/data/me";
import { canOpen, type User } from "@/data/settings";

const TODAY = "2027-01-10";
it("counts the last day itself, at the time of FoN", () => {
  expect([hasEnded({ a: "2027-01-10" }, "a", TODAY), hasEnded({ a: "2027-01-09" }, "a", TODAY), hasEnded({ a: "2027-01-09" }, "b", TODAY), hasEnded(undefined, "a", TODAY)]).toEqual([false, true, false, false]);
  expect([dayAtFon(new Date("2027-07-01T23:30:00Z")), dayAtFon(new Date("2027-01-01T23:30:00Z"))]).toEqual(["2027-07-02", "2027-01-01"]);
  expect([endText({ a: "2027-01-12" }, "a", TODAY), endText({ a: "2027-01-09" }, "a", TODAY), endText({}, "a", TODAY)]).toEqual([" until 12 Jan", " (ended 9 Jan)", ""]);
});
it("drops a day without its place, and refuses only a new day that has passed", () => {
  expect(endsOf({ a: "2027-01-12", b: "2027-01-12" }, ["b"])).toEqual({ b: "2027-01-12" });
  expect([whyNotEnds({ a: "2027-01-09" }, {}, TODAY), whyNotEnds({ a: "2027-01-09" }, { a: "2027-01-09" }, TODAY), whyNotEnds({ a: TODAY }, {}, TODAY)]).toEqual([expect.stringMatching(/has passed/), "", ""]);
});
it("names who loses a place in two weeks, the first one first", () => {
  const places = [{ id: "a", label: "Pier" }, { id: "b", label: "Dune" }];
  expect(endingSoon([{ name: "Zoe", ends: { a: "2027-01-24", b: "2027-01-25" } }, { name: "Al", ends: { a: "2027-01-09", b: TODAY } }, { name: "No" }], places, TODAY)).toEqual([{ name: "Al", place: "Dune", day: TODAY }, { name: "Zoe", place: "Pier", day: "2027-01-24" }]);
});
it("closes the place for the person, and everything after the last one", () => {
  const me: Me = { id: "x", name: "X", title: "", isAdmin: false, events: [{ id: "a", name: "A", role: "full", until: "2027-01-09" }, { id: "b", name: "B", role: "full", until: "2027-01-20" }], colleagues: [] };
  expect([stillOpen(me, "2027-01-09") === me, stillOpen(me, TODAY)!.events.map((e) => e.id), stillOpen(me, "2027-02-01"), stillOpen({ ...me, isAdmin: true }, "2027-02-01")!.events]).toEqual([true, ["b"], null, []]);
  const user = { id: "u", active: true, scopes: ["a", "b"], ends: { a: "2020-01-01" } } as unknown as User;
  expect([canOpen(user, "a"), canOpen(user, "b")]).toEqual([false, true]);
});
