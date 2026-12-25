import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorksheetScreen } from "@/components/commercial/worksheet";
import { PortalScreen } from "@/components/portal/portal-screen";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { SAMPLE_CASES } from "@/data/cases";
import { resetCases } from "@/data/cases-store";
import type { Commercial, R } from "@/data/commercial";
import { EMPTY_COMMERCIAL, SAMPLE_COMMERCIAL as S } from "@/data/commercial-sample";
import { resetCommercial } from "@/data/commercial-store";
import { resetPortal } from "@/data/portal-store";
import { resetSettings } from "@/data/settings-store";
import { addRows, annexChanges, annexesOf, annexFor, annexProblems, annexRows, editRow, freezeAnnex, removeParty, removeRow, rowProblem, saveParty, setRole, sheetOf, WORK_LIST } from "@/data/worksheet";

const E3 = "s2-e03";
const act = { by: "commercial-lead", at: "2026-12-24T12:00:00.000Z" };
const ok = (r: R): Commercial => { if (typeof r === "string") throw new Error(r); return r; };
const sheet = (s: Commercial) => sheetOf(s, E3);
const named = (s: Commercial, work: string) => sheet(s).rows.find((r) => r.work === work)!;
const freeze = (s: Commercial, id = "p1") => freezeAnnex(s, E3, id, annexesOf(sheet(s), id).length, annexRows(sheet(s), id), act);

describe("the worksheet", () => {
  it("starts with FoN and a partner without a name, and gives nobody work", () => {
    const s = ok(addRows(EMPTY_COMMERCIAL, "s2-demo", [{ group: "Stage", work: "Backline" }]));
    const x = sheetOf(s, "s2-demo");
    expect(x.parties.map((p) => p.name)).toEqual(["FoN", ""]);
    expect(x.rows[0].roles).toEqual({});
    expect(rowProblem(x.rows[0], x.parties)).toBe("Nobody does this yet");
    expect(addRows(s, "s2-demo", [{ group: "stage", work: " backline " }])).toMatch(/already/);
    expect(addRows(s, "s2-demo", [])).toMatch(/at least one/);
    expect(sheetOf(s, E3).rows).toEqual([]);
  });
  it("lists no work twice inside one group", () => {
    for (const g of WORK_LIST) expect(new Set(g.items).size).toBe(g.items.length);
  });
  it("asks who decides when two do the same work", () => {
    const s = setRole(S, E3, named(S, "Fencing").id, "fon", "R");
    expect(rowProblem(named(s, "Fencing"), sheet(s).parties)).toBe("2 do this. Write who decides");
    expect(annexProblems(sheet(s), "p1")).toEqual(["Fencing: 2 do this. Write who decides."]);
  });
  it("refuses a second column for one partner, and a case from another event", () => {
    expect(saveParty(S, SAMPLE_CASES, E3, { id: "", name: "Casa", caseId: "c6" })).toMatch(/already has a column/);
    expect(saveParty(S, SAMPLE_CASES, E3, { id: "", name: "Casa", caseId: "c7" })).toMatch(/of this event/);
    expect(saveParty(S, SAMPLE_CASES, E3, { id: "p1", name: "Other", caseId: "" })).toMatch(/already has an annex/);
  });
  it("takes only a full https link", () => {
    const r = named(S, "Fencing");
    expect(editRow(S, E3, r.id, { ...r, link: "http://x.example" })).toMatch(/https/);
    expect(named(ok(editRow(S, E3, r.id, { ...r, link: "https://drive.example/a" })), "Fencing").link).toBe("https://drive.example/a");
  });
});

