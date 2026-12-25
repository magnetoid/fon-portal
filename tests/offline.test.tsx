import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShowDayScreen } from "@/components/production/show-day";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import type { Act } from "@/data/cases";
import { logOffline, mayLog, notesOf, settle, unsettled } from "@/data/offline";
import { pendingHandover, takeOver, type Production } from "@/data/production";
import { SAMPLE_PRODUCTION as S } from "@/data/production-sample";
import { resetProduction } from "@/data/production-store";
import { resetSettings } from "@/data/settings-store";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const E = "s2-e03";
const at = (hour: number, by = "production-lead"): Act => ({ by, at: `2026-12-23T${String(hour).padStart(2, "0")}:00:00.000Z` });
const released = (s: Production, hour: number): Production => ({ ...s, releases: [...s.releases, { ...s.releases.at(-1)!, id: "later", n: 2, at: at(hour).at }] });

describe("changes without a network", () => {
  const logged = ok(logOffline(S, E, " Main stage starts 20 minutes late ", at(12)));
  it("lets only the person in control write them down", () => {
    expect(mayLog(S, E, "creative-lead")).toMatch(/That is Production lead/);
    expect(logOffline(S, E, "x", at(12, "creative-lead"))).toMatch(/Only the person in control/);
    expect(logOffline({ ...S, handovers: [] }, E, "x", at(12))).toMatch(/Choose who has control first/);
    expect(logOffline(S, E, " ", at(12))).toBe("Write what changed.");
    expect(unsettled(logged, E)[0]).toMatchObject({ text: "Main stage starts 20 minutes late", n: 1, by: "production-lead" });
    expect(notesOf(logged, "s2-demo")).toHaveLength(0);
  });
  it("counts a change as passed on only after a newer release", () => {
    const id = unsettled(logged, E)[0].id;
    expect(settle(logged, id, "timetable", "", at(13))).toMatch(/Release the changed timetable first/);
    expect(settle(released(logged, 11), id, "timetable", "", at(13))).toMatch(/Release the changed timetable first/);
    const done = ok(settle(released(logged, 13), id, "timetable", "", at(14)));
    expect(notesOf(done, E)[0].settled).toMatchObject({ how: "timetable", n: 2 });
    expect(unsettled(done, E)).toHaveLength(0);
  });
  it("settles each change once, and wants a reason to drop it", () => {
    const id = unsettled(logged, E)[0].id;
    expect(settle(logged, id, "dropped", "", at(13))).toBe("Write why it is not needed.");
    const done = ok(settle(logged, id, "dropped", "The delay was made up.", at(13)));
    expect(settle(done, id, "dropped", "again", at(14))).toBe("This change is already settled.");
    expect(settle(released(done, 15), id, "timetable", "", at(16))).toBe("This change is already settled.");
    expect(settle(logged, "none", "dropped", "x", at(13))).toMatch(/not here any more/);
  });
  it("loads a save from before this existed", () => {
    expect([notesOf(S, E), unsettled(S, E)]).toEqual([[], []]);
  });
});

describe("the worker", () => {
  const code = readFileSync("public/sw.js", "utf8");
  it("serves a kept page only for Show day, and leaves the public website alone", () => {
    expect(code).toContain('const PAGE = "/show-day"');
    expect(code).toContain('!url.pathname.startsWith("/website")');
    expect(code).toContain('request.method !== "GET"');
  });
});

vi.mock("next/navigation", () => ({ usePathname: () => "/show-day", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const network = (on: boolean) => act(() => { Object.defineProperty(navigator, "onLine", { value: on, configurable: true }); window.dispatchEvent(new Event(on ? "online" : "offline")); });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear(); resetProduction(); resetSettings();
});
afterEach(() => { network(true); cleanup(); vi.useRealTimers(); });
const show = () => render(<WorkspaceProvider><TopBar /><ShowDayScreen /></WorkspaceProvider>);
const region = (name: string) => within(screen.getByRole("region", { name }));
const modal = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const saved = () => JSON.parse(localStorage.getItem("fon-production-v1")!) as Production;

it("says what the device can keep, and hides the log while nothing is written", async () => {
  show();
  expect((await region("Without a network").findByText(/cannot keep this screen/))).toBeTruthy();
  expect(region("Without a network").getByRole("button", { name: /Save version 1 for use without a network/ })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Changes without a network" })).toBeNull();
});

it("shows how old the timetable is when the network goes", () => {
  show();
  network(false);
  const box = screen.getByRole("alert", { name: "No network" });
  expect(box.textContent).toMatch(/The timetable is version 1, released/);
  expect(box.textContent).toMatch(/Anything others changed since then is not here/);
  expect(screen.queryByRole("region", { name: "Without a network" })).toBeNull();
  // Somebody else has control, so this person cannot log.
  expect(region("Changes without a network").getByText(/That is Production lead/)).toBeTruthy();
  expect(region("Changes without a network").queryByRole("button", { name: "Log a change" })).toBeNull();
});

it("logs a change without a network and settles it once the network is back", async () => {
  show();
  await userEvent.click(screen.getByRole("button", { name: "Take control" }));
  network(false);
  await userEvent.click(region("Changes without a network").getByRole("button", { name: "Log a change" }));
  await userEvent.click(modal().getByRole("button", { name: "Log" }));
  expect(modal().getByRole("alert").textContent).toBe("Write what changed.");
  fireEvent.change(modal().getByLabelText("What changed, and from when"), { target: { value: "Garden stage closes at 22:00" } });
  await userEvent.click(modal().getByRole("button", { name: "Log" }));
  const log = () => region("Changes without a network");
  expect(log().getByText("Garden stage closes at 22:00")).toBeTruthy();
  expect(log().queryByRole("button", { name: /^Not needed/ })).toBeNull();
  network(true);
  await userEvent.click(log().getByRole("button", { name: "In the timetable: Garden stage closes at 22:00" }));
  expect(log().getByRole("alert").textContent).toMatch(/Release the changed timetable first/);
  await userEvent.click(log().getByRole("button", { name: "Not needed: Garden stage closes at 22:00" }));
  fireEvent.change(modal().getByLabelText("Why it does not go into the timetable"), { target: { value: "The venue changed its mind." } });
  await userEvent.click(modal().getByRole("button", { name: "Settle" }));
  expect(log().getByText("Every change is settled.")).toBeTruthy();
  expect(saved().offline![0].settled).toMatchObject({ how: "dropped", text: "The venue changed its mind.", by: "creative-lead" });
  expect(takeOver(S, pendingHandover(S, E)!.id, at(12, "creative-lead"))).not.toBeTypeOf("string");
});
