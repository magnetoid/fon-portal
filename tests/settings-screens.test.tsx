import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SettingsScreen } from "@/components/settings/settings-screen";
import { WorkspaceProvider } from "@/components/workspace";
import { resetSettings } from "@/data/settings-store";
import { getWork, resetWork } from "@/data/work-store";

let view = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useSearchParams: () => new URLSearchParams({ view }) }));

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetSettings();
});
afterEach(cleanup);
function open(name: string) {
  cleanup();
  view = name;
  render(<WorkspaceProvider><SettingsScreen /></WorkspaceProvider>);
}
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

it("keeps a permission change until it is reviewed and saved", async () => {
  open("roles");
  // Text lookups: role lookups are very slow in jsdom on a table this size.
  const cell = () => screen.getByText("Show day", { selector: ".cell b" }).closest("button")!;
  await userEvent.click(cell());
  await userEvent.selectOptions(screen.getByLabelText("Edit"), "Allow");
  await userEvent.click(screen.getByLabelText("Close"));
  expect(cell().textContent).toContain("Read, Edit");
  expect(localStorage.getItem("fon-settings-v1")).not.toContain("Show day|edit");
  await userEvent.click(screen.getByText("Review and save"));
  expect(screen.getByText("Inherit → Allow")).toBeTruthy();
  await userEvent.click(screen.getByText("Save permissions"));
  expect(localStorage.getItem("fon-settings-v1")).toContain('"company|role:creative|Show day|edit":"allow"');
  expect(screen.queryByText(/unsaved/)).toBeNull();
});

it("takes a test message from the rule to the outbox, and says why it is blocked", async () => {
  open("emails");
  await click("Edit Offer ready");
  await click("Put a test in the outbox");
  open("outbox");
  await click("Simulate due messages");
  expect(screen.getByText(/No sender address was set/)).toBeTruthy();
});

it("refuses a pasted secret", async () => {
  open("integrations");
  await click("Configure OpenAI");
  await userEvent.click(screen.getByText("More, for a developer"));
  await userEvent.type(screen.getByLabelText("Where the secret is kept"), "sk-proj-abc123");
  await click("Save configuration");
  expect(screen.getByRole("alert").textContent).toMatch(/Never paste the secret/);
  expect(localStorage.getItem("fon-settings-v1")).not.toContain("sk-proj");
});

it("gives a visitor an answer only after release", async () => {
  open("knowledge");
  await userEvent.type(screen.getByLabelText("Question"), "Is there a step-free entrance?");
  await click("Look up");
  expect(screen.getByText(/No released fact/)).toBeTruthy();
  await click("Release Step-free entrance");
  await click("Look up");
  expect(screen.getByText(/not confirmed yet/)).toBeTruthy();
});

it("adds a user, and names the missing field first", async () => {
  open("users");
  await click("Add user");
  await click("Save user");
  expect(screen.getByRole("alert").textContent).toBe("Enter a name.");
  await userEvent.type(screen.getByLabelText("Name"), "Sam Sample");
  await click("Save user");
  expect(within(screen.getByRole("list")).getByText("Sam Sample")).toBeTruthy();
});

it("offers to hand over the open work of somebody who is switched off", async () => {
  resetWork();
  open("users");
  const mine = () => getWork().filter((i) => i.ownerId === "commercial-lead" && i.status !== "done");
  expect(mine().length).toBeGreaterThan(1);
  await click("Manage Commercial lead");
  await userEvent.click(screen.getByLabelText("Active")); await click("Save user");
  const form = within(await screen.findByRole("dialog", { name: /Open work of Commercial lead/ }));
  await userEvent.selectOptions(form.getByLabelText("Give everything to"), "Creative lead");
  await userEvent.selectOptions(form.getByLabelText("New owner of Request commercial terms"), "No owner, so the team can take it");
  await click("Hand over");
  expect(mine()).toEqual([]);
  expect(getWork().find((i) => i.title === "Request commercial terms")!.ownerId).toBeNull();
  expect(getWork().find((i) => i.title === "Record the go / no-go decision")!.ownerId).toBe("creative-lead");
  resetWork();
});
