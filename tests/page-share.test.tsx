import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Frame } from "@/components/frame";
import { SharedPageScreen } from "@/components/shared/page-share";
import { PagesScreen } from "@/components/shared/pages";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { block } from "@/data/media";
import { SAMPLE_MEDIA as M } from "@/data/media-sample";
import { resetMedia } from "@/data/media-store";
import { editLink, heldParts, isBehind, linkState, makeLink, publishAgain, readLink, switchOff, type LinkInput, type PageLink } from "@/data/page-share";
import { resetSettings } from "@/data/settings-store";
import { SAMPLE_SHARED as S, type Block, type Page, type Shared } from "@/data/shared";
import { removePage, resetShared } from "@/data/shared-store";

const act = { by: "creative-lead", at: "2026-12-26T10:00:00.000Z" };
const today = "2026-12-26";
const ok = <T,>(r: T | string) => { if (typeof r === "string") throw new Error(r); return r as T; };
const handover = S.pages.find((p) => p.id === "p-handover")!;
const guide = S.pages.find((p) => p.id === "p-guide")!;
const terms: LinkInput = { audience: " Venue ", channel: "", download: false, until: null };
const file = (id: string, assetId: string, pin: number | null = null): Block => ({ id, type: "image", text: "", assetId, pin });
const make = (page: Page, input: Partial<LinkInput> = {}) => ok(makeLink([], page, { ...terms, ...input }, today, act));
const seen = (x: PageLink, page: Page, day = today, m = M) => { const r = readLink(m, x, page, day); if (!r.open) throw new Error("closed"); return r; };

describe("rules", () => {
  it("asks who it is for, what files are for, and a day that has not passed", () => {
    expect(makeLink([], handover, { ...terms, audience: " " }, today, act)).toMatch(/who it is for/);
    expect(makeLink([], guide, terms, today, act)).toMatch(/what they are used for/);
    expect(makeLink([], handover, { ...terms, until: "2026-12-25" }, today, act)).toMatch(/has not passed/);
    expect(makeLink([], { ...handover, blocks: [{ id: "x", type: "text", text: " " }] }, terms, today, act)).toMatch(/Write something/);
    expect(make(handover)[0]).toMatchObject({ code: "PG-001", audience: "Venue", copy: { n: 1 } });
  });
  it("shows the published copy, not the page being written", () => {
    const all = make(handover);
    const edited = { ...handover, blocks: handover.blocks.map((b) => (b.id === "b1" ? { ...b, text: "Secret draft" } : b)) };
    expect(JSON.stringify(readLink(M, all[0], edited, today))).not.toContain("Secret draft");
    expect([isBehind(all[0], handover), isBehind(all[0], edited)]).toEqual([false, true]);
    expect(publishAgain(all, "pl1", handover, act)).toMatch(/newest/);
    const [next] = ok(publishAgain(all, "pl1", edited, act));
    expect([next.copy.n, seen(next, edited).parts[0].text, next.code]).toEqual([2, "Secret draft", "PG-001"]);
  });
  it("applies the use of the link to every file, and does not name what is held back", () => {
    const page = { ...guide, blocks: [...guide.blocks, file("own", "a2"), file("web", "a4"), { id: "ext", type: "image", text: "From an address", url: "https://example.com/x.png" } as Block] };
    const crowd = M.assets.find((a) => a.id === "a4")!;
    const [print] = make(page, { channel: "Print" });
    expect(heldParts(M, print, page.scope, today).map((h) => [h.id, h.why])).toEqual([["web", "Not permitted for Print."], ["ext", expect.stringMatching(/not in the library/)]]);
    const text = JSON.stringify(seen(print, page));
    expect([text.includes(crowd.name), text.includes("example.com"), text.includes("Painted street")]).toEqual([false, false, true]);
    const [web] = make(page, { channel: "Website" });
    expect(seen(web, page).parts.map((p) => p.id)).toContain("web");
    // The permission ends while the link is open.
    expect(seen(web, page, "2027-02-01").parts.map((p) => p.id)).not.toContain("web");
  });
  it("holds back another episode's file and a withdrawn one, and gives the original only with download", () => {
    const [x] = make(guide, { channel: "Print" });
    expect(seen(x, guide).parts.at(-1)).toMatchObject({ link: "", file: { name: "Painted street" } });
    expect(seen(ok(editLink([x], "pl1", { ...terms, channel: "Print", download: true }, today, act))[0], guide).parts.at(-1)!.link).toMatch(/^https:/);
    expect(heldParts(M, x, "s2-demo", today)[0].why).toMatch(/another episode/);
    const gone = ok(block(M, "a2", "withdrawn", "The artist asked", act));
    expect(seen(x, guide, today, gone).parts.some((p) => p.file)).toBe(false);
  });
  it("closes after the last day, when switched off, and without its page", () => {
    const all = make(handover, { until: "2026-12-28" });
    expect([linkState(all[0], "2026-12-28"), linkState(all[0], "2026-12-29")]).toEqual(["open", "ended"]);
    const off = switchOff(all, "pl1", act);
    expect(linkState(off[0], today)).toBe("off");
    expect(readLink(M, off[0], handover, today)).toEqual({ open: false });
    expect(readLink(M, all[0], undefined, today)).toEqual({ open: false });
    expect(editLink(off, "pl1", terms, today, act)).toMatch(/switched off/);
    expect(publishAgain(off, "pl1", guide, act)).toMatch(/switched off/);
    expect(switchOff(off, "pl1", act)[0].log).toHaveLength(2);
  });
});

