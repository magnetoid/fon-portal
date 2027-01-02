import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CompanyHome } from "@/components/company-home";
import { SideMenu } from "@/components/side-menu";
import { StaffOnly } from "@/components/staff-only";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";

const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));

beforeEach(() => {
  push.mockClear();
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  render(<WorkspaceProvider><SideMenu /><TopBar /><StaffOnly><CompanyHome /></StaffOnly></WorkspaceProvider>);
});
afterEach(cleanup);

it("marks Company Home as the current page", () => {
  const menu = screen.getByRole("navigation", { name: "Main" });
  expect(within(menu).getByRole("link", { name: "Company Home" }).getAttribute("aria-current")).toBe("page");
});

it("shows the picked episode on the dashboard", async () => {
  await userEvent.selectOptions(screen.getByLabelText("Episode"), "Club Takeover");
  expect(screen.getByRole("link", { name: /Last episode Club Takeover/ })).toBeTruthy();
});

it("comes back to the last episode after All operations", async () => {
  await userEvent.selectOptions(screen.getByLabelText("Episode"), "Club Takeover");
  await userEvent.selectOptions(screen.getByLabelText("Episode"), "All operations");
  await userEvent.click(screen.getByRole("link", { name: /Last episode Club Takeover/ }));
  expect((screen.getByLabelText("Episode") as HTMLSelectElement).selectedOptions[0].textContent).toBe("Club Takeover");
});

it("keeps people outside away from staff pages, and has a way back", async () => {
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "Vendor");
  expect(push).toHaveBeenCalledWith("/portal");
  expect(screen.getByRole("heading", { name: "Vendor view" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Go to the portal" }).getAttribute("href")).toBe("/portal");
  expect(screen.queryByRole("link", { name: "Company Home" })).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Back to full access" }));
  expect(screen.getByRole("heading", { name: "Company Home" })).toBeTruthy();
});

it("opens search from the keyboard and goes to the chosen result", async () => {
  await userEvent.keyboard("{Control>}k{/Control}");
  await userEvent.type(screen.getByRole("combobox", { name: "Search workspace" }), "library{ArrowDown}{Enter}");
  expect(push).toHaveBeenCalledExactlyOnceWith("/media-library");
});

it("says when nothing matches and Enter does nothing", async () => {
  await userEvent.click(screen.getByRole("button", { name: /Search workspace/ }));
  await userEvent.type(screen.getByRole("combobox", { name: "Search workspace" }), "zebra{Enter}");
  expect(screen.getByRole("status").textContent).toContain("zebra");
  expect(push).not.toHaveBeenCalled();
});
