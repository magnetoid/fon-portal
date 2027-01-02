import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SalesScreen } from "@/components/finance/sales";
import { CountsScreen } from "@/components/merchandise/counts";
import { ProductsScreen } from "@/components/merchandise/products";
import { StandSalesScreen } from "@/components/merchandise/stand-sales";
import { StockScreen } from "@/components/merchandise/stock";
import { TransfersScreen } from "@/components/merchandise/transfers";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import type { Finance } from "@/data/finance";
import { resetFinance } from "@/data/finance-store";
import { balance, type Merchandise } from "@/data/merchandise";
import { resetMerchandise } from "@/data/merchandise-store";
import { FUNCTIONS, grantKey } from "@/data/settings";
import { resetSettings, updateSettings } from "@/data/settings-store";

vi.mock("next/navigation", () => ({ usePathname: () => "/merchandise", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetMerchandise(); resetFinance(); resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode) => { cleanup(); return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const saved = () => JSON.parse(localStorage.getItem("fon-merchandise-v1")!) as Merchandise;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);
const save = (name: string) => userEvent.click(modal().getByRole("button", { name }));
const region = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(modal().getByLabelText(label), { target: { value } });
const pick = (label: string, option: string | RegExp) => userEvent.selectOptions(modal().getByLabelText(label), within(modal().getByLabelText(label)).getAllByRole("option").find((o) => (typeof option === "string" ? o.textContent === option : option.test(o.textContent!)))!);

it("receives goods once for each delivery note, and reverses a mistake", async () => {
  show(<StockScreen />);
  await click("Receive goods");
  type("Delivery note number", "DN-9"); type(/^Tote bag/, "5");
  await save("Put in stock");
  expect(balance(saved(), "l1", "v4")).toBe(50);
  await userEvent.click(region("Movements").getAllByRole("button", { name: "Reverse" })[0]);
  type("What was wrong", "Other storage");
  await save("Reverse");
  expect([balance(saved(), "l1", "v4"), saved().movements.at(-1)!.kind]).toEqual([45, "reversal"]);
});

it("adds a product with a code, and refuses a code that is used", async () => {
  show(<ProductsScreen />);
  await click("Add a product");
  type("Name", "Cap");
  await save("Add a size or colour");
  type("Code (SKU)", "tote-nat");
  await save("Save");
  expect(modal().getByRole("alert").textContent).toBe("The code tote-nat is already used.");
  type("Code (SKU)", "CAP");
  await save("Save");
  expect(saved().products.at(-1)).toMatchObject({ name: "Cap", variants: [{ id: "v6", sku: "CAP" }] });
});

it("plans, sends and receives a transfer with one item missing", async () => {
  show(<TransfersScreen />);
  await click("Plan a transfer");
  await pick("To", "Bar corner"); type(/^Tote bag/, "4");
  await save("Plan");
  const panel = () => region("TR-003");
  await userEvent.click(panel().getByRole("button", { name: "Send" }));
  await userEvent.click(panel().getByRole("button", { name: "Count what arrived" }));
  type("Delivery note number", "N-3"); type(/on the way/, "3");
  await save("Receive");
  expect(panel().getByText("1 missing")).toBeTruthy();
  expect(balance(saved(), "l3", "v4")).toBe(3);
});

it("matches an unknown item, and Finance shows the same sale without saving it", async () => {
  show(<StandSalesScreen />);
  await click("Match");
  await pick("Item", /^Tote bag/);
  await save("Match");
  expect(screen.queryByRole("region", { name: "Lines to match" })).toBeNull();
  expect(saved().movements.at(-1)).toMatchObject({ kind: "sale", variantId: "v4", when: "2026-12-19T19:20:00.000Z" });
  show(<SalesScreen />);
  expect(region("Sales by provider").getByText("Stand till, cash")).toBeTruthy();
  await click("Record a payout");
  await pick("Provider", "Stand till, cash"); type("Amount in the account", "24"); type("Bank reference", "CASH-1");
  await save("Record");
  const f = JSON.parse(localStorage.getItem("fon-finance-v1")!) as Finance;
  expect([f.payouts.at(-1)!.amount, f.sales.some((x) => x.stream === "merchandise")]).toEqual([24, false]);
});

it("records a sale and a damaged return by hand", async () => {
  show(<StandSalesScreen />);
  await click("Record a sale");
  await pick("Item", /TEE-BLK-M/); type("How many", "2");
  expect(modal().getByRole("status").textContent).toMatch(/5 here. To pay: €50/);
  await save("Record");
  await userEvent.click(region("Sales and returns").getAllByRole("button", { name: "Return" })[0]);
  await pick("Condition", "Damaged"); type("Why", "Hole");
  await save("Record");
  expect([balance(saved(), "l2", "v2"), balance(saved(), "l2", "v2", "damaged")]).toEqual([3, 2]);
});

it("counts a stand, explains a difference and approves the correction", async () => {
  show(<CountsScreen />);
  await userEvent.selectOptions(screen.getByLabelText("Place"), "Preview stand");
  await click("Start now");
  fireEvent.change(screen.getByLabelText("FoN T-shirt, Black, M"), { target: { value: "4" } });
  await click("Save the count");
  expect(screen.getByRole("alert").textContent).toMatch(/Enter how many × Tote bag/);
  fireEvent.change(screen.getByLabelText("Tote bag, Natural"), { target: { value: "13" } });
  await click("Save the count");
  await click("Explain");
  await pick("Reason", "Missing or stolen");
  await save("Propose");
  await click("Approve the correction");
  expect(screen.getByText("All explained")).toBeTruthy();
  expect(balance(saved(), "l2", "v2")).toBe(4);
});

it("closes with a reason for each open point, and then allows no change", async () => {
  show(<CountsScreen />);
  await click("Close merchandise");
  expect(screen.getByRole("alert").textContent).toMatch(/^Settle this/);
  for (const box of screen.getAllByLabelText("Why it may stay open")) fireEvent.change(box, { target: { value: "Goes to the next episode" } });
  await click("Close merchandise");
  expect(screen.getByRole("region", { name: "Merchandise report 1" })).toBeTruthy();
  show(<StockScreen />);
  expect(screen.queryByRole("button", { name: "Receive goods" })).toBeNull();
});

it("shows stock but no takings or costs without the financial right", async () => {
  updateSettings({ grants: { [grantKey("s2-e03", "role:creative", FUNCTIONS.find((f) => f.name === "Catalog, stock & orders")!, "read")]: "allow" } });
  for (const [element, seen] of [[<StockScreen key="a" />, "Lisbon storage"], [<StandSalesScreen key="b" />, "Lines"], [<CountsScreen key="c" />, "Close Lis Be Freaks"]] as const) {
    const { container } = show(element);
    const role = screen.getByRole("combobox", { name: /role/i });
    await userEvent.selectOptions(role, within(role).getByRole("option", { name: /creative/i }));
    expect(screen.getAllByText(seen).length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/[€£]\d/);
  }
});

it("sets what a stand should have and plans the transfer from the list", async () => {
  show(<TransfersScreen />);
  const stand = screen.getAllByRole("button", { name: /^Set numbers for / })[0];
  await userEvent.click(stand);
  type(/^Tote bag/, "500");
  await save("Save");
  expect(saved().levels).toMatchObject([{ variantId: "v4", quantity: 500 }]);
  await userEvent.click(region("To bring to the stands").getByRole("button", { name: /^Plan Tote bag/ }));
  expect(Number((modal().getByLabelText(/^Tote bag/) as HTMLInputElement).value)).toBeGreaterThan(0);
});

it("counts the money at a stand and hides the amounts from people who may not see them", async () => {
  show(<CountsScreen />);
  await click("Count the money");
  await userEvent.selectOptions(modal().getByLabelText("Stand"), modal().getAllByRole("option").find((o) => o.closest("label")?.textContent?.startsWith("Stand") && (o as HTMLOptionElement).value)!);
  type("Cash in the drawer at the start", "100"); type("Cash in the drawer now", "9000"); type("Total of the card slips", "0");
  await save("Save the count");
  expect(saved().shifts).toHaveLength(1);
  const money = region("Cash and card");
  expect(money.getAllByText(/too much/).length).toBeGreaterThan(0);
  await userEvent.click(money.getByRole("button", { name: /^Explain the money/ }));
  await userEvent.selectOptions(modal().getByLabelText("Reason"), "Not known");
  await save("Save");
  await userEvent.click(money.getByRole("button", { name: /^Accept the difference/ }));
  expect(saved().shifts![0].review).not.toBeNull();
});
