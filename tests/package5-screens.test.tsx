import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AiTeam } from "@/components/ai/team";
import { OutsidePreview } from "@/components/cases/outside-preview";
import { CreativeProductionScreen } from "@/components/creative/production";
import { RoleGuides } from "@/components/guides/role-guides";
import { PerformanceScreen } from "@/components/marketing/performance";
import { ProductsScreen } from "@/components/merchandise/products";
import { StockScreen } from "@/components/merchandise/stock";
import { CrewScreen } from "@/components/people/crew";
import { DirectoryScreen } from "@/components/people/directory";
import { PurchasesScreen } from "@/components/purchases/purchases";
import { SettingsScreen } from "@/components/settings/settings-screen";
import { Sheet } from "@/components/setup/documents-view";
import { SetupScreen } from "@/components/setup/setup-screen";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { resetAi } from "@/data/ai-store";
import { itemState, outsideView, PARTY, submit, type Case } from "@/data/cases";
import { changeCase, resetCases, useAllCases } from "@/data/cases-store";
import type { Hiring } from "@/data/hiring";
import { resetMedia } from "@/data/media-store";
import type { Merchandise } from "@/data/merchandise";
import { resetMerchandise } from "@/data/merchandise-store";
import { resetPeople } from "@/data/people-store";
import type { Settings } from "@/data/settings";
import { resetSettings } from "@/data/settings-store";
import { SAMPLE_SETUP, type Setup } from "@/data/setup";
import { resetSetup } from "@/data/setup-store";
import { SCALES } from "@/data/catalogue";
import { resetWork } from "@/data/work-store";

let address = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(address) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear();
  resetCases(); resetPeople(); resetSetup(); resetWork(); resetMedia(); resetMerchandise(); resetAi(); resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode, at = "") => { cleanup(); address = at; return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(`fon-${key}-v1`)!) as T;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const region = (name: string | RegExp) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(modal().getByLabelText(label), { target: { value } });

