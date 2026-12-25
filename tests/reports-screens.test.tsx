import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CommandCenter } from "@/components/reports/command-center";
import { ReportsScreen } from "@/components/reports/reports";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { resetReports } from "@/data/reports-store";
import type { Reports } from "@/data/reports";
import { resetWork } from "@/data/work-store";

let search = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/reports", useRouter: () => ({ push, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear();
  push.mockClear();
  resetReports(); resetWork();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (query = "", element = <ReportsScreen />) => { cleanup(); search = query; return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const saved = () => JSON.parse(localStorage.getItem("fon-reports-v1")!) as Reports;
const region = (name: string) => within(screen.getByRole("region", { name }));
const E = "episode=s2-e03";

it("renders on the server and lists the reports", () => {
  expect(renderToString(<WorkspaceProvider><ReportsScreen /></WorkspaceProvider>)).toContain("Dashboards &amp; reporting");
  expect(renderToString(<WorkspaceProvider><CommandCenter /></WorkspaceProvider>)).toContain("Command Center");
  show(E);
  expect(region("List of reports").getByRole("row", { name: /Tickets and entry.*6 of 9/ })).toBeTruthy();
  const events = region("Events side by side");
  expect(events.getByRole("row", { name: /Lis Be Freaks/ }).textContent).toContain("65");
  expect(events.getByRole("row", { name: /Club Takeover/ }).textContent).toContain("No data");
});

it("opens a figure down to its records and says what changed, not why", async () => {
  show(`view=report&report=tickets&${E}`);
  const table = region("Figures, Tickets and entry");
  expect(table.getByRole("row", { name: /Scans at the entrance/ }).textContent).toContain("Nothing has arrived");
  await userEvent.click(table.getByRole("button", { name: "Tickets still valid" }));
  expect(push).toHaveBeenCalledWith("/reports?view=report&report=tickets&episode=s2-e03&metric=valid");
  show(`view=report&report=tickets&${E}&metric=valid`);
  const box = within(screen.getByRole("dialog"));
  expect(box.getByText("67 to 65")).toBeTruthy();
  expect(box.getByText(/not why/)).toBeTruthy();
  expect(box.getByRole("link", { name: /Refund T-1003-R/ }).getAttribute("href")).toBe("/sales?episode=s2-e03");
});

it("gives a difference to somebody once", async () => {
  show(`view=differences&${E}`);
  await userEvent.click(screen.getByRole("button", { name: "Give to somebody: Tickets sold" }));
  const box = within(screen.getByRole("dialog"));
  await userEvent.click(box.getByRole("button", { name: "Make a task" }));
  expect(box.getByRole("alert").textContent).toBe("Choose a day.");
  fireEvent.change(box.getByLabelText("By"), { target: { value: "2026-12-28" } });
  await userEvent.click(box.getByRole("button", { name: "Make a task" }));
  expect(screen.queryByRole("button", { name: "Give to somebody: Tickets sold" })).toBeNull();
  expect(localStorage.getItem("fon-work-v1")).toContain("Look at: Tickets sold");
  const open = region("Somebody looks at it");
  await userEvent.click(open.getByRole("button", { name: "Accept it" }));
  const closing = within(screen.getByRole("dialog"));
  await userEvent.type(closing.getByLabelText("Why it is acceptable"), "Sales opened late");
  await userEvent.click(closing.getByRole("button", { name: "Accept" }));
  expect(region("Closed").getByText("Tickets sold")).toBeTruthy();
  expect(JSON.parse(localStorage.getItem("fon-work-v1")!).find((w: { id: string }) => w.id === "look-l1").status).toBe("done");
});

it("saves a report that shows the source which does not work", async () => {
  show(`view=sources&${E}`);
  await userEvent.click(screen.getByRole("button", { name: "Does not work: Ad reports" }));
  await userEvent.type(screen.getByLabelText("What is wrong"), "Export fails");
  await userEvent.click(screen.getByRole("button", { name: "Mark it" }));
  show(`view=saved&${E}`);
  await userEvent.click(screen.getByRole("button", { name: "Make a report" }));
  await userEvent.click(screen.getByRole("button", { name: "Save report" }));
  expect(saved().reports).toHaveLength(2);
  expect(region("Report 2").getByText(/Ad reports: did not work, Export fails/)).toBeTruthy();
  expect(region("Report 1").queryByText(/Export fails/)).toBeNull();
});

it("is closed for a role without the right, and the Command Center shows only what it may read", async () => {
  show(E);
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "creative");
  expect(screen.getByText("Your role cannot open this here.")).toBeTruthy();
  show(E, <CommandCenter />);
  expect(region("Main figures").getByText("Ticket income")).toBeTruthy();
  expect(region("What waits").getAllByRole("row").length).toBeGreaterThan(3);
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "creative");
  expect(region("Main figures").queryByText("Ticket income")).toBeNull();
  expect(screen.queryByRole("region", { name: "Differences" })).toBeNull();
  expect(screen.queryByText("Review episode scope")).toBeNull();
});
