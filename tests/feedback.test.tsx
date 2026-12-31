import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FeedbackScreen } from "@/components/feedback/list";
import { forget, recent } from "@/components/feedback/watch";
import { pageAsSvg } from "@/components/feedback/page-picture";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { crc32, feedbackFile, keepLast, zip, type Feedback } from "@/data/feedback";
import { resetFeedback } from "@/data/feedback-store";

const taken = vi.hoisted(() => ({ picture: null as Blob | null }));
vi.mock("@/components/feedback/capture", () => ({ picturePage: async () => taken.picture, readPicture: async () => null }));
vi.mock("@/app/login/actions", () => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/finance", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

let me: object | null = null;
// Set once: the watcher wraps whatever is here the first time the menu shows, as in a real tab.
globalThis.fetch = async (to) => (String(to) === "/api/me" ? Response.json(me) : new Response("", { status: 500 }));
beforeEach(() => {
  me = null; taken.picture = null;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  URL.createObjectURL = () => "blob:x"; URL.revokeObjectURL = () => {};
  localStorage.clear(); resetFeedback(); forget();
});
afterEach(cleanup);
const show = () => render(<WorkspaceProvider><TopBar /><FeedbackScreen /></WorkspaceProvider>);
const menu = async () => { await userEvent.click(screen.getByRole("button", { name: /^Your menu/ })); return within(document.getElementById("account-menu")!); };

it("opens the person's menu and closes it with Escape", async () => {
  me = { id: "p-ana", events: [], colleagues: [], name: "Ana Test", title: "Producer", isAdmin: true };
  show();
  await screen.findByRole("button", { name: "Your menu, Ana Test" });
  const m = await menu();
  expect(m.getByText("Producer · Administrator")).toBeTruthy();
  expect(m.getByRole("link", { name: "Personal settings" }).getAttribute("href")).toBe("/profile");
  expect(m.getByRole("button", { name: "Sign out" })).toBeTruthy();
  await userEvent.keyboard("{Escape}");
  expect(document.getElementById("account-menu")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Your menu/ }));
});

it("has no way out while sign-in is off, and hides staff links from outside roles", async () => {
  show();
  expect((await menu()).queryByRole("button", { name: "Sign out" })).toBeNull();
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "creative");
  expect((await menu()).queryByRole("link", { name: "Workspace settings" })).toBeNull();
});

it("saves words, page, steps and errors, and lists them", async () => {
  show();
  act(() => { window.dispatchEvent(new ErrorEvent("error", { error: new Error("The total broke") })); });
  await userEvent.click((await menu()).getByRole("button", { name: "Give feedback" }));
  const form = within(await screen.findByRole("dialog", { name: "Feedback" }));
  await userEvent.click(form.getByRole("button", { name: "Save feedback" }));
  expect(form.getByRole("alert").textContent).toMatch(/Write what is wrong/);
  await userEvent.type(form.getByLabelText(/What happened/), "The sum is wrong");
  await userEvent.click(form.getByRole("button", { name: "Save feedback" }));
  const item = within(await screen.findByRole("region", { name: "The sum is wrong" }));
  expect(item.getByText(/The total broke/)).toBeTruthy();
  expect(item.getByText(/Pressed “Give feedback”/)).toBeTruthy();
  const [saved] = JSON.parse(localStorage.getItem("fon-feedback-v1")!) as Feedback[];
  expect(saved.context.episode).toBe("All operations");
  await userEvent.click(item.getByRole("button", { name: "Mark as done" }));
  expect(screen.getByText(/No open feedback/)).toBeTruthy();
});

it("keeps the words when the browser cannot keep the picture", async () => {
  taken.picture = new Blob(["x"], { type: "image/jpeg" });
  show();
  await userEvent.click((await menu()).getByRole("button", { name: "Give feedback" }));
  const form = within(await screen.findByRole("dialog", { name: "Feedback" }));
  expect(await form.findByRole("img")).toBeTruthy();
  expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
  await userEvent.type(form.getByLabelText(/What happened/), "Look here");
  await userEvent.click(form.getByRole("button", { name: "Save feedback" }));
  await screen.findByRole("region", { name: "Look here" });
  expect((JSON.parse(localStorage.getItem("fon-feedback-v1")!) as Feedback[])[0].picture).toBe(false);
});

it("copies the whole page without the menu, windows or passwords", async () => {
  const sheet = document.head.appendChild(document.createElement("style"));
  sheet.textContent = ".tall { height: calc(50vh - 10px); }";
  const box = document.body.appendChild(document.createElement("div"));
  box.innerHTML = '<input aria-label="a"><input type="password"><textarea></textarea><select><option>one</option><option>two</option></select><div id="account-menu">menu words</div><dialog open>window words</dialog>';
  box.querySelector("input")!.value = "typed & kept";
  box.querySelector<HTMLInputElement>("[type=password]")!.value = "hidden-word";
  box.querySelector("textarea")!.value = "long\u0001 words";
  box.querySelector("select")!.selectedIndex = 1;
  const { svg } = await pageAsSvg();
  sheet.remove(); box.remove();
  const read = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(read.querySelector("parsererror")).toBeNull();
  expect(read.querySelector("input")!.getAttribute("value")).toBe("typed & kept");
  expect(read.querySelector("textarea")!.textContent).toBe("long words");
  expect(read.querySelector("option[selected]")!.textContent).toBe("two");
  expect(svg).toMatch(new RegExp(`calc\\(.*\\b${innerHeight / 2}px`));
  expect(svg).not.toMatch(/hidden-word|menu words|window words/);
});

it("notices failed requests without what stands after the question mark", async () => {
  show();
  await fetch("/api/list?key=private");
  await waitFor(() => expect(recent().errors.at(-1)?.text).toBe("GET /api/list answered 500"));
});

it("writes typed words as a quote and packs a ZIP that others can open", () => {
  const f = { id: "f1", at: "2026-12-30T10:00:00.000Z", kind: "problem", text: "Bad\n# Heading", picture: true, done: false, context: { path: "/finance?episode=a", title: "Finance", episode: "", role: "Full access", person: "", dialog: "", browser: "B", screen: "1 × 1", language: "en", zone: "UTC", errors: [{ at: "t", kind: "error", text: "x ``` y" }], steps: [] } } satisfies Feedback;
  const text = feedbackFile([f]);
  expect(text).toContain("> Bad\n> # Heading");
  expect(text).toContain("Picture: pictures/f1.jpg");
  expect(text).toContain("````\nt error: x ``` y\n````");
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  const bytes = zip([{ name: "a.md", bytes: new TextEncoder().encode("hello") }]);
  expect(bytes.length).toBe(30 + 4 + 5 + 46 + 4 + 22);
  expect(new DataView(bytes.buffer).getUint32(bytes.length - 6, true)).toBe(39);
  expect(keepLast([1, 2, 3], 4, 3)).toEqual([2, 3, 4]);
});
