import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArchiveScreen } from "@/components/archive/archive-screen";
import { ClosingScreen } from "@/components/finance/closing";
import { NewEpisode } from "@/components/setup/new-episode";
import { TopBar } from "@/components/top-bar";
import { MyWork } from "@/components/work/my-work";
import { WorkspaceProvider } from "@/components/workspace";
import { archiveBlocks, archiveEpisode, archiveOf, bringBack, copySetup, openTasks, saveRecord, type Around } from "@/data/archive";
import { resetCases } from "@/data/cases-store";
import { SAMPLE_CASES } from "@/data/cases";
import { episodeChoices, homeEpisodes, searchItems } from "@/data/dashboard";
import { EMPTY_FINANCE, type Closing } from "@/data/finance";
import { SAMPLE_SOURCES } from "@/data/finance-sample";
import { resetFinance } from "@/data/finance-store";
import { checkEpisode, newEpisode, SAMPLE_EPISODES, scopesOf, type Episode, type Setup } from "@/data/setup";
import { resetSetup, saveSetup } from "@/data/setup-store";
import { SAMPLE_WEBSITE } from "@/data/website-sample";
import { SAMPLE_WORK, scopeLabel } from "@/data/work";
import { addWork, resetWork } from "@/data/work-store";

const act = { by: "creative-lead", at: "2026-12-24T12:00:00.000Z" };
const today = "2026-12-24";
const [club] = SAMPLE_EPISODES;
const over: Episode = { ...newEpisode("old"), status: "active", code: "S2/E01", name: "Autumn Night", formatId: "venue", date: "2026-10-10", scope: ["event-budget"] };
const closing = { scope: "old", n: 1, cutoff: today, report: { lines: [], income: [], fees: 0, tax: 0, result: 0, groups: [], noRate: [] }, exceptions: [], ...act, reopened: null } as Closing;
const around = (change: Partial<Around> = {}): Around => {
  const episodes = [...SAMPLE_EPISODES, over];
  return { episodes, finance: { ...EMPTY_FINANCE, closings: [closing] }, sources: { ...SAMPLE_SOURCES, episodes }, cases: SAMPLE_CASES, work: SAMPLE_WORK, website: SAMPLE_WEBSITE, today, ...change };
};
const ok = (e: Episode | string): Episode => { if (typeof e === "string") throw new Error(e); return e; };
const held = { kind: "held" as const, note: "A good night", link: "", seen: 0 };