it.each([["creative", <CreativeProductionScreen key="a" />], ["marketing", <PerformanceScreen key="b" />], ["merchandise", <StockScreen key="c" />], ["people", <DirectoryScreen key="d" />], ["purchases", <PurchasesScreen key="e" />]])("shows what waits on the first page of %s", (_name, element) => {
  show(element);
  const box = region("What waits here");
  const links = box.queryAllByRole("link").filter((x) => x.closest("li"));
  expect(box.getByText(links.length ? new RegExp(`^${links.length} steps?, (none|\\d+) for you\\.$`) : "Nothing waits right now.")).toBeTruthy();
  for (const x of links) expect(x.getAttribute("href")).toMatch(/^\//);
});

function Live() { const c = useAllCases().find((x) => x.items.some((i) => i.side === "them" && itemState(i) === "accepted" && !x.outcome))!; return <OutsidePreview c={c} />; }
it("lets somebody outside replace an accepted version, and writes one message", async () => {
  show(<Live />);
  const before = saved<Settings>("settings").messages.length;
  const form = screen.getAllByLabelText("What changed")[0].closest("form")!;
  fireEvent.change(within(form).getByLabelText("What changed"), { target: { value: "New flight" } });
  await userEvent.click(within(form).getByRole("button", { name: "Send" }));
  expect(screen.getByText(/stays valid until FoN accepts the new one/)).toBeTruthy();
  const changed = saved<Case[]>("cases").find((c) => c.items.some((i) => i.revisions.at(-1)?.text === "New flight"))!;
  expect(outsideView(changed).items.find((i) => i.revisions.at(-1)?.text === "New flight")?.state).toBe("submitted");
  expect(saved<Settings>("settings").messages.length).toBe(before + 1);
});

it("tries a blocked message again with the sender of today", async () => {
  const c = saved<Case[]>("cases").find((x) => x.typeId === "partner")!;
  const item = c.items.find((i) => i.title === "Announcement text")!;
  expect(changeCase(c.id, (x, act) => submit(x, item.id, item.revisions.length, { text: "Second try", link: "" }, act), PARTY)).toBe("");
  show(<SettingsScreen />, "view=outbox");
  await click("Simulate due messages");
  expect(screen.getByText(/No sender address was set/)).toBeTruthy();
  show(<SettingsScreen />, "view=workspace");
  fireEvent.change(screen.getByLabelText("Default sender address"), { target: { value: "hello@example.com" } });
  await click(/^Save/);
  show(<SettingsScreen />, "view=outbox");
  await click(/^Try again/);
  expect(screen.getByText("1 earlier attempt")).toBeTruthy();
  await click("Simulate due messages");
  expect(saved<Settings>("settings").messages.at(-1)).toMatchObject({ outcome: "Simulated", sender: "hello@example.com" });
  show(<SettingsScreen />, "view=history");
  expect(screen.getByText("Sender: nothing → hello@example.com")).toBeTruthy();
});

it("keeps a fuller record of an integration", async () => {
  show(<SettingsScreen />, "view=integrations");
  await click("Configure Gmail");
  type("Live account", "events-live");
  type("Where the live secret is kept", "a real password");
  await userEvent.click(modal().getByRole("button", { name: "Save configuration" }));
  expect(modal().getByRole("alert").textContent).toMatch(/Never paste the secret itself/);
  type("Where the live secret is kept", "vault/gmail/live");
  await userEvent.click(modal().getByRole("button", { name: "Save configuration" }));
  expect(Object.values(saved<Settings>("settings").connections)[0]).toMatchObject({ liveAccount: "events-live", liveSecretRef: "vault/gmail/live" });
});

it("reviews a new work list before it counts, and brings an earlier one back", async () => {
  show(<SetupScreen />, "view=scope");
  const active = () => saved<Setup>("setup").episodes.find((e) => e.status === "active" && !e.illustrative)!;
  const before = SAMPLE_SETUP.episodes.find((e) => e.status === "active" && !e.illustrative)!.scope;
  await click(SCALES[0].label);
  expect(region("Review the changes").getByText(/^\d+ added/)).toBeTruthy();
  expect(JSON.stringify(localStorage.getItem("fon-setup-v1"))).not.toContain("scopeVersions");
  await click("Save as version 2");
  expect(active().scope.length).toBeGreaterThan(0);
  await click("Compare with version 1");
  await click("Save as version 3");
  expect(active().scope).toEqual(before);
  expect(active().scopeVersions?.map((v) => v.n)).toEqual([1, 2, 3]);
});

it("puts a logo and lines to sign on paper, and keeps earlier wording", async () => {
  render(<Sheet stationery={{ ...SAMPLE_SETUP.stationery, logo: "data:image/png;base64,AAAA" }} body="Text" signers={["For {{company}}"]} values={{ company: "FoN" }} />);
  expect(document.querySelector(".sheet-logo")?.getAttribute("src")).toMatch(/^data:image/);
  expect(screen.getByText(/For FoN/)).toBeTruthy();
  show(<SetupScreen />, "view=documents");
  await click("Edit NDA outline");
  type("Text", "New wording");
  type(/^Lines to sign/, "For {{company}}\nFor {{recipient}}");
  await userEvent.click(modal().getByRole("button", { name: "Save template" }));
  await click("Edit NDA outline");
  await userEvent.click(modal().getByRole("button", { name: "Use the text of version 1", hidden: true }));
  expect((modal().getByLabelText("Text") as HTMLTextAreaElement).value).toContain("Both sides keep");
  expect(saved<Setup>("setup").templates.find((t) => t.name === "NDA outline")!.signers).toHaveLength(2);
});

it("ties a product to one approved version of a file", async () => {
  show(<ProductsScreen />);
  await userEvent.click(screen.getAllByRole("button", { name: /^Approved artwork for/ })[0]);
  await userEvent.click(modal().getByRole("radio", { name: /Round face mark/ }));
  await userEvent.click(modal().getByRole("button", { name: "Use this file" }));
  const p = saved<Merchandise>("merchandise").products.find((x) => x.art)!;
  expect(p.art!.assetId).toBe("a1");
  expect(p.art!.pin).toBeGreaterThan(0);
  expect(screen.getByText(new RegExp(`Version ${p.art!.pin}, kept`))).toBeTruthy();
});

it("makes a test from a correction", async () => {
  show(<AiTeam />, "role=A09&scope=s2-e03&tab=work");
  await userEvent.click(region("Ready to prepare").getAllByRole("button", { name: /^Prepare / })[0]);
  await click("Correct");
  type("Corrected text", "Ask the agency first.");
  await userEvent.click(modal().getByRole("button", { name: "Save correction" }));
  await userEvent.click(screen.getAllByRole("button", { name: /^Make a test of/ })[0]);
  expect((modal().getByLabelText("Right answer") as HTMLTextAreaElement).value).toBe("Ask the agency first.");
  await userEvent.click(modal().getByRole("button", { name: "Add the test" }));
  expect(screen.getByRole("link", { name: "tests of the next version" })).toBeTruthy();
});

it("sends the candidate a message they can read", async () => {
  const a = saved<Hiring>("hiring").applications.find((x) => x.stage === "received")!;
  show(<CrewScreen />, `view=hiring&role=${a.vacancyId}&application=${a.id}`);
  const box = region("Messages with the candidate");
  await userEvent.type(box.getByLabelText("Message to the candidate"), "Thank you");
  await userEvent.click(box.getByRole("button", { name: "Send message" }));
  await userEvent.click(region("What the candidate sees").getByRole("button", { name: "Show" }));
  expect(region("What the candidate sees").getByText("Thank you")).toBeTruthy();
  expect(region("What the candidate sees").getByRole("list", { name: "How far your application is" }).textContent).toContain("Received, now");
});

it("explains only what a role can open", async () => {
  show(<RoleGuides />);
  expect(region("For administrators").getAllByRole("listitem").length).toBeGreaterThan(3);
  await userEvent.selectOptions(screen.getByLabelText("Guide for"), "Vendor");
  expect(region("Your portal").getByText(/send your quote/)).toBeTruthy();
  expect(screen.queryByRole("region", { name: "For administrators" })).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "Creative");
  expect(screen.queryByLabelText("Guide for")).toBeNull();
  expect(screen.queryByRole("region", { name: "Finance" })).toBeNull();
  expect(region("Creative & Content").getByRole("link", { name: "Episode DNA" })).toBeTruthy();
});
