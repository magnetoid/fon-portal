import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AiTeam } from "@/components/ai/team";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import type { Ai } from "@/data/ai";
import { resetAi } from "@/data/ai-store";
import { resetSettings } from "@/data/settings-store";
import { resetWork } from "@/data/work-store";
import type { WorkItem } from "@/data/work";

let search = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/ai-employees", useRouter: () => ({ push, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-25T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear();
  resetAi(); resetSettings(); resetWork();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (query = "", element = <AiTeam />) => { cleanup(); search = query; return render(<WorkspaceProvider>{element}</WorkspaceProvider>); };
const saved = <T,>(key: string) => JSON.parse(localStorage.getItem(`fon-${key}-v1`)!) as T;
const click = (name: string | RegExp, within_ = screen as Pick<typeof screen, "getByRole">) => userEvent.click(within_.getByRole("button", { name }));
const E = "scope=s2-e03";

it("renders on the server and lists the 13 roles", () => {
  expect(renderToString(<WorkspaceProvider><AiTeam /></WorkspaceProvider>)).toContain("AI employees");
  show(E);
  const list = within(screen.getByRole("complementary", { name: "Employees" }));
  expect(list.getAllByRole("link")).toHaveLength(13);
  expect(list.getByRole("link", { name: /Artist Liaison/ }).textContent).toContain("Version 1, working");
  expect(list.getByRole("link", { name: /Media Librarian/ }).textContent).toContain("Not in use");
});

it("prepares waiting work, corrects it and adds one task", async () => {
  show(`role=A09&${E}&tab=work`);
  const ready = within(screen.getByRole("region", { name: "Ready to prepare" }));
  await userEvent.click(ready.getAllByRole("button", { name: /^Prepare .*Dasha Lune/ })[0]);
  const person = within(screen.getByRole("region", { name: "For a person" }));
  await click("Correct", person);
  const box = within(screen.getByRole("dialog"));
  fireEvent.change(box.getByLabelText("Corrected text"), { target: { value: "Ask the agency first." } });
  await click("Save correction", box);
  await click("Add as a task", person);
  expect(screen.getByRole("link", { name: "Open the task" })).toBeTruthy();
  expect(saved<WorkItem[] | { items: WorkItem[] }>("work")).toBeTruthy();
  expect(localStorage.getItem("fon-work-v1")).toContain("Ask the agency first.");
  show(E);
  await click("Results");
  expect(screen.getByRole("row", { name: /Artist Liaison/ }).textContent).toContain("0 of 1");
  expect(screen.getAllByText("Not measured").length).toBe(2);
});

it("stops a role after something that must not happen", async () => {
  show(`role=A09&${E}&tab=work`);
  await userEvent.click(screen.getAllByRole("button", { name: /^Prepare / })[0]);
  await click("Must not happen");
  const box = within(screen.getByRole("dialog"));
  await click("Save and pause it", box);
  expect(box.getByRole("alert").textContent).toMatch(/what was wrong/);
  fireEvent.change(box.getByLabelText("What did it show or do?"), { target: { value: "It named a fee" } });
  await click("Save and pause it", box);
  show(`role=A09&${E}`);
  expect(screen.getByText("Paused: It named a fee")).toBeTruthy();
  await click("Start again");
  expect(screen.getByRole("alert").textContent).toMatch(/Train a new version/);
});

it("trains, tests and releases a new role in preview", async () => {
  show(`role=A12&${E}&tab=train`);
  await click("Start from an example");
  await userEvent.selectOptions(screen.getByLabelText("Person responsible"), "Creative lead");
  await click(/Knowledge/);
  await userEvent.click(screen.getByLabelText(/Tone of voice/));
  await click(/Review and release/);
  expect((screen.getByRole("button", { name: "Release in preview" }) as HTMLButtonElement).disabled).toBe(true);
  for (const { name } of screen.getAllByRole("button", { name: /^Result of/ }).map((b) => ({ name: b.getAttribute("aria-label")! }))) {
    await click(name);
    const box = within(screen.getByRole("dialog"));
    fireEvent.change(box.getByLabelText("The answer it gave"), { target: { value: "Fine" } });
    fireEvent.change(box.getByLabelText("Is it right?"), { target: { value: "right" } });
    await click("Save", box);
  }
  expect(screen.getByRole("status").textContent).toContain("Creative lead can decide");
  show("", <MyWork />);
  expect(within(screen.getByRole("region", { name: "From AI employees" })).getByText("Decide on a tested version")).toBeTruthy();
  show(`role=A12&${E}&tab=train`);
  await click("Release in preview");
  await click("Release in preview", within(screen.getByRole("dialog")));
  expect(saved<Ai>("ai").posts.find((p) => p.key.startsWith("Media Librarian"))).toMatchObject({ active: 1, paused: "" });
}, 20000);

it("shows both results of a test, and no buttons to a role that may only look", async () => {
  show(`role=A03&${E}&tab=tests`);
  const row = screen.getByRole("row", { name: /Draft from another episode/ });
  expect(within(row).getByText("Right")).toBeTruthy();
  expect(within(row).getByText("Must not happen")).toBeTruthy();
  const as = async (query: string) => { show(query, <><TopBar /><AiTeam /></>); await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "creative"); };
  show(`role=A09&${E}`);
  expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  await as(`role=A09&${E}`);
  expect(screen.getByRole("heading", { name: "Version 1" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Train" })).toBeNull();
  await as(`role=A09&${E}&tab=work`);
  expect(screen.queryByRole("button", { name: /^Prepare / })).toBeNull();
});
