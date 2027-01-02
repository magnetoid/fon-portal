import { existsSync, readdirSync, readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Crumbs } from "@/components/crumbs";
import { crumbsFor, VIEW_NAMES } from "@/data/crumbs";

let path = "/", search = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams(search) }));
afterEach(cleanup);
const go = (at: string, may?: (path: string) => boolean) => { [path, search = ""] = at.split("?"); render(<Crumbs may={may} first={<span>Episode</span>} />); };
const line = (at: string) => { go(at); const all = within(screen.getByRole("navigation", { name: "Where you are" })).getAllByRole("listitem").slice(1).map((li) => { const name = li.querySelector(".crumb-name")!; return `${name.textContent}${name.getAttribute("href") ? ` ${name.getAttribute("href")}` : ""}`; }); cleanup(); return all; };
const list = (name: string) => within(screen.getByRole("combobox", { name })).getAllByRole("option").map((o) => o.textContent);

it("says where you are, with a way back up", () => {
  expect(line("/")).toEqual(["Company Home"]);
  expect(line("/janus")).toEqual(["Janus"]);
  expect(line("/budget")).toEqual(["Finance /finance", "Budget & cash"]);
  expect(line("/finance")).toEqual(["Finance /finance", "Ledger"]);
  expect(line("/settings?view=mcp")).toEqual(["Settings /settings", "AI & MCP"]);
  expect(line("/settings?view=constructor")).toEqual(["Settings /settings", "Workspace defaults"]);
  // The episode before it already names the event.
  expect(line("/workspaces?episode=s2-e03")).toEqual(["Workspaces"]);
  // People outside see nothing of the rest.
  expect(line("/portal")).toEqual(["My portal"]);
});
it("starts with the episode, and lists what else there is at every step", () => {
  go("/budget");
  expect(screen.getAllByRole("listitem")[0].textContent).toBe("Episode");
  expect(list("Screens in Finance")).toEqual(["Ledger", "Budget & cash", "Sales", "Partner settlements", "Closing"]);
  expect(list("Screens and modules")).toEqual(expect.arrayContaining(["Company Home", "Janus", "Settings", "Finance", "Website"]));
  fireEvent.change(screen.getByRole("combobox", { name: "Screens in Finance" }), { target: { value: "/sales" } });
  expect(push).toHaveBeenLastCalledWith("/sales");
  cleanup();
  go("/settings");
  fireEvent.change(screen.getByRole("combobox", { name: "Parts of Settings" }), { target: { value: "/settings?view=users" } });
  expect(push).toHaveBeenLastCalledWith("/settings?view=users");
});
it("lists only what the person may open", () => {
  go("/janus", (p) => p !== "/settings" && p !== "/setup");
  expect(list("Screens and modules")).not.toContain("Settings");
  expect(list("Screens and modules")).toContain("Janus");
  cleanup();
  go("/portal");
  expect(screen.queryByRole("combobox")).toBeNull();
});
it("knows every screen of the portal by its own name", () => {
  const alone = ["website", "shared-page", "shared", "login", "set-password", "welcome", "my-portal", "portal", "api"];
  for (const d of readdirSync("src/app").filter((x) => existsSync(`src/app/${x}/page.tsx`) && !alone.includes(x))) expect(crumbsFor(`/${d}`)[VIEW_NAMES[`/${d}`] ? 0 : crumbsFor(`/${d}`).length - 1].label, d).toBe(/title: "([^"]+)"/.exec(readFileSync(`src/app/${d}/page.tsx`, "utf8"))?.[1]);
});
it("names the parts of Setup and Settings as their tabs do", () => {
  for (const [at, file] of [["/setup", "setup/setup-screen"], ["/settings", "settings/settings-screen"]]) expect(VIEW_NAMES[at]).toEqual(Object.fromEntries([...readFileSync(`src/components/${file}.tsx`, "utf8").matchAll(/{ id: "(\w+)", label: "([^"]+)"/g)].map((m) => [m[1], m[2]])));
});