describe("moving an episode to the archive", () => {
  it("keeps the record, and takes it out of every choice", () => {
    const e = ok(archiveEpisode(around(), "old", held, act));
    expect(e).toMatchObject({ status: "archived", code: "S2/E01", archived: { kind: "held", openTasks: 0, from: "portal" } });
    const all = [...SAMPLE_EPISODES, e];
    expect(episodeChoices(all).some((x) => x.id === "old")).toBe(false);
    expect(scopesOf(all).some((x) => x.id === "old")).toBe(false);
    expect(homeEpisodes(all, today).dated).toEqual([]);
    expect(scopeLabel(scopesOf(all), "old")).toBe("Autumn Night");
    expect(searchItems("full", all, "all", "autumn")[0]).toMatchObject({ href: "/archive?episode=old" });
    expect(archiveOf(all, "held").map((x) => x.name)).toEqual(["Autumn Night", "Sample Warehouse Night"]);
    expect(archiveOf(all, "never").map((x) => x.name)).toEqual(["Sample Boat Party"]);
  });
  it("asks for a past date and closed figures before it counts as a past event", () => {
    const text = (e: Partial<Episode>, a: Partial<Around> = {}) => archiveBlocks({ ...over, ...e }, "held", around(a)).map((b) => b.text).join(" ");
    expect(text({})).toBe("");
    expect(text({ date: null })).toMatch(/Enter the date/);
    expect(text({ date: today })).toMatch(/Archive it afterwards/);
    expect(text({}, { finance: EMPTY_FINANCE })).toMatch(/Close the episode in Finance/);
    expect(text({}, { finance: { ...EMPTY_FINANCE, closings: [{ ...closing, reopened: { ...act, reason: "late bill" } }] } })).toMatch(/Close the episode in Finance/);
  });
  it("does not leave people outside, or a public page, behind", () => {
    const lisbon = SAMPLE_EPISODES[1];
    const text = archiveBlocks(lisbon, "never", around()).map((b) => b.text).join(" ");
    expect(text).toMatch(/cases are still going on/);
    expect(text).toMatch(/in Finance\. Settle/);
    expect(text).toMatch(/public page/);
    expect(archiveBlocks(over, "never", around())).toEqual([]);
  });
  it("keeps one open episode, and says how many tasks stay open", () => {
    expect(archiveBlocks(over, "held", around({ episodes: [over] }))[0].text).toMatch(/only open episode/);
    const work = [...SAMPLE_WORK, { ...SAMPLE_WORK.find((i) => i.type === "task" && i.status !== "done")!, id: "x1", scope: "old" }];
    expect(archiveEpisode(around({ work }), "old", held, act)).toMatch(/now 1 open tasks/);
    expect(ok(archiveEpisode(around({ work }), "old", { ...held, seen: 1 }, act)).archived!.openTasks).toBe(1);
    expect(archiveEpisode(around(), "old", { ...held, note: " " }, act)).toMatch(/worth remembering/);
  });
  it("opens again with a reason, but only what was worked on here", () => {
    const e = ok(archiveEpisode(around(), "old", held, act));
    expect(bringBack(e, "", act)).toMatch(/why/);
    const again = ok(bringBack(e, "Wrong button", act));
    expect(again.status).toBe("active");
    expect(again.archived).toBeUndefined();
    expect(again.log!.map((x) => x.text)).toEqual(["Archived as a past event", "Opened again: Wrong button"]);
    expect(bringBack(SAMPLE_EPISODES.at(-1)!, "Try", act)).toMatch(/Only an episode/);
  });
});

describe("an older record", () => {
  const input = { kind: "held" as const, name: "First Night", code: "s1/e01", formatId: "club", venue: "", city: "", date: "2025-05-01", note: "From the poster", link: "" };
  it("needs a real date, a free ID and a source", () => {
    const save = (change: Partial<typeof input> = {}, id = "n") => saveRecord(SAMPLE_EPISODES, id, { ...input, ...change }, today, act);
    expect(ok(save())).toMatchObject({ code: "S1/E01", status: "archived" });
    expect(save({ code: "S2/E03" })).toMatch(/already belongs/);
    expect(save({ date: today })).toMatch(/before today/);
    expect(save({ note: "" })).toMatch(/where it comes from/);
    expect(save({ link: "http://x.example" })).toMatch(/https/);
    expect(save({}, "s2-e03")).toMatch(/worked on here/);
  });
  it("keeps its ID for good", () => {
    expect(checkEpisode({ ...newEpisode("n"), name: "New", code: "S1/E90" }, SAMPLE_EPISODES)).toMatch(/already belongs/);
  });
});

it("copies the way of working, and nothing that was agreed or happened", () => {
  const all = copySetup({ ...club, ownerId: "creative-lead", raci: { "a|Venue": "R" }, parties: ["FoN", "Old partner"], date: "2026-01-01" }, "n", ["work", "holders", "rights"]);
  expect(all).toMatchObject({ status: "draft", formatId: "club", dealId: "venue", scope: club.scope, copiedFrom: "Club Takeover, S2/DEMO" });
  expect(all).toMatchObject({ name: "", code: "", date: null, venue: "", city: "", ownerId: "", capacity: null, raci: {}, parties: ["FoN", "Local partner"] });
  expect(all.illustrative).toBeUndefined();
  expect(all.plan.streams.bar).toMatchObject({ holder: "Venue", share: 25, payDay: 14, value: 0 });
  expect([all.plan.costs, all.plan.advances, all.plan.fee]).toEqual([[], [], 0]);
  const least = copySetup(club, "n", []);
  expect([least.scope, least.holders, least.dealId]).toEqual([[], {}, ""]);
});