describe("the annex", () => {
  it("holds only this partner's lines, and nothing meant for staff or about others", () => {
    const a = annexFor(S, "c6")!;
    expect(a.rows.map((r) => r.work)).toContain("Cleaning and waste");
    expect(a.rows.find((r) => r.work === "Cleaning and waste")!.other).toBe(true);
    const text = JSON.stringify(a);
    for (const hidden of ["Harbour", "second price", "production-lead", "remark", "ownerId", "link"]) expect(text).not.toContain(hidden);
  });
  it("stays as it was when the worksheet changes, and names the difference", () => {
    const before = annexFor(S, "c6")!;
    const s = removeRow(setRole(S, E3, named(S, "Local security").id, "p1", "C"), E3, named(S, "Fencing").id);
    expect(annexFor(s, "c6")).toBe(before);
    expect(annexChanges(before.rows, annexRows(sheet(s), "p1"))).toEqual(["Added: Signs for visitors", "Removed: Fencing", "Local security: R is now C"]);
  });
  it("is numbered, is not made twice, and needs what was on the screen", () => {
    const s = ok(freeze(S));
    expect(annexesOf(sheet(s), "p1").map((a) => a.n)).toEqual([1, 2]);
    expect(freeze(s)).toMatch(/Nothing changed since annex 2/);
    const read = annexRows(sheet(S), "p1");
    const moved = setRole(S, E3, named(S, "Fencing").id, "p1", "I");
    expect(freezeAnnex(moved, E3, "p1", 1, read, act)).toMatch(/has changed/);
    expect(freezeAnnex(s, E3, "p1", 1, annexRows(sheet(s), "p1"), act)).toMatch(/has changed/);
  });
  it("waits until every line is settled and the partner is known", () => {
    expect(freeze(S, "p2")).toMatch(/Artwork for signs and branding: Nobody does this yet/);
    const s = ok(addRows(EMPTY_COMMERCIAL, E3, [{ group: "Stage", work: "Backline" }]));
    expect(freeze(setRole(s, E3, "w1", "p1", "R"))).toMatch(/Choose the partner/);
  });
  it("does not carry the name of another partner", () => {
    const r = named(S, "Fencing");
    const s = ok(editRow(S, E3, r.id, { ...r, note: "Same as harbour arts collective" }));
    expect(freeze(s)).toMatch(/names Harbour Arts Collective/);
    expect(typeof freeze(ok(editRow(S, E3, r.id, { ...r, note: "Casa do Cais brings the gates" })))).toBe("object");
  });
  it("stays when the column is removed, and a new column does not take its place", () => {
    const s = ok(removeParty(S, E3, "p1"));
    expect(annexFor(s, "c6")!.n).toBe(1);
    expect(named(s, "Fencing").roles).toEqual({ fon: "I" });
    const next = sheet(ok(saveParty(ok(removeParty(s, E3, "p2")), SAMPLE_CASES, E3, { id: "", name: "New partner", caseId: "" }))).parties.at(-1)!;
    expect(next.id).toBe("p2");
    expect(annexesOf(sheet(s), next.id)).toEqual([]);
  });
});

let search = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/responsibilities", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  search = "";
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  resetCommercial(); resetCases(); resetSettings(); resetPortal();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode) => render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>);
const saved = () => JSON.parse(localStorage.getItem("fon-commercial-v1")!) as Commercial;
const dialog = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

it("adds chosen and own lines, then settles one in the table", async () => {
  show(<WorksheetScreen />);
  await press("Add work");
  await userEvent.click(dialog().getByLabelText("Backline"));
  fireEvent.change(dialog().getByLabelText("One on each line"), { target: { value: "Boat for the crew\n" } });
  await userEvent.click(dialog().getByRole("button", { name: "Add to the worksheet" }));
  expect(sheet(saved()).rows.slice(-2).map((r) => [r.work, r.roles])).toEqual([["Backline", {}], ["Boat for the crew", {}]]);
  await userEvent.selectOptions(screen.getByLabelText("Backline: Casa do Cais"), "R");
  expect(named(saved(), "Backline").roles).toEqual({ p1: "R" });
});

it("freezes the next annex after it was read", async () => {
  show(<WorksheetScreen />);
  const panel = within(screen.getByRole("region", { name: "Casa do Cais" }));
  expect(panel.getByText(/changed after annex 1: Added: Signs for visitors/)).toBeTruthy();
  await userEvent.click(panel.getByRole("button", { name: /Read and freeze annex 2/ }));
  expect(dialog().getByText("Signs for visitors")).toBeTruthy();
  await userEvent.click(dialog().getByRole("button", { name: "Freeze annex 2" }));
  expect(annexFor(saved(), "c6")!.n).toBe(2);
  expect(screen.queryByRole("button", { name: /Read and freeze annex/ })).toBeNull();
});

it("shows a Local Hero the frozen annex in the portal, and not the worksheet", async () => {
  show(<PortalScreen />);
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "Local Hero");
  const part = within(screen.getByRole("region", { name: "Your part of the work" }));
  expect(part.getByText("Fencing")).toBeTruthy();
  expect(part.queryByText("Signs for visitors")).toBeNull();
  expect(document.body.textContent).not.toContain("Harbour Arts Collective");
  expect(document.body.textContent).not.toContain("second price");
});
