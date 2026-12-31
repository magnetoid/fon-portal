import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuidesScreen } from "@/components/creative/guides";
import { CreativeProductionScreen } from "@/components/creative/production";
import { AdsScreen } from "@/components/marketing/ads";
import { AttributionScreen } from "@/components/marketing/attribution";
import { CampaignsScreen } from "@/components/marketing/campaigns";
import { PressScreen } from "@/components/marketing/press";
import { LibraryScreen } from "@/components/media/library";
import { TopBar } from "@/components/top-bar";
import { WebsiteCms } from "@/components/website/cms";
import { WorkspaceProvider } from "@/components/workspace";
import type { Audience } from "@/data/audience";
import type { Creative, Guide } from "@/data/creative";
import { changeCreative, resetCreative } from "@/data/creative-store";
import { resetMarketing } from "@/data/marketing-store";
import type { Media } from "@/data/media";
import { resetMedia } from "@/data/media-store";
import type { Press } from "@/data/press";
import { resetSettings } from "@/data/settings-store";
import type { Website } from "@/data/website";
import { resetWebsite } from "@/data/website-store";
import { resetWork } from "@/data/work-store";

let address = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(address) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear();
  resetMedia(); resetCreative(); resetSettings(); resetWork(); resetMarketing(); resetWebsite();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode, at = "") => { cleanup(); address = at; return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(`fon-${key}-v1`)!) as T;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const save = (name: string | RegExp = "Save") => userEvent.click(modal().getByRole("button", { name }));
const region = (name: string | RegExp) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(modal().getByLabelText(label), { target: { value } });

it("moves several chosen files at once, and shows them as a list", async () => {
  show(<LibraryScreen />);
  await userEvent.click(screen.getByRole("checkbox", { name: "Choose Round face mark" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Choose Painted street" }));
  const chosen = within(screen.getByRole("group", { name: "Chosen files" }));
  await userEvent.click(chosen.getByRole("button", { name: /Move to a folder/ }));
  await userEvent.selectOptions(modal().getByLabelText("To the folder"), "f4");
  await save("Move");
  expect(saved<Media>("media").assets.filter((a) => ["a1", "a2"].includes(a.id)).map((a) => a.folderId)).toEqual(["f4", "f4"]);
  await click("List");
  expect(region("Files").getAllByRole("row").length).toBeGreaterThan(3);
});

it("shows creative work on a timeline", async () => {
  show(<CreativeProductionScreen />);
  await click("Timeline");
  expect(screen.getByRole("button", { name: "Timeline" }).getAttribute("aria-pressed")).toBe("true");
});

it("shows ads by channel and the rules side by side", async () => {
  show(<AdsScreen />);
  await click("By channel");
  expect(screen.getAllByText("Google").length).toBeGreaterThan(0);
  show(<AttributionScreen />);
  expect(region("The rules side by side").getAllByRole("columnheader").length).toBeGreaterThan(3);
});

it("writes down what a message did", async () => {
  show(<CampaignsScreen />, "message=l1");
  await userEvent.click(screen.getAllByRole("button", { name: /Write down the results/ })[0]);
  type("Where the figures come from", "Sample sender"); type("Arrived", "500");
  await save();
  expect(modal().getByText(/The list had only/)).toBeTruthy();
  type("Arrived", "1");
  await save();
  expect(saved<Audience>("audience").runs[0].results).toMatchObject({ source: "Sample sender", arrived: 1, opened: null });
});

it("prepares the coverage report from checked articles", async () => {
  show(<PressScreen />, "view=coverage");
  const tab = screen.queryByRole("button", { name: /Coverage/ });
  if (tab) await userEvent.click(tab);
  const report = region("Coverage report");
  expect(report.getByText("Sample City Weekly")).toBeTruthy();
  expect(report.queryByText("Night Notes")).toBeNull();
  expect(report.getByText(/1 article still waits for a check/)).toBeTruthy();
});

it("shows writers only an approved example of our voice", async () => {
  show(<PressScreen />);
  await click("Add an example");
  type("Name of the example", "Opening"); type("Text in English", "One door is lit.");
  await save();
  expect(saved<Press>("press").voice![0].approved).toBeNull();
  await click(/^Approve ?Opening/);
  expect(saved<Press>("press").voice![0].approved).toBeTruthy();
});

it("adds a fact to an answer, and compares two versions", async () => {
  show(<WebsiteCms />);
  await click(/^Edit ?Harbour Night/);
  await userEvent.selectOptions(modal().getByLabelText("Add a fact of this page to answer 1"), "doors");
  expect(modal().getByText(/Visitors read: .*18:00/)).toBeTruthy();
  await save("Save the draft");
  expect(saved<Website>("website").events.find((d) => d.draft.name === "Harbour Night")!.draft.faq[0].a).toContain("{doors}");
  await click(/^History ?of Harbour Night/);
  await userEvent.selectOptions(modal().getByLabelText("Older"), "1");
  await userEvent.selectOptions(modal().getByLabelText("Newer"), "2");
  expect(modal().getByRole("region", { name: "Differences" }).textContent).toContain("19:30");
});

it("edits a recording and asks for a new check", async () => {
  show(<WebsiteCms />, "view=archive");
  await userEvent.click(region("Recordings").getAllByRole("button", { name: /^Edit ?the recording of Mira Tal/ })[0]);
  type("Link to the recording", "https://example.com/watch/other");
  await save();
  expect(saved<Website>("website").recordings[0].verified).toBeNull();
});

it("opens an issued guide as it went out, without who approved it", async () => {
  const guide: Guide = { id: "g1", pageId: "p-guide", title: "Poster guide", n: 1, note: "Secret remark", scope: "s2-e03", print: "ab12", files: [], blocks: [{ id: "b1", type: "heading", text: "Colours" }, { id: "b2", type: "text", text: "Use the warm yellow." }], by: "creative-lead", at: "2026-12-20T10:00:00.000Z" };
  changeCreative((s: Creative) => ({ ...s, guides: [guide] }));
  show(<GuidesScreen />, "episode=s2-e03");
  await click(/Read or print/);
  expect(modal().getByText("Use the warm yellow.")).toBeTruthy();
  expect(modal().queryByText("Secret remark")).toBeNull();
  expect(modal().getByRole("button", { name: /Print/ })).toBeTruthy();
});
