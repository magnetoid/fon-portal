import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportAlert } from "@/components/settings/imports";
import { McpView } from "@/components/settings/mcp-view";
import { WorkspaceProvider } from "@/components/workspace";
import { checkImport, marks, whyNotSent, type Here, type ImportInput, type ImportKind, type Known, type Values } from "@/data/imports";
import { signInAs, type Me } from "@/data/me";

vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
afterEach(() => { cleanup(); signInAs(null); vi.restoreAllMocks(); });
const ANA = "00000000-0000-4000-8000-00000000000a";
const input = (kind: ImportKind, ...rows: Record<string, unknown>[]): ImportInput => ({ kind, scope: kind === "task" || kind === "cost" ? "e1" : "company", source: "File", rows: rows.map((values, i) => ({ key: `k${i + 1}`, where: `Row ${i + 1}`, values })) });
const here = (kind: ImportKind, id: string, values: Values, locked = ""): Here => ({ id, version: 3, values, ...marks(kind, values), locked });
const from = (key: string, recordId: string, values: Values): Known => ({ key, recordId, values });
const check = (i: ImportInput, h: Here[] = [], k: Known[] = []) => checkImport(i, h, k, [{ id: ANA }]).map((r) => [r.state, r.note]);

describe("what may be sent", () => {
  it("refuses personal data, unknown columns and a missing event, before anything is kept", () => {
    expect(whyNotSent(input("supplier", { name: "A", city: null }))).toBe("");
    expect(whyNotSent(input("supplier", { name: "A", contact: "Ana" }))).toMatch(/has “contact”.*stay out/);
    for (const name of ["ana@a.test", "Call +381 64 123 4567"]) expect(whyNotSent(input("supplier", { name }))).toMatch(/Personal data/);
    expect(whyNotSent(input("task", { title: "Invoice 2027-0012345678, 12.000.000 EUR" }))).toBe("");
    expect(whyNotSent({ ...input("cost", { title: "x" }), scope: "company" })).toMatch(/Choose the event/);
    expect(whyNotSent(input("supplier", ...Array.from({ length: 301 }, () => ({ name: "A" }))))).toMatch(/at most 300/);
    expect([null, {}, { kind: "money" }, { ...input("task", { title: "x" }), rows: [{}] }, { ...input("task"), rows: [{ key: "a", where: "b", values: { title: {} } }] }].every((x) => whyNotSent(x))).toBe(true);
  });
});
describe("what each row would do", () => {
  it("finds the same supplier under another spelling, in the portal and in the file", () => {
    expect(check(input("supplier", { name: "Nova Tents Ltd." }, { name: "nova-tents" }, { name: "New" }, { name: "NEW, Inc." }), [here("supplier", "v1", { name: "Nova Tents" })]))
      .toEqual([["same", "Already in the portal."], ["invalid", "The same as Row 1."], ["new", ""], ["invalid", "The same as Row 3."]]);
    expect(check(input("company", { name: "Other", domain: "https://www.nova.test/x" }), [here("company", "a1", { name: "Nova", domain: "nova.test" })])[0][0]).toBe("same");
  });
  it("says what is wrong with a value, and never guesses", () => {
    const cost = { supplier: "A", title: "B", amount: 10.5, currency: "eur" };
    expect(check(input("cost", cost, { ...cost, amount: "10,5" }, { ...cost, amount: 1.234 }, { ...cost, amount: -1 }, { ...cost, currency: "RSD" }, { ...cost, due: "1.5.2027" }, { title: "B" })).map(([s, n]) => `${s} ${n}`)).toEqual([
      "new ", "invalid Amount is not a number: “10,5”.", "invalid Amount has more than two decimals.", "invalid Amount has to be more than zero.", "invalid Currency “RSD” is not in the list: EUR, GBP, USD.", "invalid Due is not a date like 2027-06-30: “1.5.2027”.", "invalid Supplier is missing. Amount is missing. Currency is missing."]);
    expect(check(input("task", { title: "A", owner: "x" }, { title: "A", owner: ANA })).map(([s]) => s)).toEqual(["invalid", "new"]);
    // Everyday amounts are never refused because of how computers keep them.
    expect(Array.from({ length: 2000 }, (_, i) => (i + 1) * 0.07 + 1000).map((n) => Math.round(n * 100) / 100).every((amount) => check(input("cost", { ...cost, amount }))[0][0] === "new")).toBe(true);
  });
  it("changes only what the file changed, and keeps what people changed in the portal", () => {
    const was = { name: "Nova", category: "Other", city: "Bor" }, link = [from("k1", "v1", was)], one = (values: Values, now: Values, locked = "") => checkImport(input("supplier", values), [here("supplier", "v1", now, locked)], link, [])[0];
    expect(one({ ...was, category: "Staging" }, was)).toMatchObject({ state: "changed", changes: [{ field: "category", from: "Other", to: "Staging" }], version: 3, recordId: "v1" });
    expect(one(was, { ...was, city: "Nis" })).toMatchObject({ state: "same" });
    expect(one({ ...was, category: "Staging" }, { ...was, city: "Nis" }).changes.map((c) => c.field)).toEqual(["category"]);
    expect(one({ ...was, city: "Pirot" }, { ...was, city: "Nis" })).toMatchObject({ state: "invalid", note: expect.stringContaining("also in the portal: City") });
    expect(one({ ...was, city: "Nis" }, was, "Closed.")).toMatchObject({ state: "invalid", note: "Closed." });
    expect(check(input("supplier", was), [], link)[0]).toEqual(["invalid", expect.stringContaining("no longer here")]);
  });
  it("keeps costs apart that only look alike in one file, and finds an invoice that is already here", () => {
    const taxi = { supplier: "Taxi", title: "Ride", amount: 10, currency: "EUR" };
    expect(check(input("cost", taxi, taxi)).map(([s]) => s)).toEqual(["new", "new"]);
    expect(check(input("cost", taxi, taxi), [here("cost", "e1", taxi)]).map(([s]) => s)).toEqual(["same", "new"]);
    const bill = { ...taxi, invoice: "7" };
    expect(check(input("cost", bill, { ...bill, title: "Again" })).map(([s]) => s)).toEqual(["new", "invalid"]);
    expect(check(input("cost", { ...bill, amount: 20 }), [here("cost", "e1", bill)])[0][1]).toMatch(/already here with another amount/);
  });
  it("cannot tell rows apart that share a key", () => {
    const i = input("supplier", { name: "A" }, { name: "B" }); i.rows[1].key = "k1";
    expect(check(i).map(([s]) => s)).toEqual(["invalid", "invalid"]);
  });
});

