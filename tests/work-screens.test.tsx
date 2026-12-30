import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyWork } from "@/components/work/my-work";
import { ProjectsTasks } from "@/components/work/projects-tasks";
import { WorkRecord } from "@/components/work/work-record";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { signInAs } from "@/data/me";
import { createItem } from "@/data/work";
import { getWork, resetWork, setWork } from "@/data/work-store";

let search = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/my-work", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(search),
}));

beforeEach(() => {
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetWork();
});
afterEach(() => { cleanup(); signInAs(null); });

const show = (screenElement: React.ReactNode) => render(<WorkspaceProvider><TopBar />{screenElement}</WorkspaceProvider>);
const region = (name: string) => within(screen.getByRole("region", { name }));

describe("My Work", () => {
  it("shows a task's details, and drops it when someone else takes it", async () => {
    show(<MyWork />);
    await userEvent.click(region("Waiting on me").getByRole("button", { name: /Approve the artist announcement/ }));
    const details = within(screen.getByRole("complementary", { name: "Assignment details" }));
    await userEvent.selectOptions(details.getByLabelText("Owner"), "Finance lead");
    expect(screen.queryByText("Approve the artist announcement")).toBeNull();
    expect(details.getByText(/Select an assignment/)).toBeTruthy();
  });
  it("puts the task list before what waits in other modules, and counts that", () => {
    show(<MyWork />);
    const list = screen.getByRole("region", { name: "Waiting on me" });
    const others = screen.getByRole("region", { name: "Also waiting" });
    expect(list.compareDocumentPosition(others) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const link = screen.getByRole("link", { name: /in other parts of the portal/ });
    expect(link.getAttribute("href")).toBe(`#${others.id}`);
    expect(link.textContent).toMatch(new RegExp(`^${within(others).getAllByRole("listitem").length} `));
  });
  it("remembers the opened task for Company Home", () => {
    search = "record=identity-1";
    show(<WorkRecord />);
    expect(JSON.parse(localStorage.getItem("fon-last-v1")!).record).toEqual({ kind: "work", id: "identity-1" });
  });
  it("follows the episode picker", async () => {
    show(<MyWork />);
    await userEvent.selectOptions(screen.getByLabelText("Episode"), "Lis Be Freaks");
    expect(screen.queryByText("Approve the artist announcement")).toBeNull();
    expect(screen.getByText("Complete the six DNA fields")).toBeTruthy();
  });
});

describe("record", () => {
  it("saves a title on Enter, and Escape restores it", async () => {
    search = "record=identity";
    show(<><ProjectsTasks /><WorkRecord /></>);
    const title = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
    await userEvent.type(title, " two{Escape}");
    expect(title.value).toBe("Episode identity");
    await userEvent.type(title, " two{Enter}");
    expect(region("In progress").getByRole("link", { name: "Episode identity two" })).toBeTruthy();
  });
  it("refuses an empty title", async () => {
    search = "record=identity";
    show(<WorkRecord />);
    await userEvent.clear(screen.getByRole("textbox", { name: "Title" }));
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("alert").textContent).toBe("Enter a title.");
  });
  it("counts a finished task in its project", async () => {
    search = "record=identity-1";
    const view = show(<WorkRecord />);
    await userEvent.selectOptions(screen.getByLabelText("Status"), "Done");
    view.unmount();
    search = "record=identity";
    show(<WorkRecord />);
    expect(screen.getByText("1 of 3 done")).toBeTruthy();
  });
  it("reveals nothing for an unknown record", () => {
    search = "record=nope";
    show(<WorkRecord />);
    expect(screen.getByRole("heading", { name: "Record not available" })).toBeTruthy();
  });
});

describe("Projects & Tasks", () => {
  it("adds a project in the picked episode", async () => {
    show(<ProjectsTasks />);
    await userEvent.selectOptions(screen.getByLabelText("Episode"), "Club Takeover");
    await userEvent.click(screen.getByRole("button", { name: "New project" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Title" }), "Lighting plan");
    await userEvent.click(screen.getByRole("button", { name: "Save project" }));
    expect(region("Backlog").getByRole("link", { name: "Lighting plan" })).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText("Episode"), "Lis Be Freaks");
    expect(screen.queryByText("Lighting plan")).toBeNull();
  });
  it("offers a way out when nothing matches", async () => {
    show(<ProjectsTasks />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Find work" }), "zebra");
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByRole("link", { name: "Episode identity" })).toBeTruthy();
  });
  it("picks up a change made in another tab", () => {
    show(<ProjectsTasks />);
    localStorage.setItem("fon-work-v1", "[]");
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: "fon-work-v1" })); });
    expect(screen.queryByRole("link", { name: "Episode identity" })).toBeNull();
  });
});

it("lets somebody who may not change a task read it and comment on it", async () => {
  signInAs({ id: "ana", name: "Ana", title: "", isAdmin: false, events: [{ id: "s2-e03", name: "Lis Be Freaks", role: "creative" }], colleagues: [] });
  setWork([...getWork(), createItem("theirs", { type: "task", title: "Call the venue", scope: "s2-e03", creatorId: "ben" })]);
  search = "record=theirs";
  render(<WorkRecord />);
  expect(screen.getByText(/Only its owner, the person who made it/)).toBeTruthy();
  for (const name of ["Title", "Status", "Owner", "Due date", "Brief", "Document link"]) expect(screen.getByLabelText<HTMLInputElement>(name).matches(":disabled"), name).toBe(true);
  await userEvent.type(screen.getByLabelText("Write a comment"), "Shall I help?");
  await userEvent.click(screen.getByRole("button", { name: "Post comment" }));
  expect(screen.getByText("Shall I help?")).toBeTruthy();
});
