import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccreditationScreen } from "@/components/production/accreditation";
import { ProductionOverview } from "@/components/production/overview";
import { ReadinessScreen } from "@/components/production/readiness";
import { ScheduleScreen } from "@/components/production/schedule";
import { ShowDayScreen } from "@/components/production/show-day";
import { VenueScreen } from "@/components/production/venue";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import type { Production } from "@/data/production";
import { resetProduction } from "@/data/production-store";
import { FUNCTIONS, grantKey } from "@/data/settings";
import { resetSettings, updateSettings } from "@/data/settings-store";

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/schedule", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T12:00:00Z") });
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetProduction();
  resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode) => render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>);
const saved = () => JSON.parse(localStorage.getItem("fon-production-v1")!) as Production;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);
const region = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(modal().getByLabelText(label), { target: { value } });
const role = (name: string) => userEvent.selectOptions(screen.getByRole("combobox", { name: /role/i }), name);

it("shows the show day by stage, and releases what changed", async () => {
  show(<ScheduleScreen />);
  const main = within(region("Timetable").getByRole("region", { name: "Main stage" }));
  expect(main.getAllByRole("button").map((b) => b.querySelector("b")!.textContent)).toEqual(["Soundcheck, Nova Prado", "Kilo Waves", "Changeover for Nova Prado", "Nova Prado", "Main stage load-out"]);
  expect(region("Not released yet").getByText("Time: 13 Mar, 17:30 to 13 Mar, 18:00")).toBeTruthy();
  await click("Release version 2");
  await userEvent.click(modal().getByRole("button", { name: "Release" }));
  expect(saved().releases[1]).toMatchObject({ n: 2, by: "creative-lead" });
  expect(screen.getByText("The released timetable is up to date.")).toBeTruthy();
});

it("does not release an overlap on a stage", async () => {
  show(<ScheduleScreen />);
  await click("Add to the timetable");
  type("Name", "Line check");
  type(/^Stage/, "Main stage");
  type("Start", "2027-03-13T23:45");
  type("End", "2027-03-14T00:15");
  await userEvent.click(modal().getByText("Save"));
  expect(region("Overlaps").getByText("Nova Prado and Line check overlap on Main stage")).toBeTruthy();
  expect((screen.getByRole("button", { name: "Release version 2" }) as HTMLButtonElement).disabled).toBe(true);
});

it("shows readers only the released timetable, without holds", async () => {
  show(<ScheduleScreen />);
  await role("Local Hero");
  expect(screen.queryByText("Working timetable")).toBeNull();
  expect(screen.queryByText("Dasha Lune")).toBeNull();
  expect(region("Timetable").getByText("Nova Prado")).toBeTruthy();
  expect(region("Timetable").queryByRole("button")).toBeNull();
});

it("takes control, and closes an incident with a reason", async () => {
  show(<ShowDayScreen />);
  expect(screen.getByText("Production lead has control")).toBeTruthy();
  await click("Take control");
  expect(screen.getByText("Creative lead has control")).toBeTruthy();
  await click("Close I-001");
  await userEvent.click(modal().getByText("Close incident"));
  expect(modal().getByRole("alert").textContent).toBe("Say how it was solved.");
  type("How it was solved", "The venue gave us bay 2.");
  await userEvent.click(modal().getByText("Close incident"));
  expect(region("Open incidents").getByText("Nothing is open.")).toBeTruthy();
});

it("shows what runs at another time, also after midnight", () => {
  show(<ShowDayScreen />);
  fireEvent.change(screen.getByLabelText("Look at another time"), { target: { value: "2027-03-14T00:30" } });
  const now = region("Now and next").getAllByRole("listitem").map((x) => x.querySelector("b")!.textContent);
  expect(now.slice(0, 2)).toEqual(["Nova Prado", "Curfew"]);
});

