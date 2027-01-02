import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Frame } from "@/components/frame";
import { WorkspaceProvider } from "@/components/workspace";
import { setLook, setTheme } from "@/data/theme";
import { LOOK_KEY, THEME_KEY, THEME_SCRIPT } from "@/data/theme-script";

let path = "/";
vi.mock("@/app/login/actions", () => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
globalThis.fetch = async (to) => (String(to) === "/api/me" ? Response.json(null) : new Response("", { status: 500 }));
const theme = () => document.documentElement.dataset.theme;
const look = () => document.documentElement.dataset.look;
const load = (at: string) => { delete document.documentElement.dataset.theme; window.history.pushState({}, "", at); new Function(THEME_SCRIPT)(); return theme(); };

beforeEach(() => { path = "/"; localStorage.clear(); act(() => { setTheme("light"); setLook("fon"); }); delete document.documentElement.dataset.look; });
afterEach(() => { cleanup(); window.history.pushState({}, "", "/"); });

it("turns dark from the person's menu, stays dark after a reload, and turns back", async () => {
  render(<WorkspaceProvider><Frame><p>Screen</p></Frame></WorkspaceProvider>);
  expect(theme()).toBeUndefined();
  await userEvent.click(screen.getByRole("button", { name: /^Your menu/ }));
  await userEvent.click(screen.getByRole("switch", { name: "Dark mode" }));
  expect(theme()).toBe("dark");
  expect(screen.getByRole("switch", { name: "Dark mode" }).getAttribute("aria-checked")).toBe("true");
  expect(localStorage.getItem(THEME_KEY)).toBe('"dark"');
  expect(load("/finance")).toBe("dark");
  await userEvent.click(screen.getByRole("switch", { name: "Dark mode" }));
  expect(theme()).toBeUndefined();
  expect(load("/finance")).toBeUndefined();
});

it("keeps the public website light", () => {
  act(() => setTheme("dark"));
  path = "/website/events";
  render(<WorkspaceProvider><Frame><p>Public page</p></Frame></WorkspaceProvider>);
  expect(theme()).toBeUndefined();
  expect(load("/website")).toBeUndefined();
  expect(load("/website-cms")).toBe("dark");
});

it("shows the picked theme on every screen but the website, from the first paint", () => {
  act(() => setLook("lagoon"));
  const page = <WorkspaceProvider><Frame><p>Screen</p></Frame></WorkspaceProvider>;
  const { rerender } = render(page);
  expect([look(), localStorage.getItem(LOOK_KEY)]).toEqual(["lagoon", '"lagoon"']);
  act(() => setTheme("dark"));
  expect([look(), theme()]).toEqual(["lagoon", "dark"]);
  path = "/website"; rerender(<WorkspaceProvider><Frame><p>Public page</p></Frame></WorkspaceProvider>);
  expect(look()).toBeUndefined();
  load("/finance"); expect(look()).toBe("lagoon");
  delete document.documentElement.dataset.look;
  load("/website"); expect(look()).toBeUndefined();
  // Only a theme that exists, whatever stands in the browser.
  localStorage.setItem(LOOK_KEY, '"fon\\"><x"'); load("/finance"); expect(look()).toBeUndefined();
});