let search = "", path = "/pages";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-26T12:00:00Z") });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  search = "page=p-handover"; path = "/pages";
  localStorage.clear(); resetShared(); resetMedia(); resetSettings();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });
const show = () => { cleanup(); render(<WorkspaceProvider><TopBar /><PagesScreen /></WorkspaceProvider>); };
const read = (code: string) => { cleanup(); search = `link=${code}`; path = "/shared-page"; render(<WorkspaceProvider><Frame><SharedPageScreen /></Frame></WorkspaceProvider>); };
const saved = () => (JSON.parse(localStorage.getItem("fon-shared-v1")!) as Shared).links!;
const box = () => within(screen.getByRole("region", { name: "Shared outside" }));
const modal = () => within(document.querySelector<HTMLElement>("dialog.modal")!);

it("shares a page, publishes a change and switches the link off", async () => {
  show();
  expect(box().getByText("Nobody outside can read this page.")).toBeTruthy();
  await userEvent.click(box().getByRole("button", { name: "Share this page" }));
  expect(modal().queryByLabelText("What the files are used for")).toBeNull();
  fireEvent.change(modal().getByLabelText("For whom"), { target: { value: "The venue" } });
  await userEvent.click(modal().getByRole("button", { name: "Share" }));
  expect(box().getByRole("link", { name: /What they see/ }).getAttribute("href")).toBe("/shared-page?link=PG-002");
  expect(box().queryByRole("button", { name: /Publish the changes/ })).toBeNull();
  fireEvent.change(screen.getAllByLabelText("Heading")[0], { target: { value: "Before the doors open" } });
  expect(box().getByText(/They still see version 1/)).toBeTruthy();
  await userEvent.click(box().getByRole("button", { name: /Publish the changes/ }));
  expect(saved().at(-1)!.copy).toMatchObject({ n: 2 });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  await userEvent.click(box().getByRole("button", { name: /Switch off/ }));
  expect(box().getByText("Switched off", { selector: ".badge" })).toBeTruthy();
  expect(box().queryByRole("link", { name: /What they see/ })).toBeNull();
});

it("gives the reader the page alone, without comments, menus or names of files held back", () => {
  read("PG-001");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Opening guide");
  expect(screen.queryByRole("navigation")).toBeNull();
  expect(screen.queryByText(/People will ask/)).toBeNull();
  expect(screen.getByText("The street where the night begins")).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Download/ })).toBeNull();
  read("PG-404");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("This page is not open");
});

it("lets Creative see the links but not share, and drops links with the page", async () => {
  search = "page=p-guide";
  show();
  await userEvent.selectOptions(screen.getByRole("combobox", { name: /role/i }), "Creative");
  expect(box().getByRole("link", { name: /What they see/ })).toBeTruthy();
  expect(box().queryByRole("button")).toBeNull();
  removePage("p-guide");
  expect(saved()).toEqual([]);
});
