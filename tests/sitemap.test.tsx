import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VenueScreen } from "@/components/production/venue";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import type { Production } from "@/data/production";
import { EMPTY_PRODUCTION, SAMPLE_PRODUCTION } from "@/data/production-sample";
import { resetProduction } from "@/data/production-store";
import { resetSettings } from "@/data/settings-store";
import { emptyPlot, emptyZone, savePlot, saveZone } from "@/data/site";
import { changesSince, fit, mapOf, place, register, reshape, takeOff, unplaced } from "@/data/sitemap";

const scope = "s2-e03";
const act = { by: "production-lead", at: "2026-12-20T10:00:00.000Z" };
const ok = (r: Production | string) => { if (typeof r === "string") throw new Error(r); return r; };
function base() {
  let s = EMPTY_PRODUCTION;
  for (const label of ["A1", "A2"]) s = ok(savePlot(s, { ...emptyPlot(scope), label }));
  return ok(saveZone(s, { ...emptyZone(scope), name: "Backstage", date: "2027-03-13" }));
}
const shape = (s: Production, key: string) => mapOf(s, scope).shapes.find((x) => `${x.kind}:${x.id}` === key)!;

describe("site map rules", () => {
  it("draws only what the tables have, once, on a free spot", () => {
    let s = base();
    expect(place(s, scope, "plot", "p9")).toMatch(/not in the table of plots/);
    expect(place(s, "s2-demo", "zone", "z1")).toMatch(/not in the table of zones/);
    s = ok(place(s, scope, "plot", "p1"));
    expect(place(s, scope, "plot", "p1")).toBe("A1 is already on the map.");
    s = ok(place(s, scope, "plot", "p2"));
    expect([shape(s, "plot:p1"), shape(s, "plot:p2")].map((x) => [x.x, x.y, x.w, x.h])).toEqual([[2, 2, 10, 8], [14, 2, 10, 8]]);
    expect(unplaced(s, scope)).toEqual([{ kind: "zone", id: "z1", name: "Backstage" }]);
    expect(EMPTY_PRODUCTION.maps).toBeUndefined();
  });
  it("keeps a shape on whole squares, inside the sheet, and the same plot", () => {
    expect(fit({ x: -5, y: 58.4, w: 2, h: 300 })).toEqual({ x: 0, y: 0, w: 4, h: 60 });
    expect(fit({ x: 97, y: 55, w: 10.4, h: 8 })).toEqual({ x: 90, y: 52, w: 10, h: 8 });
    let s = ok(place(base(), scope, "plot", "p1"));
    s = ok(reshape(s, scope, "plot:p1", { x: 500, y: 20.6, w: 12, h: 6 }));
    expect(shape(s, "plot:p1")).toEqual({ kind: "plot", id: "p1", x: 88, y: 21, w: 12, h: 6 });
    expect(reshape(s, scope, "plot:p2", { x: 0, y: 0, w: 5, h: 5 })).toBe("This is not on the map.");
    expect(takeOff(s, scope, "plot:p2")).toBe("This is not on the map.");
    expect(mapOf(ok(takeOff(s, scope, "plot:p1")), scope).shapes).toEqual([]);
  });
  it("registers a revision only when the map is whole, clear and changed", () => {
    let s = base();
    expect(register(s, scope, "First", act)).toMatch(/at least one plot/);
    s = ok(place(s, scope, "plot", "p1"));
    expect(register(s, scope, "First", act)).toBe("Place every plot first: A2.");
    s = ok(place(s, scope, "plot", "p2"));
    const apart = shape(s, "plot:p2");
    s = ok(reshape(s, scope, "plot:p2", { ...apart, x: 8 }));
    expect(register(s, scope, "First", act)).toBe("A1 and A2 overlap on the map.");
    s = ok(reshape(s, scope, "plot:p2", apart));
    expect(register(s, scope, " ", act)).toMatch(/Say what changed/);
    s = ok(register(s, scope, " First ", act));
    expect(mapOf(s, scope).revisions.map((r) => [r.n, r.note, r.shapes.length, r.names])).toEqual([[1, "First", 2, { "plot:p1": "A1", "plot:p2": "A2" }]]);
    expect(register(s, scope, "Again", act)).toBe("Nothing changed since revision 1.");
  });
  it("says what changed since the last revision, and leaves that revision as it was", () => {
    let s = ok(place(ok(place(base(), scope, "plot", "p1")), scope, "plot", "p2"));
    s = ok(register(s, scope, "First", act));
    s = ok(reshape(s, scope, "plot:p1", { x: 40, y: 30, w: 10, h: 8 }));
    s = ok(reshape(s, scope, "plot:p2", { ...shape(s, "plot:p2"), w: 14, y: 20 }));
    s = ok(place(s, scope, "zone", "z1"));
    s = ok(savePlot(s, { ...s.plots[1], label: "Bar" }));
    expect(changesSince(s, scope)).toEqual(["A1 moved", "A2 renamed to Bar", "Bar moved and resized", "Backstage added"]);
    s = ok(takeOff(s, scope, "zone:z1"));
    s = ok(register(s, scope, "Bar moved", act));
    const [first, second] = mapOf(s, scope).revisions;
    expect([first.shapes[0].x, first.names["plot:p2"], second.n, second.shapes[0].x, second.names["plot:p2"]]).toEqual([2, "A2", 2, 40, "Bar"]);
    expect(changesSince(s, scope)).toEqual([]);
    expect(changesSince(ok(takeOff(s, scope, "plot:p1")), scope)).toEqual(["A1 removed"]);
  });
  it("comes with a sample map that has one change waiting", () => {
    expect(mapOf(SAMPLE_PRODUCTION, scope).revisions).toHaveLength(1);
    expect(changesSince(SAMPLE_PRODUCTION, scope)).toEqual(["F2 moved"]);
    expect(unplaced(SAMPLE_PRODUCTION, scope)).toEqual([]);
  });
});

