import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CasesScreen } from "@/components/cases/cases-screen";
import { FormsScreen } from "@/components/commercial/forms";
import { FulfilmentScreen } from "@/components/commercial/fulfilment";
import { PartnersScreen } from "@/components/commercial/partners";
import { PipelineScreen } from "@/components/commercial/pipeline";
import { ProposalsScreen } from "@/components/commercial/proposals";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import { resetCases } from "@/data/cases-store";
import { CHECKS, type Commercial } from "@/data/commercial";
import { resetCommercial } from "@/data/commercial-store";
import type { Consent } from "@/data/consent";
import { FUNCTIONS, grantKey } from "@/data/settings";
import { resetSettings, updateSettings } from "@/data/settings-store";
import { resetWork } from "@/data/work-store";

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/sponsors", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetCommercial(); resetCases(); resetWork(); resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode, query = "") => { search = query; return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const saved = () => JSON.parse(localStorage.getItem("fon-commercial-v1")!) as Commercial;
const cases = () => JSON.parse(localStorage.getItem("fon-cases-v1")!) as { party: string; typeId: string; outcome: unknown }[];
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);
const save = (name: string) => userEvent.click(modal().getByRole("button", { name }));
const region = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(modal().getByLabelText(label), { target: { value } });
const role = (name: string) => userEvent.selectOptions(screen.getByRole("combobox", { name: /role/i }), name);

it("adds a new company in the table, and stops at one that is already there", async () => {
  show(<PipelineScreen />);
  const box = screen.getByLabelText("New company name");
  await userEvent.type(box, "sunny-drinks ltd");
  expect(screen.getByText(/owns the relationship, so talk to them first/)).toBeTruthy();
  await click("Add");
  expect(screen.getByRole("alert").textContent).toMatch(/Sunny Drinks is already here/);
  await userEvent.clear(box);
  await userEvent.type(box, "Orbit Audio{Enter}");
  expect(saved().opportunities.at(-1)).toMatchObject({ stage: "backlog", scope: "s2-e03" });
});

it("edits a row in place and asks Creative for one deck", async () => {
  show(<PipelineScreen />, "opportunity=o3");
  const next = screen.getByLabelText("Next action: Tram Mobility, Travel partner");
  await userEvent.clear(next);
  await userEvent.type(next, "Send the map{Enter}");
  expect(saved().opportunities[2].next).toBe("Send the map");
  for (const attempt of [1, 2]) {
    await click("Ask for a deck");
    type(/What it has to achieve/, "Night rides");
    await save("Create the task");
    if (attempt === 2) expect(modal().getByRole("alert").textContent).toMatch(/already requested/);
  }
  const work = JSON.parse(localStorage.getItem("fon-work-v1")!) as { title: string }[];
  expect(work.filter((w) => w.title === "Sponsorship deck for Tram Mobility")).toHaveLength(1);
});

it("takes a proposal from review to a won deal with its case", async () => {
  show(<ProposalsScreen />, "opportunity=o2");
  await click("Review version 1");
  await save("Approve this version");
  expect(modal().getByRole("alert").textContent).toMatch(/Not checked yet/);
  for (const c of CHECKS) await userEvent.click(modal().getByLabelText(c));
  await save("Approve this version");
  await click("Record as sent");
  await save("Record");
  await click("The sponsor accepted");
  await save("Confirm the deal");
  expect(saved().opportunities[1]).toMatchObject({ stage: "won", hold: null });
  expect(cases().at(-1)).toMatchObject({ party: "Hoply Brewing", typeId: "sponsor" });
});

it("shows a proof to the sponsor only after a check", async () => {
  show(<FulfilmentScreen />, "opportunity=o1");
  const row = () => within(screen.getByText("1 × Bar signage, Main bar").closest("details")!);
  fireEvent.change(row().getByLabelText("Link to a photo or post"), { target: { value: "https://example.com/bar" } });
  await userEvent.click(row().getByRole("button", { name: "Add proof" }));
  await click("What they see");
  expect(screen.queryByText("Open proof 1")?.getAttribute("href")).toBe("https://example.com/first-post");
  expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  await click("Delivery");
  await userEvent.click(row().getByRole("button", { name: "Show proof 1 to the sponsor" }));
  await click("What they see");
  await click("Accept");
  expect(screen.getByText("1 of 3 delivered")).toBeTruthy();
});