it("accepts a document and keeps the opening closed while others are missing", async () => {
  search = "requirement=q8";
  const { unmount } = show(<ReadinessScreen />);
  await click("Accept version 1");
  expect(screen.getByText("Reviewed", { selector: ".badge" })).toBeTruthy();
  unmount();
  search = "gate=doors";
  show(<ReadinessScreen />);
  expect(region("Doors may open").getByText(/4 of 5 still open/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Decide yes" }) as HTMLButtonElement).disabled).toBe(true);
});

it("names the trader who already has the plot", async () => {
  show(<VenueScreen />);
  await click("Add a trader");
  const trader = modal().getByLabelText("Trader") as HTMLSelectElement;
  await userEvent.selectOptions(trader, trader.options[1].value);
  type("Rent", "300");
  await userEvent.click(modal().getByLabelText(/Both sides agreed/));
  await userEvent.click(modal().getByText("Save"));
  await click("Hold a plot");
  await userEvent.selectOptions(modal().getByLabelText("Plot"), "p3");
  type(/First day/, "2027-03-13");
  type(/Last day/, "2027-03-13");
  await userEvent.click(modal().getByText("Hold"));
  expect(modal().getByRole("alert").textContent).toMatch(/has this plot from 12 Mar to 14 Mar/);
});

it("hides prices of traders without the financial right", async () => {
  const fn = FUNCTIONS.find((f) => f.name === "Vendors & venue")!;
  updateSettings({ grants: { [grantKey("s2-e03", "role:creative", fn, "edit")]: "allow" } });
  show(<VenueScreen />);
  await role("Creative");
  expect(document.body.textContent).not.toMatch(/€|10%/);
});

it("corrects one rejected row and sends only that one", async () => {
  show(<AccreditationScreen />);
  await click("Correct Ana Vale");
  type("Full name", "Ana Vale Costa");
  await userEvent.click(modal().getByText("Send for review"));
  await click("Approve Ana Vale Costa");
  await click("Provider");
  // The name is on the accepted backstage pass too, so both rows change.
  await click("Make a file with 2 rows");
  await click("The provider accepted all");
  expect(saved().batches[1].rows.map((r) => [r.key, r.answer])).toEqual([["n1-z1", "accepted"], ["n1-z2", "accepted"]]);
  expect(screen.getByText("The provider already has everything that is approved.")).toBeTruthy();
});

it("stops at the quota", async () => {
  show(<AccreditationScreen />);
  await click("Approve Sam Reyes");
  expect(screen.getByRole("alert").textContent).toBe("Northline Agency already uses every pass it has (1).");
});

it("sums up the openings, and puts production steps into My Work", async () => {
  const { unmount } = show(<ProductionOverview />);
  const row = region("Open requirements by place").getAllByRole("row")[2];
  expect(row.textContent).toBe("Venue2 of 3 open5 of 5 open1 of 1 open–");
  unmount();
  show(<MyWork />);
  expect(region("From production").getByText("Take control of the show day")).toBeTruthy();
});

it("shows a finer scale, and what a changed time still has to reach", async () => {
  show(<ScheduleScreen />);
  expect(region("Timetable").queryByText("22:15")).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Scale"), "15");
  expect(region("Timetable").getAllByText("22:15").length).toBeGreaterThan(0);
  expect(region("What a change still has to reach").getByText(/not released/)).toBeTruthy();
});

it("writes down what the visual cues did", async () => {
  show(<ShowDayScreen />);
  await click("Release: Opening loop");
  await click("Fallback: Opening loop");
  await userEvent.click(modal().getByText("Write it down"));
  expect(modal().getByRole("alert")).toBeTruthy();
  type("What went wrong with the file", "The player stopped");
  await userEvent.click(modal().getByText("Write it down"));
  expect(region("Visual cues").getByText(/The player stopped/)).toBeTruthy();
});

it("sets the day of a decision, and shows it in the overview", async () => {
  const { unmount } = show(<ReadinessScreen />);
  await click(/^Decision day: .*oors/);
  fireEvent.change(modal().getByLabelText("Decide by"), { target: { value: "2026-12-30" } });
  fireEvent.blur(modal().getByLabelText("Decide by"));
  await userEvent.click(modal().getByText("Save"));
  expect(saved().deadlines).toMatchObject([{ gate: "doors", by: "2026-12-30" }]);
  unmount();
  show(<ProductionOverview />);
  expect(screen.getByRole("rowheader", { name: "Decide by" })).toBeTruthy();
});

it("replaces a pass, and the gate list says no to the old one", async () => {
  show(<AccreditationScreen />);
  await click("Replace Ana Vale");
  type("Full name", "Rui Costa");
  type("Why somebody else comes", "Ill");
  await userEvent.click(modal().getByText("Replace"));
  await click("Gate list");
  expect(within(region("Names at this gate").getByText("Ana Vale").closest("tr")!).getByText("Do not let in")).toBeTruthy();
  expect(region("Names at this gate").queryByText("Rui Costa")).toBeNull();
});

it("signs a trader off when nothing is missing", async () => {
  show(<VenueScreen />);
  expect(screen.getByText(/nobody answers on the site/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Sign off/ })).toBeNull();
  await userEvent.click(within(screen.getByText("T-shirts and posters").closest("tr")!).getByText("Edit"));
  type("Contact on the site", "Rui");
  await userEvent.selectOptions(modal().getByLabelText("Passes"), "o1");
  await userEvent.click(modal().getByText("Save"));
  await click(/^Sign off/);
  await userEvent.click(modal().getByText("Sign off"));
  expect(screen.getByText("Signed off")).toBeTruthy();
});
