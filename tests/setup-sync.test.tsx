import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SetupScreen } from "@/components/setup/setup-screen";
import { WorkspaceProvider } from "@/components/workspace";
import { signInAs, type Me } from "@/data/me";
import { emptyPlan, EXAMPLE_PLAN } from "@/data/plan";
import { nextTemplate, SAMPLE_SETUP, SAMPLE_TEMPLATES, type Template } from "@/data/setup";
import { getSetup, removeIdea, resetSetup, saveFigma, saveLetterhead, saveSetup } from "@/data/setup-store";
import { forgetSetup, syncSetup } from "@/data/setup-sync";
import { toSettingsLines, type SavedSettingsLine } from "@/data/settings-changes";
import { isSetupInput, setupEntries, setupId, toSetupInput, type SavedSetup, type SetupInput } from "@/data/shared-setup";

let view = "documents";
vi.mock("next/navigation", () => ({ usePathname: () => "/setup", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams({ view }) }));
// The sign-in itself asks the server for everything else too. Here only the person counts.
let me: Me | null = null;
vi.mock("@/components/signed-in", () => ({ useSignIn: () => me, SaveNotice: () => null }));
const LIS = "s2-e03", ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222", AT = "2026-12-30T10:00:00Z";
const person = (id: string, role: string): Me => ({ id, name: id === ANA ? "Ana" : "Ben", title: "", isAdmin: false, events: [{ id: "company", name: "Company", role }, { id: LIS, name: "Lis Be Freaks", role }], colleagues: [{ id: ANA, name: "Ana" }, { id: BEN, name: "Ben" }] } as Me);
let db: Map<string, SavedSetup>, puts: SetupInput[], wrong: unknown[], stop: () => void, who: string;
const tick = (ms = 3000) => vi.advanceTimersByTimeAsync(ms);
const begin = async (id = ANA, role = "full") => { stop(); who = id; me = person(id, role); signInAs(me); stop = syncSetup(id); await tick(); };
const show = (name: string) => { cleanup(); view = name; render(<WorkspaceProvider><SetupScreen /></WorkspaceProvider>); };
const kept = (id: string) => db.get(id)?.data;
const outline = () => getSetup().templates.find((t) => t.id === "nda")!;
const rewrite = (body: string) => saveSetup("templates", nextTemplate(outline(), { ...outline(), body }, { by: who, at: AT }) as Template);
const draft = (id: string, scope = LIS) => ({ id, scope, title: "Offer", templateId: "nda", templateVersion: 1, body: "{{fee}}", values: { fee: "900" }, stationery: SAMPLE_SETUP.stationery, version: 1 });

beforeEach(async () => {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear(); sessionStorage.clear(); window.dispatchEvent(new StorageEvent("storage", { key: null }));
  me = null; signInAs(null); resetSetup(); db = new Map(); puts = []; wrong = []; stop = () => {};
  globalThis.fetch = async () => Response.json([]);
  syncSetup("nobody")();
  globalThis.fetch = async (url, init) => {
    if (String(url) !== "/api/records?part=setup") wrong.push(url);
    if (init?.method !== "PUT") return Response.json([...db.values()]);
    const r = JSON.parse(String(init.body)) as SetupInput, id = setupId(r.kind, r.recordId), old = db.get(id);
    if (!isSetupInput(r)) wrong.push(r);
    puts.push(r);
    if ((old?.version ?? 0) !== r.version) return Response.json({ error: "Somebody else changed this." }, { status: 409 });
    db.set(id, { ...r, id, version: r.version + 1, creatorId: old?.creatorId ?? who, at: old?.at ?? AT });
    return Response.json({ version: r.version + 1 });
  };
});
afterEach(() => { cleanup(); stop(); signInAs(null); vi.useRealTimers(); expect(wrong).toEqual([]); });

it("accepts everything the forms make, and refuses foreign pictures, other sites and unknown fields", () => {
  const made = setupEntries({ ...SAMPLE_SETUP, figma: { photo: "https://www.figma.com/design/abc/x", video: "" }, documents: [{ ...draft("d"), creatorId: ANA }], ideas: [EXAMPLE_PLAN, { ...emptyPlan("i", "Beach"), creatorId: ANA, removed: true }] }).map((e) => JSON.parse(JSON.stringify(toSetupInput(e, 0))) as SetupInput);
  expect(made.filter((x) => !isSetupInput(x))).toEqual([]);
  expect(JSON.stringify(made)).not.toContain(ANA);
  const one = (kind: string) => made.find((x) => x.kind === kind)!, change = (kind: string, data: object, more: object = {}) => ({ ...one(kind), ...more, data: { ...one(kind).data, ...data } });
  const bad = [change("template", { body: " " }), change("template", { id: "other" }), change("template", { more: 1 }), change("letterhead", { logo: "https://evil.test/a.png" }), change("letterhead", { logo: "data:image/svg+xml;base64,AAAA" }), change("letterhead", {}, { recordId: "x" }),
    change("figma", { url: "https://evil.test/" }), change("figma", {}, { recordId: "x" }), change("document", { values: { fee: 1 } }), change("idea", { capacity: "many" }), change("idea", { creatorId: BEN }), change("idea", {}, { kind: "secret" })];
  expect(bad.map(isSetupInput)).toEqual(bad.map(() => false));
});

