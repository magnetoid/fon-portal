import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PipelineScreen } from "@/components/commercial/pipeline";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import type { Act } from "@/data/cases";
import { addOpportunity, claim, doubledOpportunities, emptyAccount, joinAccounts, joinsOf, maybeSameAccounts, opportunity, saveAccount, separateAccounts, type Account, type Commercial } from "@/data/commercial";
import { SAMPLE_COMMERCIAL as S } from "@/data/commercial-sample";
import { resetCommercial } from "@/data/commercial-store";
import { resetSettings } from "@/data/settings-store";

const ok = <T,>(r: T | string): T => { if (typeof r === "string") throw new Error(r); return r; };
const E = "s2-e03";
const act: Act = { by: "creative-lead", at: "2026-12-24T12:00:00.000Z" };
const add = (s: Commercial, name: string, more: Partial<Account> = {}, title = "Beer partner", scope = E) => {
  const next = ok(saveAccount(s, { ...emptyAccount("creative-lead"), name, ...more }));
  return ok(addOpportunity(next, { accountId: next.accounts.at(-1)!.id, scope, title }, act));
};
/** a2 is Hoply Brewing with o2; a4 is the second record with o4. */
const TWO = add(S, "Hoply Beer, Lda.", { aliases: "Hoply Craft", domain: "hoplybeer.example", contact: "Sales desk", parent: "Big Beer" });
const account = (s: Commercial, id: string) => s.accounts.find((a) => a.id === id)!;

