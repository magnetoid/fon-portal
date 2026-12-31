import { SETTLEMENT_CHECKS } from "@/data/finance";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BudgetScreen } from "@/components/finance/budget";
import { ClosingScreen } from "@/components/finance/closing";
import { LedgerScreen } from "@/components/finance/ledger";
import { SalesScreen } from "@/components/finance/sales";
import { SettlementsScreen } from "@/components/finance/settlements";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import type { Finance } from "@/data/finance";
import { resetFinance } from "@/data/finance-store";
import { FUNCTIONS, grantKey } from "@/data/settings";
import { resetSettings, updateSettings } from "@/data/settings-store";

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/finance", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetFinance(); resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode, query = "") => { search = query; return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const saved = () => JSON.parse(localStorage.getItem("fon-finance-v1")!) as Finance;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);
const save = (name: string) => userEvent.click(modal().getByRole("button", { name }));
const region = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(modal().getByLabelText(label), { target: { value } });
const FN = "Budgets, cash & settlements";

it("adds a cost with payment terms in words, which then waits for approval", async () => {
  show(<LedgerScreen />);
  await click("Add a cost or income");
  type("Supplier", "Clean Team"); type("What it is for", "Cleaning"); type("Amount", "1000"); type(/Payment terms/, "50% 10 days before, 50% 7 days after");
  await save("Split into payments");
  expect(modal().getAllByLabelText("Amount of this payment").map((x) => (x as HTMLInputElement).value)).toEqual(["500", "500"]);
  await save("Save");
  expect(saved().expenses.at(-1)).toMatchObject({ scope: "s2-e03", party: "Clean Team", approved: null, parts: [{ amount: 500, day: -10 }, { amount: 500, day: 7 }] });
  expect(region("Entries").getByRole("link", { name: "Clean Team" }).getAttribute("href")).toBe("/finance?episode=s2-e03&entry=expense:e4");
});

it("records a payment once, and takes part of it back", async () => {
  show(<LedgerScreen />, "episode=s2-e03&entry=expense:e2");
  for (const attempt of [1, 2]) {
    await click("Record a payment");
    if (attempt === 1) type("Amount in GBP", "600");
    type("Bank reference", "B-77");
    await save("Record");
  }
  expect(modal().getByRole("alert").textContent).toMatch(/B-77 was already recorded/);
  expect(saved().payments.filter((p) => p.key === "expense:e2")).toHaveLength(1);
  cleanup();
  show(<LedgerScreen />, "episode=s2-e03&entry=expense:e2");
  await click("Take back");
  type("Amount in GBP", "100"); type("Why", "Cheaper flight");
  await save("Record");
  expect(screen.getAllByText("£140", { selector: "dd" })).toHaveLength(2);
});

it("filters by state and shows income apart", async () => {
  show(<LedgerScreen />);
  await userEvent.selectOptions(screen.getByLabelText("State"), "invoiced");
  expect(region("Entries").getByRole("link", { name: "Northline Travel" })).toBeTruthy();
  expect(region("Entries").queryByRole("link", { name: "Harbour Insurance" })).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("State"), "");
  await click("To receive");
  expect(region("Entries").getAllByRole("link", { name: "Sunny Drinks" }).length).toBeGreaterThan(0);
});

it("compares the plan with reality and accepts a forecast only with a reason", async () => {
  show(<BudgetScreen />, "episode=s2-demo");
  expect(region("Costs against the budget").getByRole("row", { name: /Venue/ }).textContent).toMatch(/€9,000€9,000€9,600€3,840€5,760-€600/);
  await click("Accept the plan as a forecast");
  expect(screen.getByRole("alert").textContent).toBe("Say what changed since the last version.");
  await click("Only agreed and paid");
  expect(region("Cash movements").queryByText("Planned")).toBeNull();
});

it("checks a pasted sales list before it is added", async () => {
  show(<SalesScreen />);
  await click("Add a sales list");
  type("Provider", "Sample Tickets");
  const rows = "kind,ref,of,stream,date,quantity,gross,discount,tax,fee,currency\nsale,T-1001,,tickets,2026-12-18,40,1476,0,276,60,EUR\nsale,T-2000,,tickets,2026-12-23,1,36.9,0,6.9,1.5,EUR";
  type(/^Rows/, `${rows}\nsale,,,tickets,2026-12-23,1,1,0,0,0,EUR`);
  expect(modal().getByText("Row 4: the ref is empty.")).toBeTruthy();
  type(/^Rows/, rows);
  expect(modal().getByText("1 new, 1 already here.")).toBeTruthy();
  await save("Add");
  expect(saved().sales.filter((x) => x.ref.startsWith("T-2"))).toHaveLength(1);
});

