import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Assistant } from "@/components/assistant/launcher";
import { CompanyHome } from "@/components/company-home";
import { ReportsScreen } from "@/components/reports/reports";
import { ChatScreen } from "@/components/shared/chat";
import { Workspaces } from "@/components/shared/workspaces";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import { gapText, periodBefore } from "@/data/reports";
import { resetAssistant } from "@/data/assistant-store";
import { resetReports } from "@/data/reports-store";
import { resetShared } from "@/data/shared-store";

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/reports", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  localStorage.clear();
  resetShared(); resetReports(); resetAssistant();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode, query = "") => { cleanup(); search = query; return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const picked = () => (screen.getByLabelText("Episode") as HTMLSelectElement).selectedOptions[0].textContent;
const mentions = () => screen.queryByRole("region", { name: "Mentions" });

it("keeps the picked episode in this tab after a reload", async () => {
  show(<CompanyHome />);
  await userEvent.selectOptions(screen.getByLabelText("Episode"), "Club Takeover");
  expect(sessionStorage.getItem("fon-episode-v1")).toBe('"s2-demo"');
  expect(localStorage.getItem("fon-episode-v1")).toBeNull();
  show(<CompanyHome />);
  expect(picked()).toBe("Club Takeover");
});

it("opens the workspace of one event from Company Home, a card and a link", async () => {
  show(<CompanyHome />);
  const row = screen.getByRole("link", { name: /Lis Be Freaks Lisbon|Lis Be Freaks City/ });
  expect(row.getAttribute("href")).toBe("/workspaces?episode=s2-e03");
  await userEvent.click(row);
  expect(picked()).toBe("Lis Be Freaks");
  show(<Workspaces />);
  expect(screen.getAllByRole("link", { name: "Open workspace" }).map((x) => x.getAttribute("href"))).toContain("/workspaces?episode=s2-demo");
  show(<Workspaces />, "episode=s2-demo");
  expect(screen.getByRole("heading", { name: "Club Takeover" })).toBeTruthy();
  expect(picked()).toBe("Club Takeover");
  await userEvent.selectOptions(screen.getByLabelText("Episode"), "Lis Be Freaks");
  expect(screen.getByRole("heading", { name: "Lis Be Freaks" })).toBeTruthy();
  show(<Workspaces />, "episode=gone");
  expect(screen.getByRole("heading", { name: "Workspaces" })).toBeTruthy();
});

it("offers a role only the tiles it can open", async () => {
  show(<CompanyHome />);
  expect(screen.getByRole("link", { name: /^Purchases/ })).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "creative");
  expect(screen.queryByRole("link", { name: /^Purchases/ })).toBeNull();
  expect(screen.queryByRole("link", { name: /^Crew & freelancers/ })).toBeNull();
  expect(screen.getByRole("link", { name: /^Episode DNA/ })).toBeTruthy();
});

it("shows a new mention on Company Home and in My Work until it is seen", async () => {
  show(<CompanyHome />);
  expect(within(mentions()!).getByText(/is the announcement artwork final/)).toBeTruthy();
  expect(within(mentions()!).queryByText(/new load-in times/)).toBeNull();
  show(<MyWork />);
  expect(screen.getByRole("link", { name: /new mentions? of you/ })).toBeTruthy();
  await userEvent.selectOptions(screen.getByLabelText("Owner"), "Finance lead");
  expect(mentions()).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Owner"), "Me (Creative lead)");
  await userEvent.click(within(mentions()!).getByRole("button", { name: "Mark as seen" }));
  expect(mentions()).toBeNull();
  show(<CompanyHome />);
  expect(mentions()).toBeNull();
});

it("counts a mention in chat as seen when its room was opened", () => {
  show(<ChatScreen />, "room=creative");
  show(<CompanyHome />);
  expect(screen.queryByText(/is the announcement artwork final/)).toBeNull();
});

it("works out the period before, and never takes a gap for a zero", () => {
  expect(periodBefore("2026-12-08", "2026-12-14")).toEqual({ from: "2026-12-01", to: "2026-12-07" });
  expect(periodBefore("2026-03-01", "2026-03-01")).toEqual({ from: "2026-02-28", to: "2026-02-28" });
  const ok = (value: number) => ({ state: "ok" as const, value });
  expect(gapText(ok(15), ok(10), "count")).toBe("+5, +50%");
  expect(gapText(ok(10), ok(15), "eur")).toBe("−€5, −33%");
  expect(gapText(ok(40), ok(50), "percent")).toBe("−10 points");
  expect(gapText(ok(3), ok(0), "count")).toBe("+3");
  expect(gapText(ok(3), ok(3), "count")).toBe("No change");
  expect(gapText(ok(3), { state: "none", value: null }, "count")).toBeNull();
});

it("compares two periods side by side", async () => {
  show(<ReportsScreen />, "view=report&report=tickets&episode=s2-e03");
  fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-15" } });
  fireEvent.blur(screen.getByLabelText("From"));
  fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-21" } });
  fireEvent.blur(screen.getByLabelText("To"));
  await userEvent.click(screen.getByRole("button", { name: "Compare periods" }));
  expect((screen.getByLabelText("Compare from") as HTMLInputElement).value).toBe("2026-12-08");
  const table = within(screen.getByRole("region", { name: "Two periods, Tickets and entry" }));
  expect(table.getAllByRole("columnheader").map((x) => x.textContent)).toEqual(["Figure", "15 Dec 2026 to 21 Dec 2026", "8 Dec 2026 to 14 Dec 2026", "Difference"]);
  expect(table.getByRole("row", { name: /Tickets sold/ })).toBeTruthy();
  expect(table.queryByRole("row", { name: /Sold in the last 7 days/ })).toBeNull();
  expect(screen.getByText(/not compared: .*Sold in the last 7 days/)).toBeTruthy();
});

it("says when a figure gets new data and in which time zone", () => {
  show(<ReportsScreen />, "view=definitions&episode=s2-e03");
  expect(screen.getAllByText(/at least every 3 days · Days in Europe\/Lisbon time/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/when a record in the portal changes · Days in Europe\/Lisbon time/).length).toBeGreaterThan(0);
});

it("asks the assistant about the open report, and answers from its figures", async () => {
  show(<><ReportsScreen /><Assistant /></>, "view=report&report=tickets&episode=s2-e03");
  await userEvent.click(screen.getByRole("button", { name: "Ask Intelligence" }));
  const panel = within(await screen.findByRole("complementary", { name: "Assistant" }));
  expect((panel.getByLabelText("Ask about this workspace…") as HTMLTextAreaElement).value).toBe("What do the figures of Tickets and entry say?");
  expect(picked()).toBe("Lis Be Freaks");
  await userEvent.click(panel.getByRole("button", { name: "Send" }));
  expect(panel.getByText(/figures of Tickets and entry for Lis Be Freaks/)).toBeTruthy();
  expect(panel.getAllByRole("link", { name: /: / })[0].getAttribute("href")).toMatch(/^\/reports\?view=report&report=tickets&episode=s2-e03&metric=/);
});
