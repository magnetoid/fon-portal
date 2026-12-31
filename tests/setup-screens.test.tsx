import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SetupScreen } from "@/components/setup/setup-screen";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import { resetSettings } from "@/data/settings-store";
import { resetSetup } from "@/data/setup-store";
import { resetWork } from "@/data/work-store";

let view = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/setup", useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams({ view }) }));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  vi.stubGlobal("confirm", () => true);
  resetSetup();
  resetWork();
  resetSettings();
});
afterEach(cleanup);
function open(name: string) {
  cleanup();
  view = name;
  render(<WorkspaceProvider><TopBar /><SetupScreen /></WorkspaceProvider>);
}
const press = (text: string) => userEvent.click(screen.getByText(text, { selector: "button" }));

it("creates an episode that the top bar and the other screens then offer", async () => {
  open("new");
  await userEvent.click(screen.getByLabelText("Venue runs production and entry"));
  await userEvent.type(screen.getByLabelText("Working name"), "Second Freak");
  await userEvent.type(screen.getByLabelText("Permanent ID"), "s2/e03");
  await userEvent.click(screen.getByText("Review and create"));
  await press("Create episode");
  expect(screen.getByRole("alert").textContent).toMatch(/already belongs/);
  await userEvent.click(screen.getByText("Deal and details", { selector: "button" }));
  await userEvent.clear(screen.getByLabelText("Permanent ID"));
  await userEvent.type(screen.getByLabelText("Permanent ID"), "S2/E04");
  await userEvent.click(screen.getByText("Review and create"));
  expect(screen.getByText("Date", { selector: "li" })).toBeTruthy();
  await press("Create episode");
  expect(within(screen.getAllByLabelText("Episode")[0]).getByText("Second Freak")).toBeTruthy();
  open("responsibilities");
  expect(screen.getByText("Second Freak", { selector: "option", ignore: ".episode-picker option" })).toBeTruthy();
});

it("generates a chosen task once and puts it in My Work", async () => {
  open("tasks");
  await userEvent.selectOptions(screen.getByLabelText("Show"), "Everything");
  await userEvent.type(screen.getByLabelText("Search"), "permits");
  await userEvent.click(screen.getByLabelText(/^Include Permits/));
  await userEvent.selectOptions(screen.getByLabelText(/^Person for Permits/), "Creative lead");
  await press("Preview 1 task");
  await press("Create task");
  expect(screen.getByText("Created")).toBeTruthy();
  expect((screen.getByLabelText(/^Include Permits/) as HTMLInputElement).disabled).toBe(true);
  cleanup();
  render(<WorkspaceProvider><MyWork /></WorkspaceProvider>);
  expect(screen.getByText("Permits, licences and insurance schedule")).toBeTruthy();
});

it("splits payment terms and keeps the parts equal to the price", async () => {
  open("idea");
  const cost = screen.getByText("Venue", { selector: "legend" }).closest("fieldset")!;
  const inCost = within(cost);
  await userEvent.type(inCost.getByLabelText("Payment terms"), "50% now, 50% after the event");
  await userEvent.click(inCost.getByText("Split"));
  const amounts = () => inCost.getAllByLabelText("Amount").map((i) => (i as HTMLInputElement).value);
  expect(amounts()).toEqual(["9000", "4500", "4500"]);
  await userEvent.type(inCost.getAllByLabelText("Amount")[0], "1");
  expect(amounts()).toEqual(["90001", "45000.5", "45000.5"]);
  expect(screen.getByText(/2 payments have no day yet/)).toBeTruthy();
});

it("keeps a draft's wording when its template changes", async () => {
  open("documents");
  await userEvent.click(screen.getByLabelText("Use NDA outline"));
  await press("Save draft");
  await userEvent.click(screen.getByLabelText("Edit NDA outline"));
  await userEvent.clear(screen.getByLabelText("Text"));
  await userEvent.type(screen.getByLabelText("Text"), "New wording");
  await press("Save template");
  await userEvent.click(screen.getByLabelText("Edit NDA: Lis Be Freaks"));
  expect(within(screen.getByRole("dialog", { name: "NDA: Lis Be Freaks" })).getByLabelText("Preview").textContent).toContain("Agreement between Freaks of Nature");
});

it("does not call an AI employee ready while anything is missing", async () => {
  open("ai");
  await userEvent.click(screen.getByText("Review and release", { selector: "button" }));
  expect((screen.getByText("Release in preview") as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("Name the person responsible")).toBeTruthy();
});

it("asks why an event moves, and keeps the reason", async () => {
  open("scope");
  const pick = (value: string) => { fireEvent.change(screen.getByLabelText(/^Event date/), { target: { value } }); fireEvent.blur(screen.getByLabelText(/^Event date/)); };
  pick("2027-03-13");
  expect(screen.queryByLabelText(/^Why the event leaves/)).toBeNull();
  await press("Save details");
  pick("2027-05-22");
  await press("Save details");
  expect(screen.getByRole("alert").textContent).toBe("Say why the event moves.");
  await userEvent.type(screen.getByLabelText(/^Why the event leaves/), "The venue is closed");
  await press("Save details");
  expect(screen.getByText("The date moved once")).toBeTruthy();
  expect(screen.getByText(/The venue is closed/)).toBeTruthy();
});