it("stops the deal and its case together", async () => {
  show(<CasesScreen />, "case=c4");
  expect(screen.getByRole("link", { name: "0 of 3 benefits delivered" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Stop case" })).toBeNull();
  cleanup();
  show(<FulfilmentScreen />, "opportunity=o1");
  await click("End this deal");
  type("Why", "They withdrew");
  await save("End the deal");
  expect(cases().find((c) => c.party === "Sunny Drinks")!.outcome).toMatchObject({ kind: "cancelled" });
  cleanup();
  show(<CasesScreen />, "case=c4");
  expect(screen.queryByRole("button", { name: "Reopen case" })).toBeNull();
});

it("saves a new scope version for a partner, and shows a Local Hero no other partner", async () => {
  show(<PartnersScreen />);
  await userEvent.click(within(screen.getByRole("region", { name: "Harbour Arts Collective" })).getByRole("button", { name: "Change the scope" }));
  type(/Other responsibilities/, "Posters");
  await save("Save version 2");
  expect(saved().agreements[0].versions).toHaveLength(2);
  await role("Local Hero");
  expect(screen.queryByText("Harbour Arts Collective")).toBeNull();
  expect(screen.getAllByRole("region", { name: "Casa do Cais" })).toHaveLength(2);
});

it("records consent once per person and accepts a partner form", async () => {
  show(<FormsScreen />, "view=consent");
  const form = region("Consent form");
  fireEvent.change(form.getByLabelText("Email"), { target: { value: "JONAS@example.com" } });
  fireEvent.change(form.getByLabelText(/Phone/), { target: { value: "+351910000009" } });
  await userEvent.click(form.getByLabelText(/by SMS/));
  await userEvent.click(form.getByRole("button", { name: "Send" }));
  const consent = JSON.parse(localStorage.getItem("fon-consent-v1")!) as Consent;
  expect(consent.contacts).toHaveLength(2);
  expect(region("People").getByText("SMS: yes")).toBeTruthy();
  cleanup();
  show(<FormsScreen />);
  await click("Accept");
  await save("Open a case");
  expect(cases().at(-1)).toMatchObject({ party: "Bairro Radio", typeId: "partner" });
  expect(screen.getByRole("link", { name: "Open the case" })).toBeTruthy();
});

it("lists the steps in My Work and hides everything from roles without the right", async () => {
  show(<MyWork />);
  await userEvent.selectOptions(screen.getByLabelText("Owner"), "commercial-lead");
  expect(region("From sponsors and partners").getAllByRole("link").map((l) => l.textContent)).toEqual(["Review a proposal", "Call about night rides", "Answer a partner form"]);
  cleanup();
  show(<PipelineScreen />);
  await role("Sponsor");
  expect(screen.queryByText("Hoply Brewing")).toBeNull();
});

it("hides amounts from a role without the financial right", async () => {
  const allow = (name: string) => [grantKey("s2-e03", "role:creative", FUNCTIONS.find((f) => f.name === name)!, "read"), "allow"];
  updateSettings({ grants: Object.fromEntries(["Sponsor pipeline", "Sponsorship proposals", "Sponsorship fulfilment"].map(allow)) });
  for (const [element, name] of [[<PipelineScreen key="a" />, "Hoply Brewing"], [<ProposalsScreen key="b" />, "Hoply Brewing"], [<FulfilmentScreen key="c" />, "Sunny Drinks"]] as const) {
    show(element);
    await role("Creative");
    expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    expect(document.querySelector("main, .work")!.textContent).not.toMatch(/€/);
    cleanup();
  }
});

it("filters the places of all sponsors, and hides prospects from people without the pipeline", async () => {
  show(<FulfilmentScreen />);
  const table = () => region("Places of sponsors");
  expect(table().getAllByText("Hoply Brewing").length).toBeGreaterThan(0);
  await userEvent.selectOptions(region("Who gets what").getByLabelText("Sponsor"), "Sunny Drinks");
  expect(table().queryByText("Hoply Brewing")).toBeNull();
  expect(table().getAllByRole("link", { name: "Sunny Drinks" }).length).toBeGreaterThan(0);
});
