import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Welcome } from "@/app/welcome/actions";
import { LinkDialog } from "@/components/portal/link-dialog";
import { MyPortal } from "@/components/portal/my-portal";
import { WelcomeForm } from "@/components/portal/welcome";
import { asOwner, isSignedIn, ownerOr } from "@/data/me";
import type { Access, Role } from "@/data/portal";
import { businessEntries, toBusinessInput, type SavedBusiness } from "@/data/shared-business";
import { draftWords, drawPage, runAction, type Loaded } from "@/lib/outside";
import { real, realRecords } from "../supabase/tests/outside-records";

let search = "", answer: Welcome;
const tries: Record<string, unknown>[] = [];
vi.mock("next/navigation", () => ({ usePathname: () => "/my-portal", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(search) }));
vi.mock("@/app/login/actions", () => ({ signOut: vi.fn() }));
vi.mock("@/app/welcome/actions", () => ({ welcome: async (_: unknown, form: FormData) => { tries.push(Object.fromEntries(form)); return answer; } }));

const STAFF = "00000000-0000-4000-8000-00000000000a", NOW = new Date("2026-12-24T12:00:00Z");
/** Stands in for the database: records with versions, as `outside_load` gives them. */
let db: Loaded, sent: { do?: string; draft?: unknown; access?: string }[], down = false, hold: Promise<void> | null = null;
function access(n: number, role: Role, ref: string, activated: string | null = "2026-12-20T10:00:00.000Z"): Access {
  return { id: `ebcdfa${"abcdefgh"[n]}`, contactId: "kbcdfaa", role, scope: "quay", ref: real(ref), sections: [], invitations: [{ n: 1, by: STAFF, at: "2026-12-20T09:00:00.000Z", until: "2026-12-27" }], activated, ended: null };
}
function outside(...accesses: Access[]) {
  const all = realRecords(STAFF, "quay", "reef");
  all.growth.portal = { ...all.growth.portal, contacts: [{ id: "kbcdfaa", name: "Pat Outside", email: "pat@outside.test" }], accesses };
  db = { email: "pat@outside.test", names: [{ id: STAFF, name: "Mila" }], events: [], drafts: [], records: businessEntries(all).map((e) => { const x = JSON.parse(JSON.stringify(toBusinessInput(e, 1))); return { id: `${x.kind}:${x.record.id}`, kind: x.kind, version: 1, record: x.record } as SavedBusiness; }) };
}
const json = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  search = ""; sent = []; tries.length = 0; down = false; hold = null;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { body: string }) => {
    await hold;
    if (down) throw new Error("offline");
    if (url === "/api/portal/link") return json({ purpose: "invitation", until: "2026-12-27T22:00:00.000Z", key: "k".repeat(43) });
    if (!init) return json(drawPage(db, new URL(url, "http://x").searchParams.get("open") ?? "", new Date()));
    const x = JSON.parse(init.body); sent.push(x);
    if (x.draft) { const d = draftWords(x.draft)!; db.drafts = [{ vacancyId: d.vacancy, ...d.words } as never]; return json({}); }
    const entries = runAction(db, x.access, x.do, x.input, new Date());
    if (typeof entries === "string") return json({ error: entries }, 422);
    for (const e of entries) {
      const id = `${e.kind}:${(e.record as { id: string }).id}`, old = db.records.find((r) => r.id === id);
      db.records = [...db.records.filter((r) => r.id !== id), { id, kind: e.kind, version: (old?.version ?? 0) + 1, record: e.record } as SavedBusiness];
    }
    return json(drawPage(db, x.access, new Date()));
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const tick = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function show(open = "") { search = open && `open=${open}`; render(<MyPortal />); await tick(); }
const press = async (name: string | RegExp, at = 0) => { fireEvent.click(screen.getAllByRole("button", { name })[at]); await tick(); };

it("draws all six portals from the server, each without a word of staff", async () => {
  const roles: [Role, string, string][] = [["local-hero", "c6", "Casa do Cais"], ["candidate", "a3", ""], ["vendor", "v3", "Paper Tide Print"], ["artist", "b1", "Nova Prado"], ["partner", "c1", "Harbour Arts Collective"], ["sponsor", "o1", "Sunny Drinks"]];
  outside(...roles.map(([role, ref], i) => access(i, role, ref)));
  const notes = realRecords(STAFF, "quay", "reef").cases.flatMap((c) => c.notes.map((n) => n.text));
  for (const [i, [, , title]] of roles.entries()) {
    cleanup();
    await show(access(i, "partner", "c1").id);
    if (title) expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(screen.getByRole("region", { name: "Next for you" })).toBeTruthy();
    expect(within(screen.getByRole("navigation", { name: "My events" })).getAllByRole("link")).toHaveLength(6);
    for (const no of [...notes, "Projects & Tasks", "Preview as role", STAFF]) expect(document.body.textContent).not.toContain(no);
  }
});

it("sends an answer once, shows its receipt, and tells the truth when it did not arrive", async () => {
  outside(access(0, "partner", "c1"));
  await show();
  const field = () => screen.getAllByRole("textbox")[0], form = () => field().closest("form")!;
  fireEvent.change(field(), { target: { value: "The corrected text" } });
  down = true;
  fireEvent.submit(form()); await tick();
  expect(screen.getAllByRole("alert").map((x) => x.textContent).join()).toMatch(/does not answer right now/);
  expect((field() as HTMLInputElement).value).toBe("The corrected text");
  down = false;
  let go = () => {};
  hold = new Promise((r) => { go = r; });
  fireEvent.submit(form()); fireEvent.submit(form()); await tick();
  go(); hold = null; await tick();
  expect(sent.map((x) => x.do)).toEqual(["send"]);
  expect(document.body.textContent).toMatch(/The corrected text/);
});

it("keeps a half-written application, and sends no old draft after the application", async () => {
  outside(access(0, "candidate", "a4"));
  await show();
  const box = () => screen.getByLabelText(/When can you work/);
  fireEvent.change(box(), { target: { value: "All sum" } });
  fireEvent.change(box(), { target: { value: "All summer" } });
  await tick(1000);
  expect(sent).toHaveLength(1);
  expect((db.drafts![0] as { availability: string }).availability).toBe("All summer");
  fireEvent.change(box(), { target: { value: "Until May" } });
  cleanup();
  await tick();
  expect((db.drafts![0] as { availability: string }).availability).toBe("Until May");
});

it("follows what staff change, and closes when the access ends", async () => {
  outside(access(0, "partner", "c1"), access(1, "sponsor", "o1", null));
  await show();
  expect(screen.getByRole("region", { name: "Invitation" }).textContent).toMatch(/Sunny Drinks.*Open the link that Mila sends you/);
  const mine = db.records.find((r) => r.id === "access:ebcdfaa")!;
  mine.record = { ...mine.record, ended: { reason: "Done", by: STAFF, at: NOW.toISOString() } } as never;
  await tick(61_000);
  expect(screen.getByText("Nothing is open for you right now.")).toBeTruthy();
  cleanup();
  await show("ezzzzzz");
  expect(screen.getByText("You do not have access to this")).toBeTruthy();
});

it("runs the rules for one person without leaving anything behind for the next", () => {
  expect(() => asOwner(STAFF, [], () => { throw new Error("no"); })).toThrow("no");
  expect([asOwner(STAFF, [], () => ownerOr("nobody")), ownerOr("nobody"), isSignedIn()]).toEqual([STAFF, "nobody", false]);
});

it("asks for the email before it says anything, and takes the secret out of the address", async () => {
  history.replaceState(null, "", `/welcome#${"s".repeat(43)}`);
  answer = { error: "", email: "pat@outside.test", opened: { purpose: "invitation", known: false, title: "Casa do Cais", role: "local-hero", episode: "Quay", contact: "Mila" } };
  render(<WelcomeForm />);
  await tick();
  expect([location.hash, screen.queryByLabelText(/password/i)]).toEqual(["", null]);
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "pat@outside.test" } });
  await press("Continue");
  expect(tries[0]).toEqual({ link: "s".repeat(43), email: "pat@outside.test" });
  expect(screen.getByText(/Casa do Cais, Local Hero at Quay. Your FoN contact is Mila./)).toBeTruthy();
  expect(screen.getAllByLabelText(/password/i)).toHaveLength(2);
  answer = { ...answer, opened: { ...answer.opened!, known: true } };
  fireEvent.submit(screen.getByLabelText("Email").closest("form")!); await tick();
  expect(screen.getAllByLabelText(/password/i)).toHaveLength(1);
});

it("gives staff a link once, to copy and send", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  render(<LinkDialog access={access(0, "partner", "c1", null)} name="Pat" onClose={() => {}} />);
  await press("Make the link");
  expect((screen.getByLabelText("Personal link") as HTMLInputElement).value).toBe(`${location.origin}/welcome#${"k".repeat(43)}`);
  await press("Copy the link");
  expect(writeText).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Copied" })).toBeTruthy();
});
