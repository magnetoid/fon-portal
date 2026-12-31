import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdvancingScreen } from "@/components/artists/advancing";
import { ApprovalsScreen } from "@/components/artists/approvals";
import { BookingsScreen } from "@/components/artists/bookings";
import { OffersScreen } from "@/components/artists/offers";
import { VisualsScreen } from "@/components/artists/visuals";
import { CasesScreen } from "@/components/cases/cases-screen";
import { CalendarScreen } from "@/components/shared/calendar";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import type { Artists } from "@/data/artists";
import { resetArtists } from "@/data/artists-store";
import type { Case } from "@/data/cases";
import { resetCases } from "@/data/cases-store";

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/bookings", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  // The sample offers have fixed dates.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T12:00:00Z") });
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetCases();
  resetArtists();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode) => render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>);
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(key)!) as T;
const as = (role: string) => userEvent.selectOptions(screen.getByLabelText("Preview as role"), role);
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);
const region = (name: string) => within(screen.getByRole("region", { name }));

it("lists holds, counteroffers and confirmed sets apart", () => {
  show(<BookingsScreen />);
  const row = (name: string) => within(region("Bookings").getByRole("link", { name }).closest("tr")!);
  expect(row("Nova Prado").getByText("Confirmed")).toBeTruthy();
  expect(row("Kilo Waves").getByText("Counteroffer")).toBeTruthy();
  expect(row("Dasha Lune").getByText("Hold")).toBeTruthy();
  expect(row("Dasha Lune").getByText("Same time: Oto Marin")).toBeTruthy();
});

it("turns a counteroffer into one case and one payment schedule", async () => {
  search = "booking=b2";
  show(<BookingsScreen />);
  await click("Agree to version 2");
  expect(screen.queryByRole("button", { name: "Agree to version 2" })).toBeNull();
  expect(region("Payments").getByText("€1,600")).toBeTruthy();
  expect(saved<Case[]>("fon-cases-v1").filter((c) => c.party === "Kilo Waves")).toHaveLength(1);
  expect(screen.getByText("Contracting")).toBeTruthy();
});

it("prepares and sends an offer, and the artist can answer it", async () => {
  search = "booking=b3";
  const { unmount } = show(<BookingsScreen />);
  await click("Prepare an offer");
  await userEvent.type(modal().getByLabelText("Fee"), "900");
  fireEvent.change(modal().getByLabelText("Balance due"), { target: { value: "2027-03-20" } });
  fireEvent.change(modal().getByLabelText("Answer by"), { target: { value: "2027-01-15" } });
  await userEvent.click(modal().getByText("Save draft"));
  expect(screen.getByLabelText("Preview").textContent).toContain("Fee: €900");
  await click("Send version 1");
  expect(saved<Artists>("fon-artists-v1").bookings[2].offers).toHaveLength(1);
  unmount();
  search = "booking=b3&tab=artist";
  show(<BookingsScreen />);
  await click("Accept version 1");
  await userEvent.click(modal().getByText("Accept the offer"));
  expect(modal().getByRole("alert")).toBeTruthy();
  await userEvent.type(modal().getByLabelText("Your full name"), "Kim Vale");
  await userEvent.type(modal().getByLabelText("Your role, such as manager"), "Agent");
  await userEvent.click(modal().getByText("Accept the offer"));
  expect(screen.getByText("Accepted, to confirm")).toBeTruthy();
  cleanup();
  search = "booking=b3";
  show(<BookingsScreen />);
  expect(screen.getByText("Kim Vale", { selector: "b" })).toBeTruthy();
});

