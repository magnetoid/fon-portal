import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PurchasesScreen } from "@/components/purchases/purchases";
import { SuppliersScreen } from "@/components/purchases/suppliers";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import type { Purchasing } from "@/data/purchases";
import { itemNamed, submit } from "@/data/cases";
import { changeCase, getCases, resetCases } from "@/data/cases-store";
import { resetPurchasing } from "@/data/purchases-store";
import { FUNCTIONS, grantKey } from "@/data/settings";
import { resetSettings, updateSettings } from "@/data/settings-store";

let search = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/purchases", useRouter: () => ({ push, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  // The sample quotes have fixed dates.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T12:00:00Z") });
  search = "";
  push.mockClear();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetPurchasing();
  resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode) => render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>);
const saved = () => JSON.parse(localStorage.getItem("fon-purchases-v1")!) as Purchasing;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);
const region = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(modal().getByLabelText(label), { target: { value } });

it("opens a request from the list", async () => {
  show(<PurchasesScreen />);
  expect(region("Purchases").getAllByRole("link").map((l) => l.textContent)).toEqual(["Crew T-shirts", "Wedge monitors and mixer", "Entrance and direction signs"]);
  await click("New purchase request");
  await userEvent.click(modal().getByText("Open request"));
  expect(modal().getByRole("alert").textContent).toMatch(/what this purchase is for/);
  type("What is it for", "Water for the crew");
  type("Item or service", "Water, 0.5 l");
  type("Quantity", "200");
  await userEvent.click(modal().getByText("Open request"));
  expect(push).toHaveBeenCalledWith("/purchases?purchase=r4");
  expect(saved().purchases[3]).toMatchObject({ code: "R-004", state: "draft" });
});

it("approves the budget that is on the screen", async () => {
  search = "purchase=r3";
  show(<PurchasesScreen />);
  await click("Approve up to €1,400");
  expect(screen.getByText("Approved", { selector: ".badge" })).toBeTruthy();
});

it("orders a quote that is not the lowest, with a reason", async () => {
  search = "purchase=r1&tab=quotes";
  show(<PurchasesScreen />);
  const row = region("Quotes side by side").getAllByRole("row")[1];
  expect(row.textContent).toMatch(/Riverside Sound Hire.*€2,180.*Included.*Lowest full quote/);
  await click("Choose Bright Rig");
  expect(modal().getByText(/not the lowest full quote/)).toBeTruthy();
  await userEvent.click(modal().getByText("Place the order"));
  expect(modal().getByRole("alert").textContent).toMatch(/why this quote/);
  type("Why this quote", "It arrives with a technician.");
  await userEvent.click(modal().getByText("Place the order"));
  expect(saved().orders[1]).toMatchObject({ code: "PO-002", vendorId: "v2", quoteN: 2 });
  expect(region("Quotes side by side").getByText("Ordered")).toBeTruthy();
});

it("records the replacement and releases the held money", async () => {
  search = "purchase=r2&tab=orders";
  show(<PurchasesScreen />);
  const order = () => region("Order PO-001");
  expect(order().getByText("Partly held")).toBeTruthy();
  await click("Solve");
  await userEvent.click(modal().getByText("Agree"));
  await click("Record a delivery");
  type("Number of the delivery note", "DN-118");
  type("Accepted", "2");
  await userEvent.click(modal().getByText("Record"));
  expect(modal().getByRole("alert").textContent).toMatch(/already recorded/);
  type("Number of the delivery note", "DN-130");
  await userEvent.click(modal().getByText("Record"));
  expect(order().getByText("Matched")).toBeTruthy();
  expect(order().getByText("Complete")).toBeTruthy();
});

it("lets one supplier correct a quote without showing the others", async () => {
  search = "purchase=r1&tab=supplier";
  show(<PurchasesScreen />);
  const seen = () => screen.getByRole("region", { name: "What they see" });
  expect(seen().textContent).not.toMatch(/€145|€2,260|€5,000/);
  await click("Send a corrected quote");
  fireEvent.change(modal().getAllByLabelText("Price for one")[0], { target: { value: "140" } });
  await userEvent.click(modal().getByText("Send version 2"));
  expect(saved().purchases[0].invites[0].quotes.map((q) => q.by)).toEqual(["party", "party"]);
  expect(seen().textContent).toMatch(/Version 2/);
});

it("hides prices without the financial right, and everything without Read", async () => {
  const fn = FUNCTIONS.find((f) => f.name === "Purchases")!;
  search = "purchase=r2&tab=orders";
  show(<PurchasesScreen />);
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "creative");
  expect(screen.getByText("Your role cannot open this here.")).toBeTruthy();
  cleanup();
  updateSettings({ grants: { [grantKey("s2-e03", "role:creative", fn, "read")]: "allow" } });
  for (const tab of ["request", "quotes", "orders", "history", "supplier"]) {
    search = `purchase=r2&tab=${tab}`;
    show(<PurchasesScreen />);
    await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "creative");
    expect(document.body.textContent).toMatch(/Entrance and direction signs/);
    expect(document.body.textContent).not.toContain("€");
    cleanup();
  }
});

