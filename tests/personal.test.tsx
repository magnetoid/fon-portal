import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PersonalDataView } from "@/components/settings/personal-data";
import { signInAs } from "@/data/me";
import { firstChoice, isChoice, isTerms, keyOf, SAMPLE_FOUND, SAMPLE_STATE, termsOf, withRest } from "@/data/personal";

const ME = { id: "11111111-1111-4111-8111-111111111111", name: "Ada Admin", title: "", isAdmin: true, events: [], colleagues: [{ id: "11111111-1111-4111-8111-111111111111", name: "Ada Admin" }] };
let me: typeof ME | null = null;
vi.mock("@/components/workspace", () => ({ useWorkspace: () => ({ me, roleId: "founder", episodeId: "all" }) }));
type Sent = { do?: string; rows?: { place: string; id: string }[]; terms?: object; seen?: string; category?: string };
let sent: Sent[] = [], answer: (x: Sent, method: string) => [number, unknown];
beforeEach(() => {
  sent = [];
  answer = (x) => [200, x.do === "people" ? [{ name: "Alex Example", email: "alex@example.com", phone: "", kinds: ["candidate"] }] : x.do === "find" ? { ...SAMPLE_FOUND, seen: "s1" } : x.do === "erase" ? { number: 7 } : { ...SAMPLE_STATE, admins: [ME.id] }];
  vi.stubGlobal("fetch", vi.fn(async (_: string, init?: RequestInit) => { const x = init?.body ? (JSON.parse(String(init.body)) as Sent) : {}; if (init?.body) sent.push(x); const [status, data] = answer(x, init?.method ?? "GET"); return Response.json(data, { status }); }));
});
afterEach(() => { me = null; signInAs(null); vi.unstubAllGlobals(); });
async function open() { me = ME; signInAs(ME); render(<PersonalDataView />); await screen.findByText("Deleted person 1"); }
async function found() {
  fireEvent.change(screen.getByLabelText("Name, email or phone number"), { target: { value: "alex" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  fireEvent.click(await screen.findByRole("button", { name: "Choose Alex Example" }));
  fireEvent.click(screen.getByRole("button", { name: "Show everything" }));
  return within(await screen.findByRole("region", { name: "What was found" }));
}

it("starts with what is certain, and brings along what hangs on it", () => {
  const first = firstChoice(SAMPLE_FOUND.rows);
  expect(first).toHaveLength(7);
  expect(first).not.toContain("file 2"); expect(first).not.toContain("business journalist:1"); expect(first).not.toContain("business payment:1");
  // An application without its candidate would name nobody, and a file is always a choice of its own.
  expect(withRest(SAMPLE_FOUND.rows, ["business candidate:1"])).toEqual(["business candidate:1", "business application:1"]);
  expect(withRest(SAMPLE_FOUND.rows, ["signin 1"])).toEqual(["signin 1"]);
  expect(termsOf("Alex Example, Alex Sample,", " a@b.c ", "")).toEqual({ names: ["Alex Example", "Alex Sample"], emails: ["a@b.c"], phones: [] });
  expect([isTerms({ names: [], emails: [], phones: [] }), isTerms({ names: [] }), isTerms({ names: [1], emails: [], phones: [] }), isChoice([]), isChoice([{ place: "file", id: "1" }])]).toEqual([true, false, false, false, true]);
});

it("deletes only after the word, and only what is ticked", async () => {
  await open();
  const list = await found(), go = list.getByRole("button", { name: "Delete 4 records and clean 3" });
  expect((go as HTMLButtonElement).disabled).toBe(true);
  expect(list.queryByLabelText(/Payment/)).toBeNull();
  expect(list.getByText("Only its people can read it")).toBeTruthy();
  expect((list.getByLabelText("Include Job application: APP-1042") as HTMLInputElement).checked).toBe(true);
  fireEvent.click(list.getByLabelText("Include Uploaded file: Signed agreement.pdf"));
  fireEvent.click(list.getByLabelText("Include Supplier: Example Lights"));
  fireEvent.change(list.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  fireEvent.click(list.getByRole("button", { name: "Delete 5 records and clean 2" }));
  expect(await screen.findByText("Done. What had to stay now says “Deleted person 7”.")).toBeTruthy();
  const last = sent.findLast((x) => x.do === "erase")!;
  expect(last).toMatchObject({ seen: "s1", terms: { names: ["Alex Example"], emails: ["alex@example.com"], phones: [] } });
  expect(last.rows!.map(keyOf)).toContain("file 2"); expect(last.rows!.map(keyOf)).not.toContain("business vendor:1");
  // No name in an address, because addresses end up in logs.
  for (const [url] of vi.mocked(fetch).mock.calls) expect(String(url)).not.toMatch(/alex/i);
});

it("says why it did not delete, and looks again", async () => {
  await open();
  const list = await found(), before = answer;
  answer = (x, m) => (x.do === "erase" ? [409, { error: "Something changed since you looked. Look at the list again." }] : before(x, m));
  fireEvent.change(list.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  fireEvent.click(list.getByRole("button", { name: /^Delete 4/ }));
  expect(await screen.findByText(/Something changed since you looked/)).toBeTruthy();
  const looks = sent.filter((x) => x.do === "find").length;
  fireEvent.click(screen.getByRole("button", { name: "Look again" }));
  await waitFor(() => expect(sent.filter((x) => x.do === "find")).toHaveLength(looks + 1));
  await act(async () => {});
});

it("is closed for everybody else, and a sample where sign-in is off", async () => {
  me = { ...ME, isAdmin: false }; signInAs(me);
  const { unmount } = render(<PersonalDataView />);
  expect(screen.getByText(/Only administrators can look up/)).toBeTruthy();
  expect(fetch).not.toHaveBeenCalled();
  unmount(); me = null; signInAs(null);
  render(<PersonalDataView />);
  const list = await found();
  fireEvent.change(list.getByLabelText("Type DELETE to confirm"), { target: { value: "DELETE" } });
  expect((list.getByRole("button", { name: /^Delete 4/ }) as HTMLButtonElement).disabled).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
});

it("looks somebody up from what is older than the period", async () => {
  await open();
  fireEvent.click(screen.getByText("1 older than this"));
  Element.prototype.scrollIntoView = vi.fn();
  fireEvent.click(screen.getByRole("button", { name: "Look up Alex Example" }));
  expect((screen.getByLabelText("Names") as HTMLInputElement).value).toBe("Alex Example");
});