const me: Me = { id: ANA, name: "Ana", title: "", isAdmin: true, events: [], colleagues: [{ id: ANA, name: "Ana" }] };
describe("the page", () => {
  it("shows a sample that adds nothing where sign-in is off", () => {
    const { container } = render(<WorkspaceProvider><McpView /></WorkspaceProvider>);
    expect([...container.querySelectorAll(".import-counts span")].map((x) => x.textContent)).toEqual(["Problem: 1", "Change: 1", "New: 2", "Already here: 1"]);
    expect((screen.getByText("Approve 3 rows") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Address of the portal for MCP") as HTMLInputElement).value).toMatch(/\/api\/mcp$/);
  });
  it("sends what the person saw and the rows they left out", async () => {
    const sent: unknown[] = [], rows = checkImport(input("supplier", { name: "A" }, { name: "B" }), [], [], []);
    let waiting = [{ id: "i1", kind: "supplier", scope: "company", source: "Vendors.xlsx", agent: "Janus", madeAt: "2027-01-01T10:00:00.000Z", rows, seen: "abc" }];
    globalThis.fetch = async (to, init) => {
      if (String(to) === "/api/me") return Response.json(me);
    if (String(to).startsWith("/api/janus")) return Response.json({ error: "Not here" }, { status: 404 });
      if (String(to) === "/api/imports?count=1") return Response.json({ waiting: 1 });
      if (init?.method === "POST") { sent.push(JSON.parse(String(init.body))); waiting = []; return Response.json({ added: 1, changed: 0, same: 0, left: 1 }); }
      return Response.json(String(to).startsWith("/api/imports") ? { waiting, past: [] } : []);
    };
    signInAs(me);
    render(<WorkspaceProvider><ImportAlert /><McpView /></WorkspaceProvider>);
    expect(await screen.findByText("1 list from a file waits for your approval")).toBeTruthy();
    await userEvent.click(await screen.findByLabelText("Add B"));
    await userEvent.click(screen.getByText("Approve 1 row"));
    expect(sent).toEqual([{ id: "i1", seen: "abc", skip: ["k2"] }]);
    expect(await screen.findByText("Saved: 1 new, 0 changed (suppliers). 1 row was left out.")).toBeTruthy();
    expect(screen.getByText(/No list is waiting/)).toBeTruthy();
  });
});