describe("two records of one company", () => {
  it("only hints at a similar name or address, and never at a parent company", () => {
    const names = (s: Commercial, id: string) => maybeSameAccounts(s, account(s, id)).map((a) => a.name);
    expect(names(add(S, "Hoply"), "a2")).toEqual(["Hoply"]);
    expect(names(add(S, "Green Barrel", { email: "ana@hoply.example" }), "a2")).toEqual(["Green Barrel"]);
    expect(names(add(add(S, "Rio Um", { email: "a@gmail.com" }), "Mar Dois", { email: "b@gmail.com" }), "a4")).toEqual([]);
    expect(names(add(S, "Rede Mobility"), "a3")).toEqual([]);
    expect(names(add(S, "Tram Mobility North", { parent: "Tram Mobility" }), "a3")).toEqual([]);
  });
  it("keeps one owner, fills only what is missing and moves the opportunities", () => {
    expect(joinAccounts(TWO, "a2", "a4", " ", act)).toMatch(/how you know/);
    expect(joinAccounts(TWO, "a2", "a2", "x", act)).toBe("Choose two companies.");
    const s = ok(joinAccounts(TWO, "a2", "a4", "Same tax number", act));
    expect(s.accounts.map((a) => a.id)).toEqual(["a1", "a2", "a3"]);
    expect(account(s, "a2")).toMatchObject({ name: "Hoply Brewing", ownerId: "commercial-lead", contact: "Marketing", domain: "hoply.example", parent: "Big Beer", aliases: "Hoply Beer Lda., Hoply Craft" });
    expect(opportunity(s, "o4").accountId).toBe("a2");
    expect(opportunity(s, "o4").notes.at(-1)!.text).toBe("Hoply Beer, Lda. was joined into Hoply Brewing, and Commercial lead took over from Creative lead: Same tax number");
    expect(opportunity(s, "o2")).toEqual(opportunity(TWO, "o2"));
  });
  it("still finds the joined company by its name and website", () => {
    const s = ok(joinAccounts(TWO, "a2", "a4", "Same tax number", act));
    expect(claim(s, "hoply beer", E, act)).toMatch(/Hoply Brewing is already here/);
    expect(saveAccount(s, { ...emptyAccount("creative-lead"), name: "Other", domain: "www.hoplybeer.example" })).toMatch(/Hoply Brewing is already here/);
    // A legal ending alone is not a name.
    expect(typeof claim(s, "Lda", E, act)).toBe("object");
  });
  it("does not give the number of a joined record to a new company", () => {
    const s = add(ok(joinAccounts(TWO, "a2", "a4", "Same tax number", act)), "Fresh Snacks");
    expect(s.accounts.at(-1)!.id).toBe("a5");
  });
  it("shows opportunities that are open twice", () => {
    expect(doubledOpportunities(TWO, "a2", "a4").map(([x, y]) => [x.id, y.id])).toEqual([["o2", "o4"]]);
    expect(doubledOpportunities(add(S, "Hoply", {}, "Beer partner", "s2-demo"), "a2", "a4")).toEqual([]);
  });
  it("takes a wrong join back, and leaves what came later", () => {
    let s = ok(joinAccounts(TWO, "a2", "a4", "Same tax number", act));
    const id = joinsOf(s, "a2")[0].id;
    s = ok(addOpportunity(s, { accountId: "a2", scope: "s2-demo", title: "Later" }, act));
    expect(separateAccounts(s, id, "", act)).toMatch(/Say why/);
    s = ok(separateAccounts(s, id, "Two tax numbers", act));
    expect(account(s, "a2")).toEqual(account(TWO, "a2"));
    expect(account(s, "a4")).toEqual(account(TWO, "a4"));
    expect(["o2", "o4", "o5"].map((o) => opportunity(s, o).accountId)).toEqual(["a2", "a4", "a2"]);
    expect(joinsOf(s, "a2")).toEqual([]);
    expect(maybeSameAccounts(s, account(s, "a2"))).toEqual([]);
    expect(separateAccounts(s, id, "again", act)).toMatch(/already separate/);
  });
  it("keeps what somebody wrote after the join", () => {
    let s = ok(joinAccounts(TWO, "a2", "a4", "Same tax number", act));
    s = ok(saveAccount(s, { ...account(s, "a2"), parent: "New Parent", aliases: `${account(s, "a2").aliases}, Hoply Bar` }));
    s = ok(separateAccounts(s, joinsOf(s, "a2")[0].id, "Two tax numbers", act));
    expect(account(s, "a2")).toMatchObject({ parent: "New Parent", aliases: "Hoply Bar" });
  });
  it("undoes a chain of joins one by one", () => {
    let s = ok(joinAccounts(TWO, "a2", "a4", "First", act));
    s = ok(joinAccounts(s, "a1", "a2", "Second", act));
    expect(["o1", "o2", "o4"].map((o) => opportunity(s, o).accountId)).toEqual(["a1", "a1", "a1"]);
    expect(saveAccount(s, { ...emptyAccount("creative-lead"), name: "Other", domain: "hoplybeer.example" })).toMatch(/Sunny Drinks is already here/);
    s = ok(separateAccounts(s, joinsOf(s, "a1")[0].id, "No", act));
    s = ok(separateAccounts(s, joinsOf(s, "a2")[0].id, "No", act));
    expect([...s.accounts].sort((a, b) => a.id.localeCompare(b.id))).toEqual(TWO.accounts);
  });
});

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/sponsors", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetCommercial(); resetSettings();
});
afterEach(cleanup);
const saved = () => JSON.parse(localStorage.getItem("fon-commercial-v1")!) as Commercial;
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const show = () => { search = "opportunity=o4"; return render(<WorkspaceProvider><TopBar /><PipelineScreen /></WorkspaceProvider>); };

describe("on the screen", () => {
  it("compares, joins and separates", async () => {
    show();
    await userEvent.type(screen.getByLabelText("New company name"), "Hoply");
    await press("Add");
    expect(screen.getByText(/Maybe the same company/)).toBeTruthy();
    await press("Compare with Hoply Brewing");
    expect(modal().getByText(/becomes one of its other names/)).toBeTruthy();
    await userEvent.click(modal().getByRole("radio", { name: /Keep Hoply Brewing/ }));
    await userEvent.click(modal().getByRole("button", { name: "Join them" }));
    expect(modal().getByText(/Say how you know/)).toBeTruthy();
    fireEvent.change(modal().getByLabelText("How do you know?"), { target: { value: "Same people" } });
    await userEvent.click(modal().getByRole("button", { name: "Join them" }));
    expect(saved().accounts).toHaveLength(3);
    expect(screen.getByRole("heading", { level: 2, name: "Hoply Brewing" })).toBeTruthy();
    await press("Separate Hoply");
    fireEvent.change(modal().getByLabelText(/two companies/), { target: { value: "Two owners" } });
    await userEvent.click(modal().getByRole("button", { name: "Separate them" }));
    expect(saved().accounts).toHaveLength(4);
    expect(screen.getByRole("heading", { level: 2, name: "Hoply" })).toBeTruthy();
    expect(screen.queryByText(/Maybe the same company/)).toBeNull();
  });
});
