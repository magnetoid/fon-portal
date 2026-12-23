import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CasesScreen } from "@/components/cases/cases-screen";
import { MyWork } from "@/components/work/my-work";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { itemState, PARTY, submit, type Case } from "@/data/cases";
import { changeCase, resetCases } from "@/data/cases-store";

let search = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(search),
}));
beforeEach(() => {
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetCases();
});
afterEach(cleanup);
const show = (element: React.ReactNode) => render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>);
const saved = (id: string) => (JSON.parse(localStorage.getItem("fon-cases-v1")!) as Case[]).find((c) => c.id === id)!;
const item = (title: string) => within(screen.getByText(title, { selector: "summary b" }).closest("details")!);

it("accepts a sent item and moves its state", async () => {
  search = "case=c2";
  show(<CasesScreen />);
  await userEvent.click(item("Quote").getByText("Accept version 1"));
  expect(item("Quote").getByText("Accepted")).toBeTruthy();
  expect(screen.getByText("Move to Order").closest("button")!.disabled).toBe(false);
});

it("asks for a reason before returning an item", async () => {
  search = "case=c2";
  show(<CasesScreen />);
  await userEvent.click(item("Quote").getByText("Ask for changes"));
  const dialog = within(document.querySelector<HTMLElement>("dialog.modal")!);
  await userEvent.click(dialog.getByText("Save"));
  expect(dialog.getByRole("alert").textContent).toBe("Say what needs to change.");
  await userEvent.type(dialog.getByLabelText(/What needs to change/), "Separate the freight");
  await userEvent.click(dialog.getByText("Save"));
  expect(itemState(saved("c2").items[1])).toBe("returned");
});

it("makes one version when the same form is sent from two tabs", async () => {
  search = "case=c1&tab=outside";
  show(<CasesScreen />);
  await userEvent.type(screen.getByLabelText("Send the corrected version"), "New text");
  // The other tab sends first.
  act(() => { changeCase("c1", (c, a) => submit(c, c.items[3].id, 1, { text: "New text", link: "" }, a), PARTY); });
  expect(saved("c1").items[3].revisions).toHaveLength(2);
  expect(screen.queryByLabelText("Send the corrected version")).toBeNull();
});

it("refuses a form that was begun before a newer version arrived", async () => {
  search = "case=c1&tab=items";
  show(<CasesScreen />);
  const scope = item("Agreed scope and exclusions");
  await userEvent.type(scope.getByLabelText("Send a new version"), "Mine");
  act(() => { changeCase("c1", (c, a) => submit(c, c.items[0].id, 1, { text: "Theirs", link: "" }, a)); });
  await userEvent.click(scope.getByText("Send"));
  expect(scope.getByRole("alert").textContent).toMatch(/Nothing was sent twice/);
  expect(saved("c1").items[0].revisions).toHaveLength(2);
});

it("keeps staff notes out of the other side's view", () => {
  search = "case=c1&tab=outside";
  show(<CasesScreen />);
  expect(screen.getByText("We will send the new text before the weekend.")).toBeTruthy();
  expect(screen.queryByText(/They are slow with text/)).toBeNull();
});

it("lets Creative read a vendor case but not change it, and hides sponsor cases", async () => {
  search = "case=c2";
  const view = show(<CasesScreen />);
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "Creative");
  expect(screen.getByText(/can read this case, but not change it/)).toBeTruthy();
  expect(screen.queryByText("Stop case")).toBeNull();
  expect(document.querySelector<HTMLFieldSetElement>("fieldset.plain")!.disabled).toBe(true);
  view.unmount();
  search = "case=c4";
  show(<CasesScreen />);
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "Creative");
  expect(screen.getByText("Case not available")).toBeTruthy();
  expect(screen.queryByText("Sunny Drinks")).toBeNull();
});

it("shows a review in the reviewer's My Work until it is decided", async () => {
  show(<MyWork />);
  expect(screen.getByText("Review: Logo and brand rules")).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText("Episode"), "Club Takeover");
  expect(screen.queryByText("Review: Logo and brand rules")).toBeNull();
});
