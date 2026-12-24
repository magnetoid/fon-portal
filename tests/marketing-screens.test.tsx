import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AdsScreen } from "@/components/marketing/ads";
import { AttributionScreen } from "@/components/marketing/attribution";
import { AudienceScreen } from "@/components/marketing/audience";
import { CampaignsScreen } from "@/components/marketing/campaigns";
import { JourneyMapScreen } from "@/components/marketing/journey-map";
import { JourneysScreen } from "@/components/marketing/journeys";
import { PerformanceScreen } from "@/components/marketing/performance";
import { PostsScreen } from "@/components/marketing/posts";
import { PressScreen } from "@/components/marketing/press";
import { PromotersScreen } from "@/components/marketing/promoters";
import { ServiceScreen } from "@/components/marketing/service";
import { TicketsScreen } from "@/components/marketing/tickets";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import type { Audience } from "@/data/audience";
import { resetFinance } from "@/data/finance-store";
import type { Marketing } from "@/data/marketing";
import { resetMarketing } from "@/data/marketing-store";
import type { Press } from "@/data/press";
import type { Service } from "@/data/service";
import { FUNCTIONS, grantKey } from "@/data/settings";
import { resetSettings, updateSettings } from "@/data/settings-store";

let params = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/posts", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(params) }));
beforeEach(() => {
  params = "";
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetMarketing(); resetFinance(); resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode) => { cleanup(); return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(`fon-${key}-v1`)!) as T;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const dialog = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const press = (name: string | RegExp) => userEvent.click(dialog().getByRole("button", { name }));
const region = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(dialog().getByLabelText(label), { target: { value } });

const SCREENS = [[PerformanceScreen, "Performance"], [JourneyMapScreen, "Customer journey"], [AudienceScreen, "Audience CRM"], [JourneysScreen, "Automated journeys"], [CampaignsScreen, "Campaign drafts"], [PostsScreen, "Posts & calendar"], [AdsScreen, "Ads & decisions"], [PromotersScreen, "Promoter & creator links"], [AttributionScreen, "Attribution"], [TicketsScreen, "Ticket sales"], [ServiceScreen, "Customer service"], [PressScreen, "PR workspace"]] as const;
it("shows every marketing screen, and on the server too, where today is not known yet", () => {
  for (const [Screen, title] of SCREENS) {
    expect(renderToString(<WorkspaceProvider><Screen /></WorkspaceProvider>)).toContain("<h1");
    show(<Screen />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
  }
});

it("warns about two events on one account, and opens a post", async () => {
  show(<PostsScreen />);
  expect(region("Posts").getAllByText("Close to another post on this account")).toHaveLength(2);
  await userEvent.click(region("Posts").getByRole("button", { name: "Behind the lit door" }));
  expect(dialog().getByText(/Within half an hour on the same account: Club teaser/)).toBeTruthy();
  await press("Pause");
  expect(saved<Marketing>("marketing").placements.find((p) => p.id === "p5")!.state).toBe("paused");
});

it("approves a commission and shows it to Finance", async () => {
  show(<PromotersScreen />);
  await click("Approve €75");
  expect(saved<Marketing>("marketing").promoters[0].approved.at(-1)).toMatchObject({ amount: 75, currency: "EUR" });
  expect(screen.queryByRole("button", { name: /^Approve/ })).toBeNull();
});

it("shares sales by another rule without a change of the total", async () => {
  show(<AttributionScreen />);
  const total = () => region("Sales by source").getByText(/All ticket sales/).textContent;
  const before = total();
  await click("Equal parts");
  expect(total()).toBe(before);
  expect(region("Sales by source").getByText("Painted street, Lisbon")).toBeTruthy();
});

it("writes a decision with a reason", async () => {
  show(<AdsScreen />);
  await click(/^Decide ?about Painted street/);
  await press("Save");
  expect(dialog().getByRole("alert")).toBeTruthy();
  type("Why", "Best clicks");
  type("What we try next", "Same picture in Porto");
  fireEvent.change(dialog().getByLabelText("Until"), { target: { value: "2027-01-10" } });
  fireEvent.blur(dialog().getByLabelText("Until"));
  await press("Save");
  expect(saved<Marketing>("marketing").decisions.at(-1)).toMatchObject({ placementId: "p2", reason: "Best clicks" });
});

it("reviews a message and makes its list", async () => {
  params = "message=l2";
  show(<CampaignsScreen />);
  await press("Approve");
  expect(saved<Audience>("audience").messages.find((m) => m.id === "l2")!.review).toBe("approved");
  expect(dialog().getByRole("button", { name: "Make the send list" })).toBeTruthy();
});

it("tries a journey with somebody who buys", async () => {
  show(<JourneysScreen />);
  await click("Buys after a day");
  await waitFor(() => expect(screen.getByText("Bought a ticket, so no more reminders")).toBeTruthy());
});

it("answers a guest, and a new question goes to a person", async () => {
  show(<ServiceScreen />);
  await click("Jonas");
  fireEvent.change(region("Conversation").getByLabelText("Answer"), { target: { value: "We have asked Finance." } });
  await click("Save the answer");
  expect(saved<Service>("service").conversations[0].lines.at(-1)).toMatchObject({ from: "staff", text: "We have asked Finance." });
  fireEvent.change(region("Website chat").getByLabelText("Your question"), { target: { value: "Is there a step-free entrance?" } });
  await click("Ask");
  expect(region("Website chat").getByText(/I do not have a confirmed answer/)).toBeTruthy();
});

it("checks an article that is a copy", async () => {
  params = "view=coverage";
  show(<PressScreen />);
  await click(/^Yes/);
  expect(saved<Press>("press").coverage.every((c) => c.state === "ours")).toBe(true);
  expect(screen.getByText(/1 story in 2 publications/)).toBeTruthy();
});

it("hides amounts and changes from a role without them", () => {
  const allow = Object.fromEntries(FUNCTIONS.filter((f) => ["Attribution", "Promoter & creator links", "Ads & decisions"].includes(f.name)).map((f) => [grantKey("s2-e03", "role:creative", f, "read"), "allow" as const]));
  updateSettings({ grants: allow });
  show(<PromotersScreen />);
  fireEvent.change(screen.getByLabelText("Preview as role"), { target: { value: "creative" } });
  expect(document.body.textContent).not.toContain("€75");
  expect(screen.queryByRole("button", { name: "Add a promoter" })).toBeNull();
});

it("lists marketing steps in My Work", async () => {
  show(<MyWork />);
  fireEvent.change(screen.getByLabelText("Owner"), { target: { value: "" } });
  expect(region("From marketing").getAllByRole("link").map((l) => l.textContent)).toEqual(expect.arrayContaining(["Review a message", "Check if an article is about us", "Answer a guest", "Approve a commission"]));
});
