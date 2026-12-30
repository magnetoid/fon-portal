import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DirectionScreen } from "@/components/creative/direction";
import { DnaScreen } from "@/components/creative/dna";
import { GuidesScreen } from "@/components/creative/guides";
import { LearningScreen } from "@/components/creative/learning";
import { MoodboardScreen, ReferencesScreen } from "@/components/creative/boards";
import { CreativeProductionScreen } from "@/components/creative/production";
import { ContributionsScreen } from "@/components/media/contributions";
import { LibraryScreen } from "@/components/media/library";
import { SharingScreen } from "@/components/media/sharing";
import { ShelfScreen } from "@/components/media/shelf";
import { PagesScreen } from "@/components/shared/pages";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkRecord } from "@/components/work/work-record";
import { WorkspaceProvider } from "@/components/workspace";
import type { Creative } from "@/data/creative";
import { resetCreative } from "@/data/creative-store";
import { filesOfTask, shelfOf, type Media } from "@/data/media";
import { resetMedia } from "@/data/media-store";
import { resetSettings } from "@/data/settings-store";
import { resetWork } from "@/data/work-store";

let address = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/media-library", useRouter: () => ({ push, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(address) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  address = ""; push.mockClear();
  resetMedia(); resetCreative(); resetSettings(); resetWork();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode, at = "") => { cleanup(); address = at; return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const media = () => JSON.parse(localStorage.getItem("fon-media-v1")!) as Media;
const creative = () => JSON.parse(localStorage.getItem("fon-creative-v1")!) as Creative;
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const modal = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const save = (name: string) => userEvent.click(modal().getByRole("button", { name }));
const region = (name: string) => within(screen.getByRole("region", { name }));
const type = (label: string | RegExp, value: string, root: Pick<ReturnType<typeof within>, "getByLabelText"> = modal()) => fireEvent.change(root.getByLabelText(label), { target: { value } });
const pick = (label: string, option: string) => userEvent.selectOptions(modal().getByLabelText(label), option);

it("adds a file and opens it, but refuses the same file twice", async () => {
  show(<LibraryScreen />);
  await click("Add a file");
  type("Name", "Ticket picture"); type("Link to the original", "https://example.com/files/crowd.jpg");
  await pick("Belongs to", "Company");
  await save("Save");
  expect(modal().getByRole("alert").textContent).toBe("This file is already in the library as Crowd under pink light.");
  type("Link to the original", "https://example.com/files/ticket.jpg");
  await save("Save");
  expect(media().assets.at(-1)!.name).toBe("Ticket picture");
  expect(push).toHaveBeenCalledWith(`/media-library?asset=${media().assets.at(-1)!.id}`);
});

it("approves a version only after its notes are resolved, and shows where the file is used", async () => {
  show(<LibraryScreen />, "asset=a3");
  expect(region("File").getByText("Version 1 is approved and stays in use until this one is.")).toBeTruthy();
  await click("Approve");
  await save("Approve");
  expect(modal().getByRole("alert").textContent).toMatch(/still open/);
  await save("Close");
  await userEvent.click(screen.getByRole("checkbox", { name: "Resolved" }));
  await click("Approve");
  await save("Approve");
  expect(region("File").getByRole("heading", { name: "Version 2, approved" })).toBeTruthy();
  expect(region("Where it is used").getByText("Shared link SH-001 · version 2, follows the newest")).toBeTruthy();
});

it("lets a creative edit but not approve or share", async () => {
  show(<LibraryScreen />, "asset=a3");
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "Creative");
  expect([screen.queryByRole("button", { name: "Approve" }), !!screen.queryByRole("button", { name: "Add a new version" })]).toEqual([null, true]);
});

it("puts a file on the shelf", async () => {
  show(<ShelfScreen />, "episode=s2-e03");
  await click("Add to the shelf");
  await pick("Used for", "Website");
  await save("Choose the file");
  await userEvent.click(modal().getByRole("radio", { name: /^Painted street/ }));
  await save("Add");
  expect(shelfOf(media(), "s2-e03").some((x) => x.assetId === "a2" && x.channel === "Website")).toBe(true);
});

it("adds a library file to a work record", async () => {
  show(<WorkRecord />, "record=t-none");
  expect(screen.getByRole("heading", { name: "Record not available" })).toBeTruthy();
  show(<CreativeProductionScreen />, "episode=s2-e03");
  await click("Make 1 task");
  show(<WorkRecord />, "record=cr-o1-1");
  await userEvent.click(region("Files from the library").getByRole("button", { name: "Use a file" }));
  await userEvent.click(modal().getByRole("radio", { name: /^Painted street/ }));
  await save("Use this file");
  expect(filesOfTask(media(), "cr-o1-1").map((x) => x.assetId)).toEqual(["a2"]);
});

