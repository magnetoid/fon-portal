import { existsSync, readdirSync, readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Crumbs } from "@/components/crumbs";
import { crumbsFor, VIEW_NAMES } from "@/data/crumbs";

let path = "/", search = "";
vi.mock("next/navigation", () => ({ usePathname: () => path, useSearchParams: () => new URLSearchParams(search) }));
afterEach(cleanup);
const line = (at: string) => { [path, search = ""] = at.split("?"); render(<Crumbs />); const all = within(screen.getByRole("navigation", { name: "Where you are" })).getAllByRole("listitem").map((li) => `${li.textContent}${li.querySelector("a") ? ` ${li.querySelector("a")!.getAttribute("href")}` : ""}`); cleanup(); return all; };

it("says where you are, with a way back up", () => {
  expect(line("/")).toEqual(["Company Home"]);
  expect(line("/janus")).toEqual(["Company Home /", "Janus"]);
  expect(line("/budget")).toEqual(["Company Home /", "Finance /finance", "Budget & cash"]);
  expect(line("/finance")).toEqual(["Company Home /", "Finance", "Ledger"]);
  expect(line("/settings?view=mcp")).toEqual(["Company Home /", "Settings /settings", "AI & MCP"]);
  expect(line("/settings?view=constructor")).toEqual(["Company Home /", "Settings"]);
  expect(line("/workspaces?episode=s2-e03")).toEqual(["Company Home /", "Workspaces /workspaces", "Lis Be Freaks"]);
  expect(line("/workspaces?episode=gone")).toEqual(["Company Home /", "Workspaces"]);
  // People outside see nothing of the rest.
  expect(line("/portal")).toEqual(["My portal"]);
});
it("knows every screen of the portal by its own name", () => {
  const alone = ["website", "shared-page", "shared", "login", "set-password", "welcome", "my-portal", "portal", "api"];
  for (const d of readdirSync("src/app").filter((x) => existsSync(`src/app/${x}/page.tsx`) && !alone.includes(x))) expect(crumbsFor(`/${d}`).at(-1)!.label, d).toBe(/title: "([^"]+)"/.exec(readFileSync(`src/app/${d}/page.tsx`, "utf8"))?.[1]);
});
it("names the parts of Setup and Settings as their tabs do", () => {
  for (const [at, file] of [["/setup", "setup/setup-screen"], ["/settings", "settings/settings-screen"]]) expect(VIEW_NAMES[at]).toEqual(Object.fromEntries([...readFileSync(`src/components/${file}.tsx`, "utf8").matchAll(/{ id: "(\w+)", label: "([^"]+)"/g)].map((m) => [m[1], m[2]])));
});