it("sends only what somebody changed, and never the samples", async () => {
  await begin();
  expect(puts).toEqual([]);
  rewrite("First"); saveLetterhead({ ...SAMPLE_SETUP.stationery, footer: "Lisbon" }); saveFigma("photo", "https://www.figma.com/design/abc/x");
  saveSetup("documents", draft("d1")); saveSetup("documents", draft("d2", "s2-demo")); saveSetup("ideas", { ...EXAMPLE_PLAN, capacity: 5 }); saveSetup("ideas", emptyPlan("i1", "Beach"));
  await tick();
  expect([...db.keys()].toSorted()).toEqual(["document:d1", "figma:photo", "idea:i1", "letterhead:workspace", "template:nda"]);
  expect(kept("template:nda")).toMatchObject({ version: 2, body: "First", past: [{ version: 1, by: ANA }] });
  // Ben, in another browser, gets the same.
  stop(); forgetSetup();
  expect([outline().body === SAMPLE_TEMPLATES[1].body, getSetup().stationery.footer, getSetup().documents.map((d) => d.id)]).toEqual([true, "Draft document", ["d2"]]);
  await begin(BEN);
  expect([outline().body, getSetup().stationery.footer, getSetup().figma.photo, getSetup().templates.length, getSetup().documents.find((d) => d.id === "d1")]).toMatchObject(["First", "Lisbon", "https://www.figma.com/design/abc/x", 8, { scope: LIS, creatorId: ANA }]);
});

it("does not overwrite a template that somebody else changed first", async () => {
  await begin();
  rewrite("Mine first"); await tick();
  const theirs = db.get("template:nda")!;
  db.set("template:nda", { ...theirs, version: 2, data: { ...theirs.data, body: "Theirs" } });
  rewrite("Mine second"); await tick();
  expect([outline().body, kept("template:nda")!.body, sessionStorage.getItem("fon-event-notice-v1")]).toEqual(["Theirs", "Theirs", expect.stringMatching(/Somebody else changed NDA outline/)]);
});

it("takes an idea away for everybody, and brings none back", async () => {
  await begin();
  saveSetup("ideas", emptyPlan("i1", "Beach")); await tick();
  show("idea");
  expect(screen.getAllByText("Beach").length).toBeGreaterThan(0);
  removeIdea("i1"); await tick();
  cleanup(); show("idea");
  expect([kept("idea:i1")!.removed, screen.queryByText("Beach")]).toEqual([true, null]);
});

it("shows templates of this event and the company, finds them by words, and lets only some people change them", async () => {
  await begin();
  saveSetup("templates", { id: "t-here", name: "Beach permit", type: "Permit", body: "Sand", version: 1, scope: LIS, ownerId: BEN }); saveSetup("templates", { id: "t-there", name: "Other event", type: "Permit", body: "Snow", version: 1, scope: "elsewhere" });
  show("documents");
  const names = () => screen.queryAllByLabelText(/^Use /).map((x) => x.getAttribute("aria-label"));
  expect([names().length, screen.queryByText("Other event"), !!screen.getByText(/Lis Be Freaks · Ben/)]).toEqual([9, null, true]);
  fireEvent.change(screen.getByLabelText("Search templates"), { target: { value: "sand ben" } });
  expect(names()).toEqual(["Use Beach permit"]);
  fireEvent.click(screen.getByLabelText("Edit Beach permit"));
  const box = within(screen.getByRole("dialog"));
  fireEvent.change(box.getByLabelText("Text"), { target: { value: "Sand and sea" } });
  fireEvent.click(box.getByText("Save template")); await tick();
  expect(db.get("template:t-here")).toMatchObject({ scope: LIS, data: { version: 2, ownerId: BEN, past: [{ body: "Sand", by: ANA }] } });
  await begin(BEN, "creative"); show("documents");
  expect([screen.queryAllByText("Edit").length, screen.queryByText("New template"), screen.queryByText("Edit letterhead"), names().length]).toEqual([0, null, null, 9]);
});

it("says in the change history what happened to a template and the letterhead", () => {
  const line = (kind: string, record_id: string, before: object | null, after: object) => ({ id: 1, at: AT, person_id: ANA, scope_id: "company", kind, record_id, before: before && { data: before }, after: { data: after } }) as SavedSettingsLine;
  signInAs(person(ANA, "full"));
  expect(toSettingsLines([line("template", "nda", { name: "NDA", version: 1 }, { name: "NDA 2", version: 2 }), line("letterhead", "workspace", null, {}), line("figma", "photo", { url: "" }, { url: "https://www.figma.com/x" })]).map((l) => [l.name, l.did, l.changes])).toEqual([
    ["NDA 2", "changed", ["Name: NDA → NDA 2"]], ["The letterhead", "added", []], ["The link for Photography coverage brief", "changed", ["Address: nothing → https://www.figma.com/x"]]]);
});