it("approves the new share after a refund and keeps the old version", async () => {
  show(<SettlementsScreen />);
  const p = region("Harbour Arts Collective");
  await userEvent.click(p.getByRole("button", { name: /^Approve/ }));
  await save("Approve");
  expect(modal().getByRole("alert").textContent).toMatch(/Not checked yet/);
  for (const c of SETTLEMENT_CHECKS) await userEvent.click(modal().getByLabelText(c));
  type(/Why it is different/, "One refund");
  await save("Approve");
  expect(saved().settlements[0].versions).toHaveLength(2);
  expect(p.getByText(/Version 1/)).toBeTruthy();
  expect(p.queryByRole("button", { name: /^Approve/ })).toBeNull();
});

it("closes with reasons, blocks changes, and reopens", async () => {
  show(<ClosingScreen />);
  await click(/^Close /);
  expect(screen.getByRole("alert").textContent).toMatch(/^Settle this, or give a reason and an owner/);
  for (const box of screen.getAllByLabelText("Why it may stay open")) fireEvent.change(box, { target: { value: "Follows in January" } });
  await click(/^Close /);
  expect(saved().closings).toHaveLength(1);
  expect(screen.getByRole("region", { name: "Report 1" })).toBeTruthy();
  cleanup();
  show(<LedgerScreen />);
  expect(screen.getByText(/is closed with report 1/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add a cost or income" })).toBeNull();
  cleanup();
  show(<ClosingScreen />);
  await click("Reopen");
  type("Why", "Late invoice");
  await save("Reopen");
  expect(saved().closings[0].reopened?.reason).toBe("Late invoice");
  expect(screen.getByRole("region", { name: "Open points" })).toBeTruthy();
});

it("shows no amount to a role that may read but not see money", async () => {
  updateSettings({ grants: { [grantKey("s2-e03", "role:creative", FUNCTIONS.find((f) => f.name === FN)!, "read")]: "allow" } });
  const { container } = show(<LedgerScreen />);
  await userEvent.selectOptions(screen.getByRole("combobox", { name: /role/i }), within(screen.getByRole("combobox", { name: /role/i })).getByRole("option", { name: /creative/i }));
  expect(screen.getByText("Your role cannot see amounts here.")).toBeTruthy();
  expect(container.textContent).not.toMatch(/[€£]\d/);
});

it("puts finance work in My Work for its owner only", async () => {
  show(<MyWork />);
  expect(screen.queryByRole("region", { name: "From finance" })).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Owner"), "finance-lead");
  expect(region("From finance").getByRole("link", { name: "Approve a cost" }).getAttribute("href")).toBe("/finance?episode=s2-e03&entry=expense:e3");
});

it("records a dispute about a share, and gives a payout difference to somebody", async () => {
  show(<SettlementsScreen />);
  await click("Record a dispute");
  type("What is disputed", "Door list"); type("Amount in EUR", "10");
  await save("Record");
  expect(saved().settlements[0].disputes).toMatchObject([{ text: "Door list", amount: 10, closed: null }]);
  await click("Close dispute");
  type("What was agreed", "They pay it");
  await save("Save the agreement");
  expect(saved().settlements[0].disputes![0].closed).toMatchObject({ text: "They pay it" });
  cleanup();
  show(<SalesScreen />);
  await userEvent.click(screen.getAllByRole("button", { name: /^Give to somebody/ })[0]);
  await save("Save");
  expect(saved().watch).toHaveLength(1);
});

it("adds the bank confirmation to a payment later, and shows the tickets to break even", async () => {
  show(<LedgerScreen />, "episode=s2-e03&entry=sponsor:o1:m1");
  await click("Add the confirmation");
  type("Link to the bank's confirmation", "https://example.com/bank");
  await save("Save");
  expect(saved().payments.some((p) => p.link === "https://example.com/bank")).toBe(true);
  expect(screen.queryByRole("button", { name: "Add the confirmation" })).toBeNull();
  cleanup();
  show(<BudgetScreen />, "episode=s2-demo");
  expect(region("Break-even").getByText("Still to sell")).toBeTruthy();
});
