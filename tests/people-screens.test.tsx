import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CrewScreen } from "@/components/people/crew";
import { DirectoryScreen } from "@/components/people/directory";
import { OnboardingScreen } from "@/components/people/onboarding";
import { ProfileScreen } from "@/components/people/profile";
import { Frame } from "@/components/frame";
import { resetDensity } from "@/data/density";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import type { Case } from "@/data/cases";
import { resetCases } from "@/data/cases-store";
import type { Hiring } from "@/data/hiring";
import type { People } from "@/data/people";
import { resetPeople } from "@/data/people-store";

let search = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/crew", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search),
}));
beforeEach(() => {
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetCases();
  resetPeople();
});
afterEach(cleanup);
const show = (element: React.ReactNode) => render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>);
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(key)!) as T;
const as = (role: string) => userEvent.selectOptions(screen.getByLabelText("Preview as role"), role);
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);

it("changes a manager with the keyboard and refuses a circle", async () => {
  search = "person=production-lead";
  show(<DirectoryScreen />);
  await userEvent.selectOptions(screen.getByLabelText("Reports to"), "Local crew booker");
  expect(screen.getByRole("alert").textContent).toMatch(/circle/);
  await userEvent.selectOptions(screen.getByLabelText("Reports to"), "Creative lead");
  expect(saved<People>("fon-people-v1").find((p) => p.id === "production-lead")!.places[0].managerId).toBe("creative-lead");
});

it("renames a person in the chart", async () => {
  search = "person=illustrator";
  show(<DirectoryScreen />);
  const name = screen.getByLabelText("Name in the chart");
  await userEvent.clear(name);
  await userEvent.type(name, "Poster artist{Enter}");
  expect(screen.getByRole("heading", { name: "Poster artist" })).toBeTruthy();
});

it("shares contact details only after the person agrees", async () => {
  show(<ProfileScreen />);
  await userEvent.type(screen.getByLabelText("Work email"), "lead@example.com");
  const card = within(screen.getByLabelText("Your card"));
  expect(card.queryByText("Email")).toBeNull();
  await userEvent.click(screen.getByLabelText("Colleagues can email me"));
  expect(card.getByText("Email").getAttribute("href")).toBe("mailto:lead@example.com");
  await userEvent.click(screen.getByText("Save profile"));
  expect(saved<People>("fon-people-v1").find((p) => p.id === "creative-lead")!.email).toBe("lead@example.com");
});

it("hires from the candidate's answer and opens one case", async () => {
  search = "view=hiring&role=v2&application=a4";
  show(<CrewScreen />);
  await userEvent.click(screen.getByText("Show"));
  await userEvent.click(screen.getByText("Accept offer"));
  expect(screen.getByText("Open case C-008")).toBeTruthy();
  expect(saved<Case[]>("fon-cases-v1").filter((c) => c.party === "Leo Marsh")).toHaveLength(1);
  expect(screen.queryByText("Accept offer")).toBeNull();
});

it("refuses to select a third person for two places", async () => {
  search = "view=hiring&role=v2&application=a5";
  show(<CrewScreen />);
  await userEvent.click(screen.getByText("Shortlist"));
  await userEvent.click(screen.getByText("Select"));
  expect(screen.getByRole("alert").textContent).toMatch(/All 2 places are taken/);
});

it("does not put a review into the candidate's view", async () => {
  search = "view=hiring&role=v1&application=a2";
  show(<CrewScreen />);
  await userEvent.click(screen.getByText("Show"));
  const seen = within(screen.getByLabelText("What the candidate sees"));
  expect(seen.getAllByText("Interview").length).toBeGreaterThan(0);
  expect(seen.queryByText(/Strong line work/)).toBeNull();
});

it("puts a person on a shift, and says when they already work", async () => {
  show(<CrewScreen />);
  await userEvent.click(screen.getAllByText("Stage hand", { selector: "button" })[1]);
  await userEvent.selectOptions(modal().getByLabelText("Person"), "Ana Vale, Stage hand");
  await userEvent.click(modal().getByText("Save shift"));
  expect(saved<Hiring>("fon-hiring-v1").shifts[1].caseId).toBe("c5");
});

it("approves hours once", async () => {
  search = "view=hours";
  show(<CrewScreen />);
  await userEvent.click(screen.getByText("Enter hours"));
  await userEvent.click(modal().getByText("Send for approval"));
  await userEvent.click(screen.getByText("Approve"));
  expect(screen.getByText("Approved")).toBeTruthy();
  expect(screen.queryByText("Correct")).toBeNull();
});

it("shows each part of onboarding by itself", () => {
  show(<OnboardingScreen />);
  const row = within(screen.getByText("Ana Vale", { selector: "a" }).closest("tr")!);
  expect(row.getByLabelText("Contract: Open")).toBeTruthy();
  expect(row.getByLabelText("Badge: done")).toBeTruthy();
});

it("hides People from Creative, but not their own profile", async () => {
  const view = show(<CrewScreen />);
  await as("Creative");
  expect(screen.getByText("Your role cannot open this here.")).toBeTruthy();
  expect(screen.queryByText("Ana Vale")).toBeNull();
  view.unmount();
  show(<ProfileScreen />);
  await as("Creative");
  expect(screen.getByText("Your details")).toBeTruthy();
});

it("lists new applications in the owner's My Work", () => {
  show(<MyWork />);
  expect(within(screen.getByLabelText("From hiring")).getByText("1 new application to review")).toBeTruthy();
});

it("asks before a dragged card moves", async () => {
  show(<DirectoryScreen />);
  const card = (name: string) => screen.getByText(name, { selector: ".node b" }).closest(".node")!;
  const data: Record<string, string> = {};
  const dataTransfer = { setData: (k: string, v: string) => { data[k] = v; }, getData: (k: string) => data[k] ?? "", get types() { return Object.keys(data); } };
  fireEvent.dragStart(card("Illustrator"), { dataTransfer });
  // A prevented dragover is what lets the browser drop here.
  expect(fireEvent.dragOver(card("Finance lead"), { dataTransfer })).toBe(false);
  fireEvent.drop(card("Finance lead"), { dataTransfer });
  expect(screen.getByRole("status").textContent).toContain("Illustrator will report to Finance lead");
  await userEvent.click(screen.getByText("Move"));
  expect(saved<People>("fon-people-v1").find((p) => p.id === "illustrator")!.places[0].managerId).toBe("finance-lead");
});

it("lets everybody choose how much room the portal takes, on their own page", () => {
  show(<Frame><ProfileScreen /></Frame>);
  const look = () => document.documentElement.dataset.density, pick = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));
  expect([look(), (screen.getByRole("radio", { name: /^Compact/ }) as HTMLInputElement).checked]).toEqual([undefined, true]);
  pick(/^Expanded/);
  expect([look(), localStorage.getItem("fon-density-v1")]).toEqual(["expanded", '"expanded"']);
  pick(/^Compact/);
  expect(look()).toBeUndefined();
  // Pages without the portal around them keep their own look.
  pick(/^Expanded/); cleanup();
  expect(look()).toBeUndefined();
  act(resetDensity);
});
