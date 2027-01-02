import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccessScreen } from "@/components/portal/access-screen";
import { PortalScreen } from "@/components/portal/portal-screen";
import { ReadinessScreen } from "@/components/production/readiness";
import { SideMenu } from "@/components/side-menu";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { resetArtists } from "@/data/artists-store";
import type { Case } from "@/data/cases";
import { resetCases } from "@/data/cases-store";
import { addProof, checkProof, type Commercial } from "@/data/commercial";
import { changeCommercial, resetCommercial } from "@/data/commercial-store";
import type { Hiring } from "@/data/hiring";
import { resetPeople } from "@/data/people-store";
import type { Portal } from "@/data/portal";
import { resetPortal } from "@/data/portal-store";

let search = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/portal", useRouter: () => ({ push, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  search = "";
  push.mockClear();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear();
  resetPortal(); resetCases(); resetPeople(); resetArtists(); resetCommercial();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode) => { cleanup(); return render(<WorkspaceProvider><SideMenu /><TopBar />{element}</WorkspaceProvider>); };
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(`fon-${key}-v1`)!) as T;
const role = (name: string) => userEvent.selectOptions(screen.getByLabelText("Preview as role"), name);
const region = (name: string) => within(screen.getByRole("region", { name }));
const dialog = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const type = (label: string | RegExp, value: string) => fireEvent.change(dialog().getByLabelText(label), { target: { value } });

it("renders on the server, where nobody has chosen a person yet", () => {
  expect(renderToString(<WorkspaceProvider><AccessScreen /></WorkspaceProvider>)).toContain("Outside access");
  expect(renderToString(<WorkspaceProvider><PortalScreen /></WorkspaceProvider>)).toContain("Choose whose portal");
});

it("opens a page for every outside role, without the staff menu or search", async () => {
  show(<PortalScreen />);
  for (const [name, title] of [["Local Hero", "Casa do Cais"], ["Candidate", "Site crew"], ["Vendor", "Riverside Sound Hire"], ["Artist / Agent", "Nova Prado"], ["Partner", "Harbour Arts Collective"], ["Sponsor", "Sunny Drinks"]]) {
    await role(name);
    expect(push).toHaveBeenLastCalledWith("/portal");
    if (name !== "Candidate") expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(screen.getByRole("region", { name: "Next for you" })).toBeTruthy();
    expect(screen.queryByText("Projects & Tasks")).toBeNull();
    expect(screen.queryByRole("button", { name: /Search workspace/ })).toBeNull();
    expect(screen.queryByLabelText("Episode")).toBeNull();
  }
});

it("refuses the link of another person in the same words as a link that does not exist", async () => {
  search = "open=e1";
  show(<PortalScreen />);
  await role("Vendor");
  const text = screen.getByRole("heading", { name: "You do not have access to this" }).parentElement!.textContent;
  expect(document.body.textContent).not.toContain("Casa do Cais");
  search = "open=e999";
  show(<PortalScreen />);
  await role("Vendor");
  expect(screen.getByRole("heading", { name: "You do not have access to this" }).parentElement!.textContent).toBe(text);
});

it("sends the corrected plan from the Local Hero into the same case", async () => {
  show(<PortalScreen />);
  await role("Local Hero");
  await userEvent.type(region("Files and messages").getByLabelText("Send the corrected version"), "Turning point marked");
  await userEvent.click(region("Files and messages").getAllByRole("button", { name: "Send" })[0]);
  const plan = saved<Case[]>("cases").find((c) => c.id === "c6")!.items[2];
  expect(plan.revisions).toHaveLength(3);
  expect(plan.revisions.at(-1)!.by).toBe("party");
  expect(region("Next for you").queryByText("Correct: Venue and access plan")).toBeNull();
});

it("records the sponsor's answer as theirs", async () => {
  show(<PortalScreen />);
  await role("Sponsor");
  // The last proof was sent back, so the sponsor waits for a new one.
  expect(region("What you get").queryByRole("button", { name: "Accept" })).toBeNull();
  changeCommercial((s, act) => addProof(s, "o1", "b3", "https://example.com/second-post", act));
  changeCommercial((s, act) => checkProof(s, "o1", "b3", 2, act));
  await userEvent.click(await region("What you get").findByRole("button", { name: "Accept" }));
  const o = saved<Commercial>("commercial").opportunities.find((x) => x.id === "o1")!;
  expect(o.deal!.benefits.find((b) => b.id === "b3")!.proofs.at(-1)!.answer).toBe("accepted");
  expect(o.notes.at(-1)).toMatchObject({ by: "party", text: expect.stringContaining("The sponsor accepted") });
});