let search = "";
const push = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => "/archive", useRouter: () => ({ push, replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T12:00:00Z") });
  search = "";
  push.mockClear();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear();
  resetSetup(); resetWork(); resetCases(); resetFinance();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const show = (element: React.ReactNode) => { cleanup(); return render(<WorkspaceProvider><TopBar />{element}</WorkspaceProvider>); };
const saved = () => (JSON.parse(localStorage.getItem("fon-setup-v1")!) as Setup).episodes;
const dialog = () => within([...document.querySelectorAll<HTMLElement>("dialog.modal")].at(-1)!);
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

it("archives an idea, hides its tasks, and brings both back", async () => {
  saveSetup("episodes", { ...over, date: null });
  addWork({ type: "task", title: "Ask for the harbour permit", scope: "old", department: "Production", ownerId: "creative-lead" });
  show(<ArchiveScreen />);
  await press("Archive Autumn Night");
  expect(dialog().getByText(/1 task is still open/)).toBeTruthy();
  fireEvent.change(dialog().getByLabelText("Why it did not open"), { target: { value: "No permit" } });
  await userEvent.click(dialog().getByRole("button", { name: "Move to the archive" }));
  expect(screen.getByRole("region", { name: "Never opened" }).textContent).toContain("Autumn Night");
  expect(within(screen.getByLabelText("Episode")).queryByText("Autumn Night")).toBeNull();
  show(<MyWork />);
  expect(screen.queryByText("Ask for the harbour permit")).toBeNull();
  show(<ArchiveScreen />);
  await press("Open again: Autumn Night");
  fireEvent.change(dialog().getByLabelText("Why"), { target: { value: "The permit came" } });
  await userEvent.click(dialog().getByRole("button", { name: "Open again" }));
  expect(saved().find((e) => e.id === "old")!.status).toBe("active");
  expect(openTasks(JSON.parse(localStorage.getItem("fon-work-v1")!), "old")).toBe(1);
});

it("lists what to finish first, and changes nothing until then", async () => {
  show(<ArchiveScreen />);
  await press("Archive Lis Be Freaks");
  expect(dialog().getByText("First finish this")).toBeTruthy();
  fireEvent.change(dialog().getByLabelText("Why it did not open"), { target: { value: "x" } });
  await userEvent.click(dialog().getByRole("button", { name: "Move to the archive" }));
  expect(dialog().getByRole("alert")).toBeTruthy();
  expect(screen.getAllByRole("region", { name: "Move an episode here" })[0].textContent).toContain("Lis Be Freaks");
});

it("starts a draft from an archived setup, and the draft says so", async () => {
  saveSetup("episodes", ok(archiveEpisode(around(), "old", held, act)));
  show(<ArchiveScreen />);
  await press("Use for a new episode: Autumn Night");
  await userEvent.click(dialog().getByRole("button", { name: "Start the draft" }));
  const draft = saved().find((e) => e.status === "draft")!;
  expect(draft).toMatchObject({ name: "", formatId: "venue", scope: ["event-budget"] });
  expect(push).toHaveBeenCalledWith(`/setup?view=new&draft=${draft.id}`);
  search = `draft=${draft.id}`;
  show(<NewEpisode />);
  expect(screen.getByText(/follows the setup of Autumn Night, S2\/E01/)).toBeTruthy();
});

it("lets other staff read the archive only, and Finance opens it without changes", async () => {
  show(<ArchiveScreen />);
  await userEvent.selectOptions(screen.getByLabelText("Preview as role"), "Creative");
  expect(screen.getByRole("region", { name: "Sample Boat Party" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /Archive|Change|older/ })).toBeNull();
  saveSetup("episodes", { ...ok(archiveEpisode(around(), "old", held, act)) });
  search = "episode=old";
  show(<ClosingScreen />);
  expect(screen.getByText(/can only be read/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Close/ })).toBeNull();
});
