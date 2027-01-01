import { existsSync, readdirSync, statSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Help } from "@/components/help/help";
import { useWorkspace, WorkspaceProvider } from "@/components/workspace";
import { BUILT_SCREENS, searchItems } from "@/data/dashboard";
import { FIRST_DAY, findHelp, GROUPS, TOPICS, topicFor } from "@/data/help";
import SHOTS from "@/data/help-shots.json";
import { MODULE_NAMES } from "@/data/settings";

let query = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/help", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(query) }));
vi.mock("@/components/signed-in", () => ({ useSignIn: () => null, SaveNotice: () => null }));
beforeEach(() => { query = ""; localStorage.clear(); vi.stubGlobal("scrollTo", vi.fn()); HTMLDialogElement.prototype.showModal = function () { this.open = true; }; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const places = SHOTS as unknown as Record<string, { height: number; marks: number[][] }>;
const shots = TOPICS.flatMap((t) => t.shots);

/** Lets a test look at Help as another role. */
function As({ role }: { role: string }) {
  const { roleId, setRoleId } = useWorkspace();
  return roleId === role ? <Help /> : <button onClick={() => setRoleId(role)}>Change role</button>;
}
const show = () => render(<WorkspaceProvider><Help /></WorkspaceProvider>);

describe("the guides", () => {
  it("have every part, with their own ids and screens that exist", () => {
    expect(new Set(TOPICS.map((t) => t.id)).size).toBe(TOPICS.length);
    expect(new Set(shots.map((s) => s.id)).size).toBe(shots.length);
    for (const t of TOPICS) {
      expect(t.shots.length, t.id).toBeGreaterThan(0);
      expect(t.steps.length, t.id).toBeGreaterThan(1);
      expect(t.trouble.length, t.id).toBeGreaterThan(0);
      expect(t.example.length, t.id).toBeGreaterThan(20);
      for (const href of [t.href, ...t.shots.map((s) => s.path)]) expect(BUILT_SCREENS, t.id).toContain(href.slice(1).split("?")[0]);
    }
    for (const g of GROUPS) if (g.module) expect(MODULE_NAMES as readonly string[]).toContain(g.module);
    for (const id of FIRST_DAY) expect(TOPICS.map((t) => t.id)).toContain(id);
  });
  it("have a picture for every shot, with a place inside it for every mark, and no picture too many", () => {
    for (const s of shots) {
      expect(existsSync(`public/help/${s.id}.webp`), s.id).toBe(true);
      expect(statSync(`public/help/${s.id}.webp`).size, s.id).toBeLessThan(260_000);
      expect(places[s.id]?.marks.length, s.id).toBe(s.marks.length);
      for (const [x, y, w, h] of places[s.id].marks) { expect(Math.min(x, y, w, h), s.id).toBeGreaterThanOrEqual(0); expect(Math.max(x, y), s.id).toBeLessThan(100); }
    }
    expect(readdirSync("public/help").filter((f) => f.endsWith(".webp")).map((f) => f.slice(0, -5)).sort()).toEqual(shots.map((s) => s.id).sort());
    expect(Object.keys(places).sort()).toEqual(shots.map((s) => s.id).sort());
  });
  it("cover every screen of the portal that staff work in", () => {
    const covered = new Set(TOPICS.flatMap((t) => [t.href, ...t.shots.map((s) => s.path)]).map((p) => p.slice(1).split("?")[0]));
    // The public website is for visitors, and these two are help themselves. Offers is a list that opens the booking, and the portal is under Outside access.
    expect(BUILT_SCREENS.filter((s) => !covered.has(s) && !["website", "help", "role-guides", "offers", "portal"].includes(s))).toEqual([]);
  });
  it("are found by their words, and by the screen somebody is on", () => {
    expect(findHelp(TOPICS, "incident")[0].id).toBe("show-day");
    expect(findHelp(TOPICS, "Chat")[0].id).toBe("chat");
    expect(findHelp(TOPICS, "zzzz")).toEqual([]);
    expect(topicFor(TOPICS, "/settings", "users")?.id).toBe("users");
    expect(topicFor(TOPICS, "/setup", "budget")?.id).toBe("setup-budget");
    expect(topicFor(TOPICS, "/bookings", null)?.id).toBe("bookings");
    expect(topicFor(TOPICS, "/moodboard", null)?.id).toBe("references");
    expect(topicFor(TOPICS, "/nothing", null)).toBeUndefined();
    expect(searchItems("full", [], "all", "help").map((x) => x.href)).toContain("/help");
  });
});

describe("the Help page", () => {
  it("starts with the first day, and searches in every guide", async () => {
    show();
    expect(within(screen.getByRole("region", { name: "Your first day" })).getAllByRole("listitem")).toHaveLength(FIRST_DAY.length);
    await userEvent.type(screen.getByLabelText("Search help"), "insurance ends");
    expect(screen.queryByRole("region", { name: "Your first day" })).toBeNull();
    expect(screen.getByRole("link", { name: /Readiness & documents/ }).getAttribute("href")).toBe("/help?topic=readiness");
    await userEvent.clear(screen.getByLabelText("Search help"));
    await userEvent.type(screen.getByLabelText("Search help"), "qqqq");
    expect(screen.getByText(/Nothing found for/)).toBeTruthy();
  });
  it("shows a guide with numbered pictures, and opens a picture large", async () => {
    query = "topic=bookings"; show();
    const guide = screen.getByRole("article");
    expect(within(guide).getByRole("heading", { level: 1 }).textContent).toBe("Bookings");
    expect(within(guide).getByRole("link", { name: "Open this screen" }).getAttribute("href")).toBe("/bookings");
    for (const name of ["Step by step", "Example", "When something is wrong"]) expect(within(guide).getByRole("region", { name })).toBeTruthy();
    expect(screen.getByAltText("The list of bookings").getAttribute("src")).toBe("/help/bookings.webp");
    await userEvent.click(within(guide).getByRole("button", { name: "Make the picture larger: The list of bookings" }));
    expect(screen.getByRole("dialog", { name: "The list of bookings" })).toBeTruthy();
  });
  it("says so when a guide does not exist", () => {
    query = "topic=nothing"; show();
    expect(screen.getByText(/This guide does not exist/)).toBeTruthy();
  });
  it("leaves out what the role cannot open", async () => {
    query = "topic=users"; render(<WorkspaceProvider><As role="creative" /></WorkspaceProvider>);
    await userEvent.click(screen.getByRole("button", { name: "Change role" }));
    expect(screen.getByText(/your role cannot open its screen/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Administration" })).toBeNull();
    expect(screen.getByRole("region", { name: "Start here" })).toBeTruthy();
  });
});
