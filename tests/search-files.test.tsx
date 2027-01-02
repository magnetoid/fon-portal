import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SearchDialog } from "@/components/search-dialog";
import { WorkspaceProvider } from "@/components/workspace";
import type { FileHit } from "@/data/file-search";
import { isSignedIn, signInAs, type Me } from "@/data/me";

const push = vi.fn(), ME = "11111111-1111-4111-8111-111111111111";
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));
const hit: FileHit = { id: "f1", name: "Stage plan.pdf", href: "/files/f1/Stage%20plan.pdf#page=2", label: "Page 2", state: "ready", before: "The ", hit: "quartz", after: " stage" };
let asked: string[], who: Me | null;
beforeEach(() => {
  asked = []; who = null; push.mockClear();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  globalThis.fetch = async (to, init) => { if (String(to) !== "/api/files/text") return Response.json(String(to) === "/api/me" ? who : []); const { find } = JSON.parse(String(init!.body)); asked.push(find); return Response.json(find.startsWith("quartz") ? [hit, { ...hit, id: "f2", name: "quartz.pdf", label: "", state: "none", before: "", hit: "", after: "" }] : []); };
});
afterEach(() => { cleanup(); signInAs(null); vi.restoreAllMocks(); });
const type = async (text: string) => { await userEvent.keyboard("{Control>}k{/Control}"); await userEvent.type(screen.getByRole("combobox", { name: "Search workspace" }), text); };

it("shows the place inside a file, and opens it beside the portal", async () => {
  who = { id: ME, name: "Ana", title: "", isAdmin: true, events: [], colleagues: [] };
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  render(<WorkspaceProvider><SearchDialog /></WorkspaceProvider>);
  await vi.waitFor(() => expect(isSignedIn()).toBe(true));
  await type("quartz");
  expect(screen.getByRole("status").textContent).toBe("Looking inside files…");
  const row = await screen.findByRole("option", { name: /Stage plan\.pdf/ });
  expect([row.querySelector("mark")!.textContent, row.textContent]).toEqual(["quartz", "Stage plan.pdf Uploaded file · Page 2 The quartz stage"]);
  expect(screen.getByText(/No text was found inside/)).toBeTruthy();
  // One question for the whole word, not one for each letter.
  expect(asked).toEqual(["quartz"]);
  await userEvent.keyboard("{Enter}");
  expect([open.mock.calls[0][0], push.mock.calls.length]).toEqual([hit.href, 0]);
});

it("asks nothing without sign-in", async () => {
  render(<WorkspaceProvider><SearchDialog /></WorkspaceProvider>);
  await type("zebra"); await new Promise((r) => setTimeout(r, 400));
  expect([asked, screen.getByRole("status").textContent]).toEqual([[], "Nothing matches “zebra”."]);
});
