import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ContributionsScreen } from "@/components/media/contributions";
import { SharedLink } from "@/components/media/shared-link";
import { SharingScreen } from "@/components/media/sharing";
import { WorkspaceProvider } from "@/components/workspace";
import { syncBusiness } from "@/data/business-sync";
import { addAsset, addToTask, addVersion, emptyFile, emptyUse, moveOnShelf, putOnShelf, review, saveFolder, saveIntake, saveSearch, saveShare, setUse, shelfOf, takeOffShelf, toggleFavourite, NO_FILTER, type Asset } from "@/data/media";
import { changeMedia, getMedia, resetMedia } from "@/data/media-store";
import { signInAs, type Me } from "@/data/me";
import { isBusinessInput, whyNotSaved, type BusinessInput, type SavedBusiness } from "@/data/shared-business";

vi.mock("next/navigation", () => ({ usePathname: () => "/media-library", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const ANA = "00000000-0000-4000-8000-00000000000a", BEN = "00000000-0000-4000-8000-00000000000b", LIS = "s2-e03", TODAY = "2026-12-30";
const me: Me = { id: ANA, name: "Ana", title: "", isAdmin: true, events: [{ id: LIS, name: "Lis Be Freaks", role: "full" }, { id: "company", name: "Company", role: "full" }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] };
let db: Map<string, SavedBusiness>, puts: number, asked: { url: string; body: unknown }[], stop: () => void;
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const change = (f: Parameters<typeof changeMedia>[0]) => expect(changeMedia(f)).toBe("");
const web = { ...emptyUse(), channels: ["Website"] }, file = (name: string) => ({ ...emptyFile(), link: `https://drive.test/${name}`, use: web });
const input = (name: string, scope = LIS) => ({ name, kind: "image" as const, folderId: "", scope, ownerId: ANA, credit: "", description: "", tags: [] });
const add = (name: string, scope = LIS) => { change((s, a) => addAsset(s, input(name, scope), file(name), a)); return getMedia().assets.at(-1)!; };
const own = () => getMedia().assets.filter((a) => a.id.length === 7).map((a) => a.name);

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`) });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null })); signInAs(null); resetMedia();
  db = new Map(); puts = 0; asked = [];
  globalThis.fetch = async (to, init) => {
    if (String(to) === "/api/me") return Response.json(me);
    if (init?.method === "POST") { asked.push({ url: String(to), body: JSON.parse(String(init.body)) }); return Response.json({ key: "k".repeat(43) }); }
    if (init?.method !== "PUT") return Response.json([...db.values()].filter((x) => !("removed" in x.record)));
    puts++;
    const versions: Record<string, number> = {};
    for (const e of JSON.parse(String(init.body)) as BusinessInput[]) {
      const id = `${e.kind}:${e.record.id as string}`, old = db.get(id);
      expect(isBusinessInput(e), JSON.stringify(e)).toBe(true);
      expect(whyNotSaved(e.kind, old?.record ?? null, e.record, ANA), JSON.stringify(e)).toBe("");
      versions[id] = (old?.version ?? 0) + 1;
      db.set(id, { id, kind: e.kind, version: versions[id], record: e.record } as unknown as SavedBusiness);
    }
    return Response.json({ versions });
  };
  signInAs(me); stop = syncBusiness(ANA); await tick();
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); });
const kinds = () => [...db.values()].map((x) => x.kind).sort();

it("shares every record of the library, and leaves samples alone", async () => {
  change((s) => saveFolder(s, { id: "", name: "Doors", parentId: "" }));
  const folder = getMedia().folders.at(-1)!.id;
  change((s, a) => addAsset(s, { ...input("Door"), folderId: folder }, file("door"), a));
  const door = getMedia().assets.at(-1)!;
  change((s, a) => review(s, door.id, 1, "approved", "", a));
  change((s) => putOnShelf(s, { assetId: door.id, pin: null, scope: LIS, collection: "Guide", channel: "", note: "" }));
  change((s) => toggleFavourite(s, ANA, door.id));
  change((s) => saveSearch(s, ANA, "Mine", NO_FILTER));
  change((s, a) => saveShare(s, "", { scope: LIS, title: "Doors", audience: "Press", channel: "Website", refs: [{ assetId: door.id, pin: null }], download: false, until: null }, TODAY, a));
  change((s, a) => saveIntake(s, "", { scope: LIS, title: "More doors", wanted: "", party: "Mina", kinds: ["image"], channels: ["Website"], until: null, due: null, ownerId: ANA }, a));
  change((s) => addToTask(s, { scope: LIS, workId: "w-real-1", assetId: door.id, pin: null }));
  await tick(2000);
  expect(kinds()).toEqual(["favourite", "mediafile", "mediafolder", "mediaintake", "mediasearch", "mediashare", "shelfitem", "taskfile"]);
  expect([getMedia().shares.at(-1)!.code, getMedia().intakes.at(-1)!.code]).toEqual([expect.stringMatching(/^SH-[A-Z0-9]{6}$/), expect.stringMatching(/^IN-[A-Z0-9]{6}$/)]);
  // Reading it back changes nothing.
  const before = puts; await tick(2000); expect(puts).toBe(before);
});

it("keeps what points at a sample in this browser", async () => {
  const sample = getMedia().assets.find((a) => a.scope === "company")!;
  change((s) => toggleFavourite(s, ANA, sample.id));
  change((s, a) => addVersion(s, sample.id, file("new"), a));
  await tick(2000);
  expect(kinds()).toEqual([]);
});

it("lets samples step aside where a real file is, and a file go that this person cannot see any more", async () => {
  const before = getMedia().assets.length;
  // A sample shelf still holds its sample files.
  add("Door"); await tick(2000);
  expect(getMedia().assets).toHaveLength(before + 1);
  // The sample idea of this event still shows its picture.
  // A shelf whose file is hidden from this person shows nothing, and nothing breaks.
  const x = getMedia().assets.at(-1)!;
  change((s) => putOnShelf(s, { assetId: x.id, pin: null, scope: LIS, collection: "Guide", channel: "", note: "" }));
  await tick(2000);
  expect([getMedia().assets.filter((a) => a.scope === LIS).map((a) => a.name), getMedia().assets.some((a) => a.scope === "company")]).toEqual([["Painted street", "Door"], true]);
  db.delete(`mediafile:${x.id}`); await tick(31_000);
  expect([own(), shelfOf(getMedia(), LIS).some((i) => i.assetId === x.id)]).toEqual([[], false]);
});

it("remembers the order of a shelf and what was taken off", async () => {
  for (const n of ["A", "B", "C"]) { const a = add(n); change((s) => putOnShelf(s, { assetId: a.id, pin: null, scope: LIS, collection: "Guide", channel: "", note: "" })); }
  const names = () => shelfOf(getMedia(), LIS).filter((i) => i.collection === "Guide").map((i) => getMedia().assets.find((a) => a.id === i.assetId)!.name);
  const third = shelfOf(getMedia(), LIS).at(-1)!;
  change((s) => moveOnShelf(s, third.id, -1));
  await tick(2000); await tick(31_000);
  expect(names()).toEqual(["A", "C", "B"]);
  change((s) => takeOffShelf(s, third.id));
  await tick(2000);
  expect([names(), "removed" in db.get(`shelfitem:${third.id}`)!.record]).toEqual([["A", "B"], true]);
});

it("refuses to rewrite a version, a review or a wider use", () => {
  const a = add("Door"), at = "2026-12-30T12:00:00.000Z", why = (old: Asset | null, next: Asset, who = ANA) => whyNotSaved("mediafile", old, next, who);
  const v = a.versions[0], ok = { ...a, versions: [{ ...v, review: { answer: "approved" as const, note: "", by: ANA, at } }] };
  expect([why(a, ok), why(a, ok, BEN)]).toEqual(["", "This was written under another name."]);
  expect(why(ok, { ...ok, versions: [{ ...ok.versions[0], link: "https://drive.test/other" }] })).toMatch(/cannot change/);
  expect(why(ok, { ...ok, versions: [{ ...ok.versions[0], use: { ...web, channels: ["Website", "Print"] } }] })).toBe("A wider use needs a new review.");
  expect(why(ok, { ...ok, versions: [{ ...ok.versions[0], review: null }] })).toMatch(/cannot change/);
  // An answer can come before the first save, under one's own name.
  expect([why(null, ok), why(null, ok, BEN)]).toEqual(["", "This was written under another name."]);
  change((s, x) => review(s, a.id, 1, "approved", "", x));
  const was = getMedia().assets.at(-1)!;
  change((s, x) => setUse(s, a.id, { ...web, channels: ["Website", "Print"] }, x));
  expect(why(was, getMedia().assets.at(-1)!)).toBe("");
});

it("makes an address for a real link only, and shows it once", async () => {
  const a = add("Door");
  change((s, x) => review(s, a.id, 1, "approved", "", x));
  change((s, x) => saveShare(s, "", { scope: LIS, title: "Doors", audience: "Press", channel: "Website", refs: [{ assetId: a.id, pin: null }], download: false, until: null }, TODAY, x));
  render(<WorkspaceProvider><SharingScreen /></WorkspaceProvider>);
  await act(() => tick(50));
  const buttons = screen.getAllByRole("button", { name: "Get the address" });
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]);
  fireEvent.click(screen.getByRole("button", { name: "Make the link" }));
  await act(() => tick(50));
  expect(screen.getByLabelText<HTMLInputElement>("Address").value).toBe(`${location.origin}/shared#${"k".repeat(43)}`);
  expect(asked).toEqual([{ url: "/api/media/link", body: { kind: "mediashare", id: getMedia().shares.at(-1)!.id } }]);
  cleanup();
  // A receipt has to say who really sent the files, so staff cannot send them for somebody.
  change((s, x) => saveIntake(s, "", { scope: LIS, title: "More doors", wanted: "", party: "Mina", kinds: ["image"], channels: ["Website"], until: null, due: null, ownerId: ANA }, x));
  render(<WorkspaceProvider><ContributionsScreen /></WorkspaceProvider>);
  await act(() => tick(50));
  const panel = within(screen.getByRole("region", { name: "More doors" }));
  fireEvent.click(panel.getByRole("button", { name: "What they see" }));
  expect([panel.getByText(/Only Mina can send files/).textContent !== "", panel.getByLabelText<HTMLInputElement>("Name for the credit").closest("fieldset")!.disabled]).toEqual([true, true]);
});

it("opens a link for somebody without an account, and sends their files", async () => {
  vi.useRealTimers();
  const view = { code: "IN-1", title: "Photos of the doors", wanted: "All doors", party: "Mina", kinds: ["image"], channels: ["Website"], until: null, due: null, contact: "Eva", closed: false, receipts: [] as object[] };
  let refuse = true; const sent: { key: string; send?: { files: { name: string; link: string }[] } }[] = [];
  globalThis.fetch = async (to, init) => {
    const url = String(to), headers = new Headers(init?.headers);
    if (url.startsWith("/api/files")) {
      expect(headers.get("x-fon-link")).toBe("secret");
      if (init?.method === "PUT") return Response.json({ have: 5 });
      const body = JSON.parse(String(init?.body)) as { name?: string };
      if (body.name === "bad.jpg" && refuse) return Response.json({ error: "This request has 2 GB already." }, { status: 422 });
      return Response.json({ id: `0f8fad5b-d9cb-469f-a165-7086772895${body.name === "bad.jpg" ? "01" : "02"}` });
    }
    const body = JSON.parse(String(init?.body)) as (typeof sent)[number];
    sent.push(body);
    if (body.key !== "secret") return Response.json({ error: "This link is not open." }, { status: 404 });
    return Response.json({ kind: "intake", view: body.send ? { ...view, receipts: [{ code: "RC-7", at: "2026-12-30T12:00:00.000Z", credit: "Mina", files: body.send.files.map((f, i) => ({ id: `x${i}`, name: f.name, kind: "image", state: "waiting", note: "", replaced: false })) }] } : view });
  };
  location.hash = "#wrong";
  render(<SharedLink />);
  expect(await screen.findByRole("heading", { name: "This page is not open" })).toBeTruthy();
  location.hash = "#secret"; fireEvent(window, new HashChangeEvent("hashchange"));
  expect(await screen.findByRole("heading", { name: "Photos of the doors" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Choose your files"), { target: { files: [new File(["bytes"], "bad.jpg"), new File(["bytes"], "blue_door.jpg")] } });
  expect((await screen.findByRole("alert")).textContent).toBe("This request has 2 GB already.");
  await waitFor(() => expect(screen.getByLabelText<HTMLInputElement>("Name of the file").value).toBe("blue door"));
  refuse = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.getAllByLabelText("Name of the file")).toHaveLength(2));
  fireEvent.click(screen.getByLabelText(/I may give FoN these files/));
  fireEvent.click(screen.getByRole("button", { name: "Send the files" }));
  expect((await screen.findByRole("status")).textContent).toBe("Thank you. Your receipt is RC-7. Eva looks at the files next, and this page shows the answer.");
  expect(sent.at(-1)!.send!.files.map((f) => f.name)).toEqual(["blue door", "bad"]);
  location.hash = "";
});
