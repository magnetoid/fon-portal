import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GuidesScreen } from "@/components/creative/guides";
import { WorkspaceProvider } from "@/components/workspace";
import { syncBusiness } from "@/data/business-sync";
import { addRemark, answer, ask, choose, decisionFor, endGuideLink, guideFile, guidesOf, guideView, saveGuideLink, linksOf, handIn, issueGuide, pieceId, SAMPLE_FILE, saveIdea, saveLesson, saveOutput, savePiece, verifyLesson, type Creative, type Guide, type Lesson } from "@/data/creative";
import { changeCreative, makeWork, resetCreative } from "@/data/creative-store";
import { getGrowth, shownNow } from "@/data/growth-store";
import { addAsset, emptyFile, emptyUse, review } from "@/data/media";
import { changeMedia, getMedia, resetMedia } from "@/data/media-store";
import { signInAs, type Me } from "@/data/me";
import { newBlock, type Page } from "@/data/shared";
import { getShared, resetShared, setShared } from "@/data/shared-store";
import { isBusinessInput, whyNotSaved, type BusinessInput, type SavedBusiness } from "@/data/shared-business";

vi.mock("next/navigation", () => ({ usePathname: () => "/guides", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const ANA = "00000000-0000-4000-8000-00000000000a", BEN = "00000000-0000-4000-8000-00000000000b", LIS = "s2-e03", TODAY = "2026-12-30", at = "2026-12-30T12:00:00.000Z";
const me: Me = { id: ANA, name: "Ana", title: "", isAdmin: true, events: [{ id: LIS, name: "Lis Be Freaks", role: "full" }, { id: "company", name: "Company", role: "full" }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] };
let wrong: string[], db: Map<string, SavedBusiness>, puts: number, asked: string[], stop: () => void;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const now = () => shownNow().creative, mine = { by: ANA, at };
const change = (f: (s: Creative, a: typeof mine) => Creative | string) => expect(changeCreative(f)).toBe("");
const last = <T,>(x: T[]) => x.at(-1)!;
const kinds = () => [...db.values()].map((x) => x.kind).filter((k) => k !== "mediafile").sort();
const idea = (title: string, more = {}) => { change((s, a) => saveIdea(s, { id: "", scope: LIS, stepId: "look", title, text: "", link: "", assetId: "", ...more }, a)); return last(now().ideas); };
const output = () => { change((s) => saveOutput(s, { id: "", scope: LIS, title: "Poster", templateId: "", quantity: 2, channel: "Website", size: "A2", format: "PDF", follows: ["look"] })); return last(now().outputs); };
/** An approved file of the library. */
const file = (name: string) => {
  expect(changeMedia((s, a) => addAsset(s, { name, kind: "image", folderId: "", scope: LIS, ownerId: ANA, credit: "", description: "", tags: [] }, { ...emptyFile(), link: `https://drive.test/${name}.png`, filename: `${name}.png`, use: { ...emptyUse(), channels: ["Website"] } }, a))).toBe("");
  const x = last(getMedia().assets); expect(changeMedia((s, a) => review(s, x.id, 1, "approved", "", a))).toBe(""); return x;
};
const page = (assetId: string, text = "Hello"): Page => ({ id: "p-real-guide", title: "Brand guide", scope: LIS, module: "Creative & Content", updatedAt: at, blocks: [{ ...newBlock("text", text), id: "b1" }, { ...newBlock("image", "Door"), id: "b2", assetId }] });

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetMedia(); resetCreative(); resetShared();
  db = new Map(); wrong = []; puts = 0; asked = [];
  globalThis.fetch = async (to, init) => {
    const url = String(to);
    if (url === "/api/me") return Response.json(me);
    if (url.startsWith("/api/package")) { asked.push(url); return Response.json({ files: [{ name: "Door", n: 1, path: "Files/door.png", kind: "image", size: 2_400_000, note: "", type: "image/png" }], left: [{ name: "Film", n: 1, filename: "", kind: "video", why: "It was withdrawn." }], bytes: 2_400_000, problem: "" }); }
    if (url !== "/api/business") return Response.json([]);
    if (init?.method !== "PUT") return Response.json([...db.values()].filter((x) => !("removed" in x.record)));
    puts++;
    const versions: Record<string, number> = {};
    for (const e of JSON.parse(String(init.body)) as BusinessInput[]) {
      const id = `${e.kind}:${e.kind === "pick" ? `v-${e.record.scope}-${e.record.stepId}-${e.record.n}` : e.record.id as string}`, old = db.get(id);
      const bad = isBusinessInput(e) ? whyNotSaved(e.kind, old?.record ?? null, e.record, ANA) : "This is not complete.";
      if (bad) wrong.push(`${bad} ${JSON.stringify(e)}`);
      versions[id] = (old?.version ?? 0) + 1;
      // A database gives the fields back in an order of its own.
      db.set(id, { id, kind: e.kind, version: versions[id], record: Object.fromEntries(Object.entries(e.record).reverse()) } as unknown as SavedBusiness);
    }
    return Response.json({ versions });
  };
  signInAs(me); stop = syncBusiness(ANA); await tick();
});
afterEach(() => { expect(wrong).toEqual([]); cleanup(); stop(); signInAs(null); vi.useRealTimers(); });

it("shares everything from the first idea to the issued guide, and leaves samples alone", async () => {
  expect(kinds()).toEqual([]);
  const door = file("door"), first = idea("Tiles", { assetId: door.id }), second = idea("Neon");
  change((s, a) => choose(s, first.id, "episode", "", a));
  change((s, a) => addRemark(s, LIS, "look", "Warm", a));
  change((s, a) => ask(s, { scope: LIS, text: "Which blue?", ownerId: BEN, due: null }, a));
  change((s, a) => answer(s, last(s.questions).id, "Dark", a));
  const o = output(); makeWork([], o.id);
  change((s) => handIn(s, getMedia(), pieceId(o.id, 1), door.id));
  const ran = { scope: LIS, assetId: door.id, channel: "Website", market: "Porto", audience: "All", objective: "Sales", from: "2026-12-01", to: "2026-12-07", seen: 1000, hypothesis: "Blue works", lesson: "", id: "" };
  for (const [title, results] of [["Blue", 200], ["Red", 50]] as const) change((s, a) => saveLesson(s, getMedia(), { ...ran, title, results }, a));
  const [blue, red] = now().lessons.slice(-2);
  change((s, a) => verifyLesson(s, blue.id, red.id, "Use blue", a));
  change((s) => savePiece(s, { ...s.pieces.find((p) => p.id === pieceId(o.id, 2))!, copy: "Come", refs: [{ assetId: door.id, pin: 1 }], lessons: [blue.id] }));
  change((s, a) => issueGuide(s, getMedia(), page(door.id), "", TODAY, a));
  await tick(2000);
  expect(kinds()).toEqual(["deliverable", "guide", "idea", "idea", "lesson", "lesson", "pick", "piece", "piece", "question", "remark"]);
  expect([db.has(`pick:v-${LIS}-look-1`), db.has("guide:g-p-real-guide-1")]).toEqual([true, true]);
  const before = puts; await tick(35_000); expect(puts).toBe(before);
  // The next choice and the next guide follow the saved ones, and the finished work shows that it is older.
  change((s, a) => choose(s, second.id, "episode", "More light", a));
  expect([decisionFor(now(), LIS, "look")!.n, now().ideas.filter((x) => x.scope === LIS).map((x) => x.title)]).toEqual([2, ["Tiles", "Neon"]]);
  change((s, a) => issueGuide(s, getMedia(), page(door.id, "New words"), "", TODAY, a));
  await tick(2000);
  expect(guidesOf(now(), "p-real-guide").map((g) => [g.id, g.n])).toEqual([["g-p-real-guide-1", 1], ["g-p-real-guide-2", 2]]);
});

it("refuses a sample file in work that others see", () => {
  const sample = getMedia().assets.find((a) => a.scope === "company")!, o = output(); makeWork([], o.id);
  expect(changeCreative((s, a) => saveIdea(s, { id: "", scope: LIS, stepId: "look", title: "X", text: "", link: "", assetId: sample.id }, a))).toBe(SAMPLE_FILE);
  expect(changeCreative((s) => handIn(s, getMedia(), pieceId(o.id, 1), sample.id))).toBe(SAMPLE_FILE);
});

it("refuses to rewrite a choice, a guide, an answer or a confirmed lesson, and names of others", () => {
  const first = idea("Tiles"); change((s, a) => choose(s, first.id, "episode", "", a));
  const pick = last(now().decisions), as = (kind: "pick" | "question" | "lesson" | "guide" | "idea", old: object | null, next: object, who = ANA) => whyNotSaved(kind, old as never, next as never, who);
  const full = { id: `v-${LIS}-look-1`, ...pick };
  expect([as("pick", null, full), as("pick", null, full, BEN), as("pick", null, { ...full, n: 2 })]).toEqual(["", "This was written under another name.", "Say why the choice changes. Finished work will be checked against it."]);
  expect(as("pick", full, { ...full, title: "Other" })).toMatch(/cannot change/);
  const q = { id: "qabcdef", scope: LIS, text: "Which?", ownerId: BEN, due: null, answer: null, ...mine }, done = { ...q, answer: { text: "This", ...mine } };
  expect([as("question", q, done), as("question", done, { ...done, answer: { text: "That", ...mine } })]).toEqual(["", expect.stringMatching(/cannot change/)]);
  const l: Lesson = { id: "labcdef", scope: LIS, title: "Blue", assetId: "aabcdef", pin: 1, channel: "Website", market: "P", audience: "A", objective: "S", from: "2026-12-01", to: "2026-12-07", seen: 100, results: 20, hypothesis: "H", lesson: "Use it", verified: { againstId: "labcdeg", ...mine }, ...mine };
  expect([as("lesson", { ...l, verified: null }, l), as("lesson", l, { ...l, results: 90 })]).toEqual(["", expect.stringMatching(/cannot change/)]);
  const g = { id: "g-p-x-1", pageId: "p-x", scope: LIS, n: 1, title: "G", blocks: [], files: [], print: "0".repeat(16), note: "", ...mine };
  expect([as("guide", null, g), as("guide", g, { ...g, title: "H" })]).toEqual(["", expect.stringMatching(/cannot change/)]);
});

it("shares a link to one issued version, and keeps what happened to it", async () => {
  const door = file("door"); setShared({ ...getShared(), pages: [...getShared().pages, page(door.id)] });
  change((s, a) => issueGuide(s, getMedia(), page(door.id), "Only for us", TODAY, a));
  const g = last(now().guides), save = (id: string, more = {}) => changeCreative((s, a) => saveGuideLink(s, g, id, { audience: "Print shop", download: true, until: null, ...more }, TODAY, a));
  expect([save("", { audience: " " }), save("", { until: "2026-12-01" })]).toEqual(["Enter who it is for.", "Pick a day that has not passed."]);
  expect(save("")).toBe("");
  expect([now().links?.length, getGrowth().creative.links?.length]).toEqual([1, 1]);
  await tick(2000);
  const [x] = linksOf(now(), g.id);
  expect([kinds(), x.code]).toEqual([["guide", "guidelink"], expect.stringMatching(/^GL-[A-Z0-9]{6}$/)]);
  expect(save(x.id, { until: "2027-02-01" })).toBe(""); await tick(2000);
  render(<WorkspaceProvider><GuidesScreen /></WorkspaceProvider>); await act(() => tick(50));
  fireEvent.click(screen.getByRole("button", { name: /^What they see/ }));
  const box = within(screen.getByRole("dialog", { name: "What Print shop see" }));
  expect([!!box.getByRole("heading", { name: "Brand guide" }), !!box.getByRole("link", { name: /^Open/ }), box.queryByText(/Only for us/), box.queryByText(/Ana/)]).toEqual([true, true, null, null]);
  cleanup();
  change((s, a) => endGuideLink(s, x.id, a)); await tick(2000);
  expect([save(x.id), linksOf(now(), g.id)[0].log.map((l) => l.text)]).toEqual(["This link was switched off. Make a new one.", ["Link made", "Terms changed", "Switched off"]]);
  const r = linksOf(now(), g.id)[0], open = { ...r, revoked: null };
  expect([whyNotSaved("guidelink", open as never, { ...open, guideId: "g-other-1" } as never, ANA), whyNotSaved("guidelink", r as never, open as never, ANA)]).toEqual([expect.stringMatching(/cannot change/), expect.not.stringMatching(/^$/)]);
});

it("shows outside neither who issued a guide, nor an original that is not for them", () => {
  const up = (n: number, name: string) => `https://fon.test/files/0f8fad5b-d9cb-469f-a165-70867728950${n}/${name}`, f = { assetId: "aabcdef", name: "Door", n: 1, filename: "door.png", link: up(1, "door.png"), preview: up(2, "small.jpg") };
  const g: Guide = { id: "g-p-1", pageId: "p", scope: LIS, n: 1, title: "G", print: "", note: "Inside", ...mine, files: [f, { ...f, assetId: "aabcdeg", preview: f.link }, { ...f, assetId: "aabcdeh" }], blocks: [{ ...newBlock("link", "Loose"), url: up(3, "loose.pdf") }, { ...newBlock("link", "Site"), url: "https://fon.example" }] };
  const view = (download: boolean) => guideView(g, { download, until: null }, "Lis", null, (x) => (x.assetId === "aabcdeh" ? "It was withdrawn." : ""));
  expect(view(true).files.map((x) => [x.link, x.preview, x.why])).toEqual([[f.link, f.preview, ""], [f.link, f.link, ""], ["", "", "It was withdrawn."]]);
  expect(view(false).files.map((x) => [x.link, x.preview])).toEqual([["", f.preview], ["", ""], ["", ""]]);
  expect(view(true).blocks.map((b) => b.url)).toEqual([undefined, "https://fon.example"]);
  expect(JSON.stringify(view(true))).not.toMatch(new RegExp(`${ANA}|Inside|pageId`));
});

it("writes a name without a link where the file is not in the package", () => {
  const g = { id: "g", pageId: "p", scope: LIS, n: 1, title: "G", blocks: [], files: [{ assetId: "a", name: "Door", n: 1, filename: "door.png", link: "", preview: "" }], print: "", note: "", ...mine } as Guide;
  expect([guideFile(g, "Lis").includes("Door"), guideFile(g, "Lis").includes("<a ")]).toEqual([true, false]);
});

it("shows what a package has in it before it is downloaded", async () => {
  const door = file("door");
  setShared({ ...getShared(), pages: [...getShared().pages, page(door.id)] });
  change((s, a) => issueGuide(s, getMedia(), page(door.id), "", TODAY, a));
  render(<WorkspaceProvider><GuidesScreen /></WorkspaceProvider>);
  await act(() => tick(50));
  fireEvent.click(screen.getByRole("button", { name: /^Download the files\s*of version 1 of Brand guide/ }));
  await act(() => tick(50));
  const box = within(screen.getByRole("dialog", { name: /Download Brand guide/ }));
  expect([!!box.getByText("door.png"), !!box.getByText(/Film, version 1: It was withdrawn/)]).toEqual([true, true]);
  expect(asked).toEqual(["/api/package?guide=g-p-real-guide-1&kinds=image&list=1"]);
  expect(box.getByRole("link", { name: "Download 1 file, 2.4 MB" }).getAttribute("href")).toBe("/api/package?guide=g-p-real-guide-1&kinds=image");
});