it("swaps two agreed sets, and lists the journeys of the show day", async () => {
  search = "booking=b2";
  const { unmount } = show(<BookingsScreen />);
  expect(screen.queryByRole("button", { name: "Swap with another set" })).toBeNull();
  await click("Agree to version 2");
  await click("Swap with another set");
  await userEvent.click(modal().getByText("Swap the sets"));
  expect(saved<Artists>("fon-artists-v1").bookings.slice(0, 2).map((b) => b.slot.start.slice(11))).toEqual(["21:30", "23:30"]);
  unmount();
  search = "booking=b1&tab=day";
  show(<BookingsScreen />);
  await click("Edit the day");
  await userEvent.click(modal().getByText("Add a journey"));
  fireEvent.change(modal().getByLabelText("Flight, train, van or car"), { target: { value: "Flight" } });
  fireEvent.change(modal().getByLabelText("Airport or station"), { target: { value: "LIS" } });
  fireEvent.change(modal().getByLabelText("Arrives at"), { target: { value: "2027-03-13T14:00" } });
  fireEvent.change(modal().getByLabelText("Pickup time"), { target: { value: "2027-03-13T14:40" } });
  await userEvent.click(modal().getByText("Save"));
  cleanup();
  search = "";
  show(<AdvancingScreen />);
  expect(region("Pickups").getByText("No driver")).toBeTruthy();
});

it("hides fees, letters and notes from a role without those rights", async () => {
  search = "booking=b2";
  const { unmount } = show(<BookingsScreen />);
  await as("Creative");
  expect(document.body.textContent).not.toMatch(/€|Deposit|2,800/);
  expect(screen.queryByRole("button", { name: /Agree/ })).toBeNull();
  expect(screen.queryByText("bookings@example.com")).toBeNull();
  unmount();
  show(<OffersScreen />);
  await as("Creative");
  expect(document.body.textContent).not.toMatch(/€/);
  await as("Vendor");
  expect(screen.getByText("Your role cannot open this here.")).toBeTruthy();
});

it("hides travel answers in the case from readers, and keeps the case tied to its booking", async () => {
  search = "case=c3";
  show(<CasesScreen />);
  expect(screen.getByText(/Arrival 12 March/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Stop case" })).toBeNull();
  expect(screen.getByRole("link", { name: "Cancel in the booking" })).toBeTruthy();
  await as("Creative");
  expect(screen.queryByText(/Arrival 12 March/)).toBeNull();
  expect(screen.getByText(/Rider and stage plot for four musicians/)).toBeTruthy();
});

it("cancels the booking and its case together", async () => {
  search = "booking=b1";
  show(<BookingsScreen />);
  await click("Cancel booking");
  await userEvent.type(modal().getByLabelText("Why it ends"), "Illness");
  await userEvent.click(modal().getByRole("button", { name: "Cancel booking" }));
  expect(saved<Case[]>("fon-cases-v1").find((c) => c.id === "c3")!.outcome!.kind).toBe("cancelled");
  expect(screen.queryByRole("region", { name: "Payments" })).toBeNull();
});

it("shows each advancing part with its own state", () => {
  show(<AdvancingScreen />);
  const cells = region("Advancing").getByRole("link", { name: "Nova Prado" }).closest("tr")!.querySelectorAll("td");
  expect(cells[0].textContent).not.toBe(cells[1].textContent);
  expect(cells[5].textContent).toBe("Not sent");
});

it("answers where a file may be used", () => {
  search = "approval=p1";
  show(<ApprovalsScreen />);
  const use = region("May we use it");
  expect(use.getAllByText("Yes")).toHaveLength(2);
  expect(use.getByText("Not approved for Paid ads.")).toBeTruthy();
});

it("asks for a new test after the screens change", async () => {
  show(<VisualsScreen />);
  await click("It played correctly");
  expect(screen.getByText("Ready")).toBeTruthy();
  await click("Edit Main stage");
  await userEvent.type(modal().getByLabelText("Resolution"), "0");
  await userEvent.click(modal().getByText("Save"));
  expect(screen.getByText("Test again")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add details for Garden stage" })).toBeTruthy();
});

it("brings artists into My Work and the calendar", async () => {
  const { unmount } = show(<MyWork />);
  await userEvent.selectOptions(screen.getByLabelText("Owner"), "Artist liaison");
  expect(region("From artists").getByRole("link", { name: "Answer the counteroffer" })).toBeTruthy();
  unmount();
  show(<CalendarScreen />);
  for (let i = 0; i < 3; i++) await userEvent.click(screen.getByLabelText("Next month"));
  expect(screen.getAllByRole("link", { name: "Hold: Dasha Lune" }).length).toBeGreaterThan(0);
  expect(screen.getAllByRole("link", { name: "Nova Prado" }).length).toBeGreaterThan(0);
  expect(screen.queryByRole("link", { name: /Kilo Waves/ })).toBeNull();
});
