import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AgentAccess } from "@/components/settings/agent-access";
import { WorkspaceProvider } from "@/components/workspace";
import { AGENT_TOOLS, isKeyInput, keyState, type AgentKey } from "@/data/agents";
import { signInAs, type Me } from "@/data/me";

vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const ANA = "00000000-0000-4000-8000-00000000000a", LATER = "2099-01-01T00:00:00.000Z";
const me: Me = { id: ANA, name: "Ana", title: "", isAdmin: false, events: [], colleagues: [{ id: ANA, name: "Ana" }] };
let keys: AgentKey[], sent: unknown[];
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  keys = []; sent = [];
  globalThis.fetch = async (to, init) => {
    if (String(to) === "/api/me") return Response.json(me);
    if (init?.method === "POST") { sent.push(JSON.parse(String(init.body))); keys = [{ id: ANA, name: "Janus", mayChange: true, until: LATER, madeAt: LATER, usedAt: null, endedAt: null, owner: ANA }]; return Response.json({ key: `fon_${"k".repeat(43)}` }); }
    if (init?.method === "DELETE") { keys = keys.map((k) => ({ ...k, endedAt: "2027-01-01T00:00:00.000Z" })); return Response.json({}); }
    return Response.json(keys);
  };
});
afterEach(() => { cleanup(); signInAs(null); vi.restoreAllMocks(); });
const show = () => render(<WorkspaceProvider><AgentAccess /></WorkspaceProvider>);

it("makes a key that shows once, and stops it", async () => {
  signInAs(me); show();
  await screen.findByText("No agent has access.");
  await userEvent.click(screen.getByText("New key")); await userEvent.click(screen.getByText("Make the key"));
  expect(screen.getByText("Enter a name for the agent.")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Name of the agent"), { target: { value: "Janus" } });
  await userEvent.click(screen.getByText("Make the key"));
  expect(await screen.findByDisplayValue(`fon_${"k".repeat(43)}`)).toBeTruthy();
  expect(screen.getByDisplayValue(/\/api\/mcp$/)).toBeTruthy();
  // Somebody who changes nothing makes a key that only reads.
  expect(sent).toEqual([{ name: "Janus", mayChange: false, days: 90 }]);
  await userEvent.click(screen.getByLabelText("Close"));
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await userEvent.click(await screen.findByLabelText("Stop Janus"));
  expect(await screen.findByText("Stopped")).toBeTruthy();
  expect(document.body.innerHTML).not.toContain("kkkk");
});
it("makes no keys in the sample portal", () => {
  show();
  expect((screen.getByText("New key") as HTMLButtonElement).disabled).toBe(true);
});
it("checks what it is sent, and describes every tool", () => {
  expect([{ name: "J", mayChange: false, days: 30 }, { name: " ", mayChange: false, days: 30 }, { name: "J", mayChange: false, days: 9999 }, { name: "J", days: 30 }].map(isKeyInput)).toEqual([true, false, false, false]);
  const k = { endedAt: null, until: "2027-01-02" } as AgentKey;
  expect([keyState(k, "2027-01-01"), keyState(k, "2027-01-03"), keyState({ ...k, endedAt: "x" }, "2027-01-01")]).toEqual(["works", "ended", "stopped"]);
  expect(AGENT_TOOLS.every((t) => t.description && (t.inputSchema.required ?? []).every((r) => r in t.inputSchema.properties))).toBe(true);
  // Nothing here deletes, approves, publishes or sends.
  expect(AGENT_TOOLS.filter((t) => t.changes).map((t) => t.name)).toEqual(["save_task", "comment_on_task", "save_page", "add_date", "change_record", "propose_import"]);
});
