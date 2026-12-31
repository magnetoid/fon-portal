import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CalendarScreen } from "@/components/shared/calendar";
import { ChatScreen } from "@/components/shared/chat";
import { PagesScreen } from "@/components/shared/pages";
import { Workspaces } from "@/components/shared/workspaces";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { resetShared } from "@/data/shared-store";

let search = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(search),
}));

beforeEach(() => {
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetShared();
});
afterEach(cleanup);
const show = (element: React.ReactNode) => render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>);

it("opens a module with its department's tasks", () => {
  search = "module=Artists";
  show(<Workspaces />);
  expect(screen.getByRole("heading", { name: "Artists" })).toBeTruthy();
  expect(screen.getByText("Request technical riders")).toBeTruthy();
  expect(screen.queryByText("Brief the illustrator")).toBeNull();
});

it("falls back to the directory for a module that does not exist", () => {
  search = "module=Nope";
  show(<Workspaces />);
  expect(screen.getByRole("heading", { name: "Workspaces" })).toBeTruthy();
});

it("adds a milestone, and shows it only in its own episode", async () => {
  show(<CalendarScreen />);
  await userEvent.selectOptions(screen.getByLabelText("Episode"), "Club Takeover");
  await userEvent.click(screen.getByText("Add hold or milestone"));
  const dialog = within(document.querySelector<HTMLElement>("dialog.modal[open], dialog[open]")!);
  await userEvent.click(dialog.getByText("Save"));
  expect(dialog.getByRole("alert").textContent).toBe("Enter a title.");
  await userEvent.type(dialog.getByLabelText("Title"), "Sound check");
  await userEvent.click(dialog.getByText("Save"));
  expect(screen.getAllByText("Sound check").length).toBeGreaterThan(0);
  await userEvent.selectOptions(screen.getAllByLabelText("Episode")[0], "Lis Be Freaks");
  expect(screen.queryByText("Sound check")).toBeNull();
});

it("writes a checklist from the keyboard with the slash menu", async () => {
  search = "page=p-start";
  show(<PagesScreen />);
  const user = userEvent.setup();
  await user.click(screen.getByLabelText("Text"));
  await user.keyboard("{End}{Enter}/check{Enter}First{Enter}Second");
  expect(screen.getAllByLabelText<HTMLTextAreaElement>("Checklist text").map((t) => t.value)).toEqual(["First", "Second"]);
});

it("brings a deleted block back", async () => {
  search = "page=p-start";
  show(<PagesScreen />);
  await userEvent.click(screen.getByLabelText("Delete block"));
  expect(screen.getByLabelText<HTMLTextAreaElement>("Text").value).toBe("");
  await userEvent.click(screen.getByText("Undo"));
  expect(screen.getAllByLabelText<HTMLTextAreaElement>("Text")[0].value).toContain("one owner");
});

it("does not turn an unsafe address into a link", async () => {
  search = "page=p-start";
  const { container } = show(<PagesScreen />);
  await userEvent.type(screen.getByLabelText("Text"), "{Enter}/link{Enter}");
  fireEvent.change(screen.getByLabelText("Address"), { target: { value: "javascript:alert(1)" } });
  expect(screen.getByText("Enter a full https:// address.")).toBeTruthy();
  expect(container.innerHTML).not.toContain('href="javascript');
});

it("sends on Enter, keeps Shift+Enter in the text, and keeps a draft per room", async () => {
  search = "tab=chat&room=production";
  const view = show(<ChatScreen />);
  const box = () => screen.getByPlaceholderText<HTMLTextAreaElement>("Message # production");
  await userEvent.type(box(), "One{Shift>}{Enter}{/Shift}two{Enter}");
  expect(box().value).toBe("");
  expect(screen.getByText(/^One\s+two$/)).toBeTruthy();
  await userEvent.type(box(), "Not yet");
  view.unmount();
  search = "tab=chat&room=creative";
  const other = show(<ChatScreen />);
  expect(screen.getByPlaceholderText<HTMLTextAreaElement>("Message # creative").value).toBe("");
  other.unmount();
  search = "tab=chat&room=production";
  show(<ChatScreen />);
  expect(box().value).toBe("Not yet");
});

it("fills in a mention without sending", async () => {
  search = "room=creative";
  show(<ChatScreen />);
  const box = screen.getByPlaceholderText<HTMLTextAreaElement>("Message # creative");
  await userEvent.type(box, "Hi @prod{Enter}");
  expect(box.value).toBe("Hi @Production lead ");
});

it("shows the timetable, shifts, posts, deliveries and payments, each on its own when chosen", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T12:00:00Z") });
  show(<CalendarScreen />);
  const seen = new Set<string>();
  for (const [name, kind] of [["Stage timetable", "schedule"], ["Crew shifts", "shift"], ["Posts and ads", "post"], ["Deliveries", "delivery"], ["Payments", "payment"]]) {
    await userEvent.selectOptions(screen.getByLabelText("Show"), name);
    for (let i = 0; i < 7 && !seen.has(kind); i++) {
      if (document.querySelector(`.month .entry-${kind}`)) seen.add(kind);
      else await userEvent.click(screen.getByRole("button", { name: /next/i }));
    }
    expect(document.querySelector(".month .entry-work")).toBeNull();
    while (!document.querySelector(".month [aria-current]")) await userEvent.click(screen.getByRole("button", { name: /previous/i }));
  }
  expect([...seen].sort()).toEqual(["delivery", "payment", "post", "schedule", "shift"]);
  vi.useRealTimers();
});
