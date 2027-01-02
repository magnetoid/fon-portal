import { act, fireEvent, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SettingsScreen } from "@/components/settings/settings-screen";
import { WorkspaceProvider } from "@/components/workspace";
import { signInAs, type Me } from "@/data/me";
import { changesOf, isPersonInput, isRightChanges, newRealPerson, toGrants, type Access, type PersonInput, type RightChange } from "@/data/people-access";
import { resetSettings } from "@/data/settings-store";
import { createItem } from "@/data/work";
import { getWork, setWork } from "@/data/work-store";

let view = "users";
vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useSearchParams: () => new URLSearchParams({ view }) }));

const ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222";
let me: Me, access: Access, sent: unknown[], answer: () => Response;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
  localStorage.clear(); sessionStorage.clear(); resetSettings();
  me = { id: ANA, name: "Ana", title: "", isAdmin: true, events: [], colleagues: [], grants: {} };
  const person = { ...newRealPerson(), version: 1, joined: true };
  access = { places: [{ id: "company", label: "Company" }, { id: "s2-e03", label: "Lis Be Freaks" }], grants: {}, people: [{ ...person, id: ANA, name: "Ana", email: "ana@fon.test", isAdmin: true }, { ...person, id: BEN, name: "Ben", email: "ben@fon.test", places: { "s2-e03": "creative" } }] };
  sent = []; answer = () => Response.json({ version: 2 });
  globalThis.fetch = async (to, init) => {
    const url = String(to);
    if (init?.method === "PUT" && url.startsWith("/api/people")) { sent.push(JSON.parse(String(init.body))); return answer(); }
    return Response.json(url === "/api/me" ? me : url === "/api/people" ? access : []);
  };
});
afterEach(() => { cleanup(); signInAs(null); });
const open = (name: string) => { view = name; render(<WorkspaceProvider><SettingsScreen /></WorkspaceProvider>); };
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

it("shows an administrator the real people, and adds one with a role in each place", async () => {
  open("users");
  await screen.findByText("Lis Be Freaks: Creative");
  expect(screen.queryByText("Marketing lead")).toBeNull();
  await click("Add user");
  const form = within(screen.getByRole("dialog"));
  await userEvent.type(form.getByLabelText("Name"), "Cleo"); await click("Save user");
  expect(form.getByRole("alert").textContent).toMatch(/work email/);
  await userEvent.type(form.getByLabelText("Work email"), "cleo@fon.test");
  await userEvent.selectOptions(form.getByLabelText("Lis Be Freaks"), "Full access");
  answer = () => Response.json({ error: "Another person already has this email." }, { status: 422 });
  await click("Save user");
  await waitFor(() => expect(form.getByRole("alert").textContent).toBe("Another person already has this email."));
  answer = () => Response.json({ version: 1 }); await click("Save user");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent.at(-1)).toMatchObject({ name: "Cleo", email: "cleo@fon.test", places: { "s2-e03": "full" }, version: 0 });
  expect(isPersonInput(sent.at(-1))).toBe(true);
});

it("does not offer to change a sign-in email or to lock yourself out", async () => {
  open("users");
  await screen.findByText("ben@fon.test"); await click("Manage Ana");
  const form = within(screen.getByRole("dialog"));
  expect((form.getByLabelText("Work email") as HTMLInputElement).disabled).toBe(true);
  expect([form.queryByLabelText("Administrator"), form.queryByLabelText("Active")]).toEqual([null, null]);
});

it("shows other staff neither people nor rights", async () => {
  me = { ...me, isAdmin: false, events: [{ id: "company", name: "Company", role: "full" }] };
  open("users"); await screen.findByText("Only administrators can see and change this."); cleanup();
  open("roles"); await screen.findByText("Only administrators can see and change this.");
});

