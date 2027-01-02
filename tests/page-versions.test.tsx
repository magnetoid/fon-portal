import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PagesScreen } from "@/components/shared/pages";
import { WorkspaceProvider } from "@/components/workspace";
import { signInAs, type Me } from "@/data/me";
import { compare, compareText, keepVersion } from "@/data/page-versions";
import { resetSetup } from "@/data/setup-store";
import type { Block, Page } from "@/data/shared";
import type { SavedEntry } from "@/data/shared-pages";
import { getShared, resetShared, saveShared } from "@/data/shared-store";

const ask = vi.hoisted(() => ({ page: "" })), ANA = "11111111-1111-4111-8111-111111111111", LIS = "s2-e03", AT = "2026-12-30T10:00:00.000Z";
vi.mock("next/navigation", () => ({ usePathname: () => "/pages", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(ask) }));
const block = (id: string, text: string): Block => ({ id, type: "text", text });
const page = (more: Partial<Page> = {}): Page => ({ id: "pg-1", title: "Doors", scope: LIS, module: "", blocks: [block("a", "At ten"), block("b", "Bring water")], updatedAt: AT, ...more });
const here = (id = "pg-1") => getShared().pages.find((p) => p.id === id)!;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  globalThis.fetch = async () => Response.json(null);
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetSetup(); resetShared(); ask.page = "pg-1";
});
afterEach(() => { cleanup(); signInAs(null); });
const versions = () => within(screen.getByRole("navigation", { name: "Versions" })).getAllByRole("button");

it("says what is different, also when only the order is", () => {
  const was = { title: "A", blocks: [block("a", "1"), block("b", "2"), block("c", "3")] };
  const c = compare(was, { title: "B", blocks: [block("a", "1"), block("c", "x"), block("d", "4")] });
  expect([[...c.marks.values()], compareText(c)]).toEqual([["same", "gone", "changed"], "Since then the title is different, 1 part changed, 1 part was deleted, 1 part was added."]);
  expect([compareText(compare(was, { ...was, blocks: was.blocks.toReversed() })), compareText(compare(was, was))]).toEqual(["Since then the order is different.", "The page says the same now."]);
});

it("keeps one version for each turn of fifteen minutes, and ten for a page", async () => {
  const at = (min: number) => new Date(Date.UTC(2027, 0, 2, 10, min));
  saveShared("pages", page());
  for (const min of [0, 1, 14, 16]) keepVersion(page({ title: `T${min}` }), false, at(min));
  render(<WorkspaceProvider><PagesScreen /></WorkspaceProvider>);
  await userEvent.click(screen.getByRole("button", { name: "Earlier versions" }));
  expect(versions().map((b) => /Version \d+/.exec(b.textContent!)![0])).toEqual(["Version 2", "Version 1"]);
  for (let i = 0; i < 12; i++) keepVersion(page(), true, at(30));
  expect((await vi.waitFor(() => { const v = versions(); expect(v).toHaveLength(10); return v; }))[0].textContent).toContain("Version 14");
});

it("brings an earlier version back in this browser, and can undo that", async () => {
  saveShared("pages", page());
  render(<WorkspaceProvider><PagesScreen /></WorkspaceProvider>);
  await userEvent.click(screen.getByRole("button", { name: "Earlier versions" }));
  expect(screen.getByText(/There is no earlier version yet/)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  await userEvent.type(screen.getAllByLabelText("Text")[0], " sharp");
  await userEvent.click(screen.getAllByRole("button", { name: "Delete block" })[1]);
  expect(here().blocks.map((b) => b.text)).toEqual(["At ten sharp"]);
  await userEvent.click(screen.getByRole("button", { name: "Earlier versions" }));
  expect(screen.getByText("Since then 1 part changed, 1 part was deleted.")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Bring this version back" }));
  expect(here().blocks.map((b) => b.text)).toEqual(["At ten", "Bring water"]);
  await userEvent.click(screen.getByRole("button", { name: "Earlier versions" }));
  expect(versions()).toHaveLength(2);
  await userEvent.click(screen.getByRole("button", { name: "Bring this version back" }));
  expect(here().blocks.map((b) => b.text)).toEqual(["At ten sharp"]);
});

it("asks the database for a shared page, and says when somebody was faster", async () => {
  const me: Me = { id: ANA, name: "Ana", title: "", isAdmin: false, events: [{ id: LIS, name: "Lis Be Freaks", role: "creative" }], colleagues: [{ id: ANA, name: "Ana" }] };
  let now = page({ title: "New doors" }), version = 7, late = true;
  const sent: unknown[] = [];
  globalThis.fetch = async (to, init) => {
    const url = String(to);
    if (url === "/api/me") return Response.json(me);
    if (url === "/api/pages") return Response.json([{ id: "page:pg-1", kind: "page", version, record: now } satisfies SavedEntry]);
    if (url === "/api/pages/versions?id=pg-1") return Response.json({ version, lines: [{ id: 41, n: 3, at: AT, by: "Ben", title: "Doors" }] });
    if (url === "/api/pages/versions?id=pg-1&line=41") return Response.json({ title: "Doors", blocks: page().blocks });
    if (url === "/api/pages/versions") { sent.push(JSON.parse(String(init!.body))); if (late) { late = false; return Response.json({ error: "Somebody else changed this." }, { status: 409 }); } now = page(); version++; return Response.json({ version }); }
    return Response.json([]);
  };
  render(<WorkspaceProvider><PagesScreen /></WorkspaceProvider>);
  await userEvent.click(await screen.findByRole("button", { name: "Earlier versions" }));
  const back = await screen.findByRole("button", { name: "Bring this version back" });
  expect(versions()[0].textContent).toContain("Version 3 · Ben");
  await userEvent.click(back);
  await screen.findByText(/Somebody changed the page while you were looking/);
  expect(here().title).toBe("New doors");
  await userEvent.click(screen.getByRole("button", { name: "Bring this version back" }));
  await vi.waitFor(() => expect(here().title).toBe("Doors"));
  expect(sent).toEqual([{ id: "pg-1", line: 41, version: 7 }, { id: "pg-1", line: 41, version: 7 }]);
  // Nothing of a shared page stays behind in this browser.
  expect(localStorage.getItem("fon-page-versions-v1") ?? "[]").toBe("[]");
  expect(document.querySelector(".print-copy footer")!.textContent).toContain("Version 8");
});