vi.mock("next/navigation", () => ({ usePathname: () => "/venue", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear(); resetProduction(); resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = () => render(<WorkspaceProvider><TopBar /><VenueScreen /></WorkspaceProvider>);
const savedMap = () => mapOf(JSON.parse(localStorage.getItem("fon-production-v1")!) as Production, scope);
const panel = () => within(screen.getByRole("region", { name: "Site map" }));
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);

it("moves and resizes a plot with the keyboard, then registers the revision", async () => {
  show();
  expect(panel().getByText(/Revision 1, registered 17 Dec by Production lead\. 1 change since\./)).toBeTruthy();
  const plot = panel().getByRole("button", { name: /^Plot F1\./ });
  fireEvent.keyDown(plot, { key: "ArrowRight" });
  fireEvent.keyDown(panel().getByRole("button", { name: /^Plot F1\./ }), { key: "ArrowDown", shiftKey: true });
  expect(savedMap().shapes.find((x) => x.id === "p1" && x.kind === "plot")).toMatchObject({ x: 5, y: 6, w: 10, h: 9 });
  expect(panel().getByRole("button", { name: "Plot F1. 10 by 9 squares, 5 across and 6 down" }).getAttribute("aria-pressed")).toBe("true");
  expect(panel().getByRole("button", { name: /^Plot M1, held by / })).toBeTruthy();
  await userEvent.click(panel().getByRole("button", { name: "Register a revision" }));
  expect([...modal().getByRole("list").children].map((li) => li.textContent)).toEqual(["F1 moved and resized", "F2 moved"]);
  fireEvent.change(modal().getByLabelText(/What changed and why/), { target: { value: "F2 moved off the fire lane." } });
  await userEvent.click(modal().getByRole("button", { name: "Register" }));
  expect(savedMap().revisions.map((r) => r.n)).toEqual([1, 2]);
  expect(panel().getByText(/^Revision 2, registered 26 Dec by Creative lead\.$/)).toBeTruthy();
});

it("shows an earlier revision as it was, without editing", async () => {
  show();
  await userEvent.selectOptions(panel().getByLabelText("Showing"), "Revision 1, 17 Dec");
  expect(panel().getByRole("group", { name: "Site map, revision 1" })).toBeTruthy();
  expect(panel().getByText("First plan from the venue walk.")).toBeTruthy();
  expect(panel().getByRole("button", { name: /^Plot F2\./ }).getAttribute("aria-label")).toMatch(/16 across and 6 down/);
  expect(panel().queryByRole("button", { name: "Register a revision" })).toBeNull();
  fireEvent.keyDown(panel().getByRole("button", { name: /^Plot F2\./ }), { key: "ArrowRight" });
  expect(savedMap().shapes.find((x) => x.id === "p2" && x.kind === "plot")!.x).toBe(16);
});

it("takes a plot off and places it again, and lets a reader only look", async () => {
  show();
  await userEvent.click(panel().getByRole("button", { name: /^Zone Backstage\./ }));
  await userEvent.click(panel().getByRole("button", { name: "Take off the map: Backstage" }));
  expect(panel().queryByRole("button", { name: /^Zone Backstage\./ })).toBeNull();
  await userEvent.selectOptions(panel().getByLabelText("Not on the map yet"), "Zone Backstage");
  await userEvent.click(panel().getByRole("button", { name: "Place" }));
  expect(savedMap().shapes.filter((x) => x.kind === "zone")).toHaveLength(3);
  expect(panel().queryByLabelText("Not on the map yet")).toBeNull();
  await userEvent.selectOptions(screen.getByRole("combobox", { name: /role/i }), "Creative");
  const still = screen.queryByRole("region", { name: "Site map" });
  if (still) expect(within(still).queryByRole("button", { name: "Register a revision" })).toBeNull();
});