it("saves only the changed rights, and starts again when somebody else changed them", async () => {
  open("roles");
  // The sample table shows until the sign-in is known.
  await screen.findByText("Ben", { selector: "option" });
  const change = async () => {
    await userEvent.click(screen.getByText("Show day", { selector: ".cell b" }).closest("button")!);
    await userEvent.selectOptions(screen.getByLabelText("Edit"), "Allow"); await userEvent.click(screen.getByLabelText("Close"));
    await userEvent.click(screen.getByText("Review and save")); await userEvent.click(screen.getByText("Save permissions"));
  };
  answer = () => { access = { ...access, grants: { "company|role:creative|Offers|edit": "allow" } }; return Response.json({}, { status: 409 }); };
  await change();
  await screen.findByText(/Somebody else changed these rights/);
  expect(screen.queryByText(/unsaved/)).toBeNull();
  // Without an answer the change is still there to try again.
  answer = () => Response.json({ error: "The database does not answer right now." }, { status: 503 }); await change();
  await screen.findByText("The database does not answer right now.");
  expect(screen.getByText(/1 unsaved/)).toBeTruthy();
  expect(sent.at(-1)).toEqual([{ scope: "company", person: null, preset: "creative", fn: "Show day", right: "edit", was: null, allowed: true }]);
  expect(localStorage.getItem("fon-settings-v1") ?? "").not.toContain("Show day|edit");
});

it("turns rights into changes and back, and refuses what is not one", () => {
  const before = toGrants([{ scope_id: "company", person_id: BEN, preset_id: null, function_name: "Offers", right: "edit", allowed: false }, { scope_id: "company", person_id: null, preset_id: "creative", function_name: "Gone", right: "edit", allowed: true }]);
  expect(before).toEqual({ [`company|person:${BEN}|Offers|edit`]: "deny" });
  const [good] = changesOf(before, {});
  expect(good).toEqual({ scope: "company", person: BEN, preset: null, fn: "Offers", right: "edit", was: false, allowed: null });
  expect(isRightChanges([good])).toBe(true);
  const bad = [[], [{ ...good, preset: "creative" }], [{ ...good, fn: "x" }], [{ ...good, allowed: "yes" }], [{ ...good, person: "ben" }], null] as unknown as RightChange[][];
  expect(bad.map(isRightChanges)).toEqual(bad.map(() => false));
  const { joined: _j, ...p } = { ...newRealPerson(), name: "B", email: "b@fon.test" };
  expect([p, { ...p, email: "b" }, { ...p, places: { company: "owner" } }, { ...p, places: { "../x": "full" } }].map((x) => isPersonInput(x as PersonInput))).toEqual([true, false, false, false]);
});

it("lists real people in their teams, and asks who takes over when one is switched off", async () => {
  me.colleagues = [{ id: ANA, name: "Ana", team: "creative" }, { id: BEN, name: "Ben", team: "finance" }];
  open("teams");
  const row = (await screen.findByText("Ben")).closest("li, tr")!;
  expect(row.textContent).toContain("Finance");
  expect(screen.queryByText(/Marketing lead/)).toBeNull();
  cleanup();
  open("users");
  await screen.findByText("ben@fon.test");
  act(() => setWork([...getWork(), { ...createItem("ours", { type: "task", title: "Call the venue", scope: "s2-e03" }), ownerId: BEN }]));
  await click("Manage Ben");
  await userEvent.click(screen.getByLabelText("Active")); await click("Save user");
  const form = within(await screen.findByRole("dialog", { name: "Open work of Ben" }));
  await userEvent.selectOptions(form.getByLabelText("Give everything to"), "Ana"); await click("Hand over");
  expect(getWork().find((i) => i.id === "ours")!.ownerId).toBe(ANA);
});

it("gives a place a last day, and says when access has ended", async () => {
  const ben = access.people[1];
  ben.ends = { "s2-e03": "2020-01-01" };
  open("users");
  await screen.findByText("Lis Be Freaks: Creative (ended 1 Jan 2020)");
  expect(screen.getByText("Access ended")).toBeTruthy();
  await click("Manage Ben");
  const form = within(screen.getByRole("dialog")), last = form.getByLabelText("Last day in Lis Be Freaks");
  expect(form.queryByLabelText("Last day in Company")).toBeNull();
  fireEvent.change(last, { target: { value: "2021-01-01" } }); await click("Save user");
  expect([form.getByRole("alert").textContent, sent.length]).toEqual([expect.stringMatching(/has passed/), 0]);
  fireEvent.change(last, { target: { value: "2099-06-30" } }); await click("Save user");
  await waitFor(() => expect(sent.length).toBe(1));
  expect(sent[0]).toMatchObject({ places: { "s2-e03": "creative" }, ends: { "s2-e03": "2099-06-30" } });
  const p = sent[0] as PersonInput;
  expect([p, { ...p, ends: { "s2-e03": "soon" } }, { ...p, ends: { "../x": "2099-06-30" } }].map(isPersonInput)).toEqual([true, false, false]);
});