it("keeps a half-written application and sends it once", async () => {
  show(<PortalScreen />);
  await role("Candidate");
  const jobs = () => region("Other open roles");
  fireEvent.change(jobs().getAllByLabelText("When can you work?")[0], { target: { value: "All week" } });
  show(<PortalScreen />);
  await role("Candidate");
  expect((jobs().getAllByLabelText("When can you work?")[0] as HTMLInputElement).value).toBe("All week");
  const before = saved<Hiring>("hiring")?.applications.length;
  const [job] = jobs().getAllByRole("group");
  for (const box of within(job).getAllByRole("textbox")) if (!(box as HTMLInputElement).value && !/Portfolio|CV/.test((box as HTMLInputElement).labels![0].textContent!)) fireEvent.change(box, { target: { value: "Yes" } });
  const link = "https://files.example/my-cv.pdf";
  fireEvent.change(within(job).getByLabelText("CV"), { target: { value: link } });
  await userEvent.click(within(job).getByRole("button", { name: "Send the application" }));
  const h = saved<Hiring>("hiring");
  if (before) expect(h.applications).toHaveLength(before + 1);
  expect(h.applications.at(-1)!.cv).toBe(link);
  const p = saved<Portal>("portal");
  expect(p.drafts).toEqual([]);
  expect(p.accesses.at(-1)).toMatchObject({ role: "candidate", ref: h.applications.at(-1)!.id });
  expect(screen.getByRole("navigation", { name: "My events" })).toBeTruthy();
});

it("confirms the arrival instructions, and staff see it", async () => {
  show(<PortalScreen />);
  await role("Vendor");
  await userEvent.selectOptions(screen.getByLabelText("Preview as"), "Paper Tide Print");
  await userEvent.click(screen.getByRole("button", { name: "I have read the arrival instructions" }));
  expect(screen.getByText(/You confirmed this on/)).toBeTruthy();
  show(<AccessScreen />);
  expect(region("Arrival, Lis Be Freaks").getAllByText("Confirmed")).toHaveLength(2);
});

it("invites a person, who accepts, and ends the access again", async () => {
  show(<AccessScreen />);
  await userEvent.click(screen.getByRole("button", { name: "Invite a person" }));
  await userEvent.selectOptions(dialog().getByLabelText("Episode"), "s2-e03");
  await userEvent.selectOptions(dialog().getByLabelText("Role"), "partner");
  await userEvent.selectOptions(dialog().getByLabelText("What they see"), "c1");
  type("Email", "second@example.com");
  type("Name", "Second person");
  await userEvent.click(dialog().getByRole("button", { name: "Create the invitation" }));
  const { id, contactId } = saved<Portal>("portal").accesses.at(-1)!;
  search = `open=${id}&invitation=1`;
  show(<PortalScreen />);
  await userEvent.click(screen.getByRole("button", { name: "Preview as Second person" }));
  expect(screen.queryByText("Files and messages")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Accept the invitation" }));
  expect(screen.getByRole("region", { name: "Files and messages" })).toBeTruthy();
  show(<AccessScreen />);
  const row = within(screen.getByRole("row", { name: /Second person/ }));
  await userEvent.click(row.getByRole("button", { name: "End access" }));
  await userEvent.click(dialog().getByRole("button", { name: "End access" }));
  expect(dialog().getByRole("alert").textContent).toBe("Say why it ends.");
  type("Why it ends", "Left the company");
  await userEvent.click(dialog().getByRole("button", { name: "End access" }));
  expect(screen.queryByRole("row", { name: /Second person/ })).toBeNull();
  expect(saved<Portal>("portal").accesses.find((a) => a.contactId === contactId)!.ended!.reason).toBe("Left the company");
});

it("shows the accepted plan of the Local Hero in Readiness", () => {
  show(<ReadinessScreen />);
  expect(region("From the Local Hero").getByText(/Version 1 is in force/)).toBeTruthy();
});