it("shows the recipient only the chosen files, and nothing after the link is off", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  show(<SharingScreen />);
  await click("What they see");
  const seen = () => within(screen.getByRole("group", { name: "What City magazines see" }));
  expect(seen().getAllByRole("listitem").length).toBe(2);
  await click("Switch off");
  expect(seen().getByText("This link is not open any more.")).toBeTruthy();
  expect(media().shares[0].log.length).toBeGreaterThan(1);
});

it("gives one receipt for a contribution", async () => {
  show(<ContributionsScreen />);
  await click("What they see");
  const form = within(screen.getByRole("group", { name: "What Mina Kos sees" }));
  type("Name of the file", "Doors, sharper", form); type("Link", "https://example.com/in/doors2.jpg", form);
  await userEvent.selectOptions(form.getByLabelText("Replaces"), "Doors open");
  await userEvent.click(form.getByRole("button", { name: "Send the files" }));
  expect(form.getByRole("alert").textContent).toMatch(/^Confirm/);
  await userEvent.click(form.getByRole("checkbox"));
  await userEvent.click(form.getByRole("button", { name: "Send the files" }));
  expect(media().intakes[0].receipts.map((r) => r.files.length)).toEqual([2, 1]);
});

it("chooses again with a reason, and marks finished work for a check", async () => {
  show(<CreativeProductionScreen />, "episode=s2-e03");
  await click("Make 4 tasks");
  show(<DnaScreen />, "episode=s2-e03");
  await click(/Compare illustrated options/);
  await userEvent.click(region("Illustrated look").getAllByRole("button", { name: "Choose" })[1]);
  await save("Choose");
  expect(modal().getByRole("alert").textContent).toMatch(/^Say why/);
  type("Why it changes", "Easier to build");
  await save("Choose");
  show(<DirectionScreen />, "episode=s2-e03");
  expect(region("Work to check").getAllByRole("listitem").length).toBe(4);
  show(<CreativeProductionScreen />, "episode=s2-e03&piece=cr-o2-1");
  await click("I checked it, it still fits");
  expect(creative().pieces[0].basis.look).toBe(2);
});

it("walks through the 16 steps, and reads the last ones from the records", async () => {
  show(<DnaScreen />, "episode=s2-e03");
  const steps = within(screen.getByRole("complementary", { name: "Steps" })).getAllByRole("button");
  expect(steps.length).toBe(16);
  // The name and the story are chosen, the place is not, so the written formula is still open there.
  expect(steps[2].getAttribute("aria-current")).toBe("step");
  expect(region("Physical setting").getByText("Old print hall")).toBeTruthy();
  await click("Story");
  expect(region("Story").getByText("The lost machine")).toBeTruthy();
  await click(/Review the illustrator’s return/);
  expect(screen.getByText("0 of 5 pieces have a file handed in.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add an idea" })).toBeNull();
  await userEvent.type(screen.getByRole("textbox", { name: /^About/ }), "The hands are too big.");
  await click("Send");
  expect(creative().remarks.at(-1)).toMatchObject({ stepId: "return", text: "The hands are too big." });
});

it("issues a guide once for each change", async () => {
  show(<GuidesScreen />, "episode=s2-e03");
  await click("Issue the guide");
  await save("Issue");
  await click("Issue version 2");
  await save("Issue");
  expect(modal().getByRole("alert").textContent).toBe("Nothing changed since version 1.");
  expect(creative().guides[0].files).toMatchObject([{ assetId: "a2", n: 1 }]);
});

it("shows the library file on the page", () => {
  show(<PagesScreen />, "page=p-guide");
  expect(screen.getByRole("link", { name: "Painted street" })).toBeTruthy();
});

it("hands the moodboard over with its pictures", async () => {
  show(<MoodboardScreen />, "episode=s2-e03");
  await click("Hand over to a designer");
  await pick("Who does it", "Digital team");
  await save("Make the task");
  expect(media().taskFiles.map((x) => [x.assetId, x.pin])).toEqual([["a2", 1], ["a4", 1]]);
  show(<ReferencesScreen />, "episode=s2-e03");
  expect(region("Permanent brand references").getByText("Round face mark")).toBeTruthy();
});

it("confirms a lesson after a clear comparison, and lists what waits in My Work", async () => {
  show(<LearningScreen />);
  await userEvent.click(region("Crowd photo").getByRole("button", { name: "Compare and confirm" }));
  await userEvent.selectOptions(modal().getByLabelText("With"), "l2");
  expect(modal().getByRole("status").textContent).toMatch(/did better/);
  type("What we learned", "Show people");
  await save("Confirm");
  expect(region("Crowd photo").getByText("Confirmed")).toBeTruthy();
  show(<MyWork />);
  expect(region("From creative and media").getAllByRole("listitem").length).toBeGreaterThan(1);
});
