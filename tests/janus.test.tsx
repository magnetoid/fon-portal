import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { JanusScreen } from "@/components/assistant/janus";
import { Frame } from "@/components/frame";
import { WorkspaceProvider } from "@/components/workspace";
import { resetAssistant } from "@/data/assistant-store";
import { resetTalks, type Talk } from "@/data/janus-store";

let search = "";
const push = vi.fn((to: string) => { search = to.split("?")[1] ?? ""; });
vi.mock("next/navigation", () => ({ usePathname: () => "/janus", useRouter: () => ({ push, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
vi.mock("@/app/login/actions", () => ({ signOut: vi.fn() }));
beforeEach(() => { search = ""; push.mockClear(); localStorage.clear(); resetAssistant(); resetTalks(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const show = () => { cleanup(); render(<WorkspaceProvider><Frame><JanusScreen /></Frame></WorkspaceProvider>); };
const say = (text: string) => { const box = screen.getByLabelText("Message Janus…"); fireEvent.change(box, { target: { value: text } }); fireEvent.keyDown(box, { key: "Enter" }); };
const talks = () => JSON.parse(localStorage.getItem("fon-janus-v1") ?? "[]") as Talk[];

it("says it is not connected, and replaces the small assistant", () => {
  show();
  expect(screen.getByText("Not connected")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Assistant" })).toBeNull();
});

it("keeps conversations apart, and deletes one with its messages", async () => {
  show();
  say("What is due today?");
  expect(push).toHaveBeenCalledWith(`/janus?talk=${talks()[0].id}`);
  show();
  expect(screen.getByRole("region", { name: "What is due today?" })).toBeTruthy();
  expect(screen.getByText(/due today in all episodes/)).toBeTruthy();
  expect((screen.getByLabelText("Message Janus…") as HTMLTextAreaElement).value).toBe("");
  say("What is waiting?");
  expect(talks().length).toBe(1);
  search = "";
  show();
  expect(screen.queryByText(/due today in all episodes/)).toBeNull();
  search = `talk=${talks()[0].id}`;
  show();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await userEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(talks()).toEqual([]);
  expect(localStorage.getItem("fon-assistant-v1")).not.toContain("What is waiting?");
});

it("shows a role only its own conversations, and nothing to people outside", () => {
  show();
  say("What is waiting?");
  show();
  fireEvent.change(screen.getByLabelText("Preview as role"), { target: { value: "creative" } });
  expect(within(screen.getByRole("navigation", { name: "Conversations with Janus" })).getByText("None yet")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Preview as role"), { target: { value: "vendor" } });
  expect(screen.queryByLabelText("Message Janus…")).toBeNull();
});