it("keeps one record per supplier and renews its documents", async () => {
  search = "supplier=v3";
  show(<SuppliersScreen />);
  expect(screen.getByText("A document ends soon")).toBeTruthy();
  await click("Add a document");
  type("Name", "Liability insurance");
  type("Link", "https://example.com/new");
  type("Valid until", "2028-01-10");
  await userEvent.click(modal().getByText("Save"));
  expect(screen.getByText("Documents valid")).toBeTruthy();
  expect(screen.getByText("Replaced")).toBeTruthy();
});

it("puts waiting purchases in My Work", async () => {
  show(<MyWork />);
  await userEvent.selectOptions(screen.getByLabelText(/^Owner|^Person|^Whose/), "creative-lead");
  expect(region("From purchases").getAllByRole("link").map((l) => l.textContent)).toContain("Approve the purchase");
});

it("asks to check a purchase again when the artist sends a new rider", async () => {
  resetCases();
  const { unmount } = show(<PurchasesScreen />);
  await click("New purchase request");
  type("What is it for", "Keyboard");
  type("Item or service", "Keyboard");
  await userEvent.selectOptions(modal().getByLabelText("For an artist"), "b1");
  await userEvent.click(modal().getByText("Open request"));
  unmount();
  const n = saved().purchases[3].rider!;
  expect(saved().purchases[3].forBooking).toBe("b1");
  search = "purchase=r4";
  const second = show(<PurchasesScreen />);
  expect(screen.queryByText(/The rider of Nova Prado changed/)).toBeNull();
  second.unmount();
  const rider = () => itemNamed(getCases().find((c) => c.id === "c3")!, "Technical rider and stage plot")!;
  while (rider().revisions.length < Math.max(n + 1, 2)) expect(changeCase("c3", (c, act) => submit(c, rider().id, rider().revisions.length, { text: "Two keyboards", link: "" }, act))).toBe("");
  show(<PurchasesScreen />);
  expect(screen.getByText(/The rider of Nova Prado changed/)).toBeTruthy();
  await click(/^I checked version/);
  expect(screen.queryByText(/The rider of Nova Prado changed/)).toBeNull();
  expect(saved().purchases[3].rider).toBe(rider().revisions.length);
  resetCases();
});

it("finds purchases by words, status and supplier", async () => {
  show(<PurchasesScreen />);
  const names = () => region("Purchases").queryAllByRole("link").map((l) => l.textContent);
  fireEvent.change(screen.getByLabelText("Search"), { target: { value: "riverside" } });
  expect(names()).toEqual(["Wedge monitors and mixer"]);
  fireEvent.change(screen.getByLabelText("Search"), { target: { value: "nothing like this" } });
  expect(screen.getByText("Nothing matches these filters.")).toBeTruthy();
});

it("asks a supplier for a changed quote", async () => {
  search = "purchase=r1&tab=quotes";
  show(<PurchasesScreen />);
  await userEvent.click(screen.getAllByRole("button", { name: "Ask for a changed quote" })[0]);
  type(/What should change/, "Add the cables"); type("New quote until", "2026-12-30");
  await userEvent.click(modal().getByRole("button", { name: "Ask" }));
  expect(saved().purchases[0].invites[0].requests).toMatchObject([{ n: 1, text: "Add the cables", until: "2026-12-30" }]);
  expect(screen.getByText("Changed quote asked for")).toBeTruthy();
});

it("cancels a wrong invoice and keeps it in the list", async () => {
  search = "purchase=r2&tab=orders";
  show(<PurchasesScreen />);
  await click("Cancel invoice");
  type("What was wrong", "Other order");
  await userEvent.click(modal().getByRole("button", { name: "Cancel the invoice" }));
  expect(saved().orders[0].invoices[0].cancelled).toMatchObject({ reason: "Other order" });
  expect(screen.getByText("Cancelled", { selector: ".badge" })).toBeTruthy();
});

it("returns a document and refuses a supplier", async () => {
  search = "supplier=v3";
  show(<SuppliersScreen />);
  await userEvent.click(screen.getAllByRole("button", { name: /^Return / })[0]);
  type(/What is wrong/, "Page two is missing");
  await userEvent.click(modal().getByRole("button", { name: "Return" }));
  expect(saved().vendors.find((v) => v.id === "v3")!.documents[0].review).toMatchObject({ ok: false, note: "Page two is missing" });
  await click("Approve supplier");
  expect(screen.getByRole("alert").textContent).toMatch(/was returned/);
  await click("Do not approve");
  type("Why", "No insurance");
  await userEvent.click(modal().getByRole("button", { name: "Do not approve" }));
  expect(screen.getByText("Not approved", { selector: ".badge" })).toBeTruthy();
});
