import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StaffOnly } from "@/components/staff-only";
import { TopBar } from "@/components/top-bar";
import { WorkspaceProvider } from "@/components/workspace";
import { episodeChoices } from "@/data/dashboard";
import { accessOf, maySee, ownRole, signInAs, type Me } from "@/data/me";
import { resetPeople, usePeople } from "@/data/people-store";
import { FUNCTIONS, type Right } from "@/data/settings";
import { SAMPLE_SETUP } from "@/data/setup";
import { mentions } from "@/data/shared";
import { CURRENT_PERSON_ID, PEOPLE, personName, SAMPLE_PERSON_ID, SAMPLE_STAFF, SAMPLE_WORK } from "@/data/work";

vi.mock("@/app/login/actions", () => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/settings", useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

const ana: Me = { id: "p-ana", name: "Ana (Vale)", title: "Producer", isAdmin: false, events: [{ id: "s2-e03", name: "Lis Be Freaks", role: "creative" }], colleagues: [{ id: "p-ana", name: "Ana (Vale)" }, { id: "p-ben", name: "Ben" }] };
let answer: () => Response | Promise<Response>;
beforeEach(() => { localStorage.clear(); resetPeople(); signInAs(null); globalThis.fetch = async () => answer(); });
afterEach(() => { cleanup(); signInAs(null); });

function Profile() { return <p>{usePeople().find((p) => p.id === CURRENT_PERSON_ID)?.name} works here</p>; }
const show = () => render(<WorkspaceProvider><TopBar /><Profile /><StaffOnly>Settings page</StaffOnly></WorkspaceProvider>);

it("puts the signed-in person in the place of the sample one, and leaves the sample records alone", () => {
  const before = JSON.stringify(SAMPLE_WORK);
  signInAs(ana);
  expect([CURRENT_PERSON_ID, personName("p-ana"), personName(SAMPLE_PERSON_ID), PEOPLE.length]).toEqual(["p-ana", "Ana (Vale)", "Creative lead", SAMPLE_STAFF.length + 2]);
  expect([mentions("Ask @Ana (Vale) today", "p-ana"), mentions("Ask @Ben", "p-ana")]).toEqual([true, false]);
  expect(JSON.stringify(SAMPLE_WORK)).toBe(before);
  signInAs(null);
  expect([CURRENT_PERSON_ID, PEOPLE.length]).toEqual([SAMPLE_PERSON_ID, SAMPLE_STAFF.length]);
});

it("shows only the events of the person, and everything to an administrator", () => {
  signInAs(ana);
  expect([maySee("s2-e03"), maySee("s2-demo"), maySee("company")]).toEqual([true, false, false]);
  expect(episodeChoices(SAMPLE_SETUP.episodes).some((e) => e.id === "global")).toBe(false);
  signInAs({ ...ana, isAdmin: true, events: [] });
  expect(maySee("s2-demo")).toBe(true);
});

it("gives each event its own role, and full access across events only to those who have it everywhere", () => {
  const mixed = { ...ana, events: [{ id: "a", name: "A", role: "full" }, { id: "b", name: "B", role: "local-hero" }] };
  expect(["a", "b", "all", "elsewhere"].map((e) => ownRole(mixed, e))).toEqual(["full", "local-hero", "creative", ""]);
});

it("does not let staff preview another role or open administration", async () => {
  answer = () => Response.json(ana);
  show();
  await screen.findByText("Ana (Vale) works here");
  expect(screen.queryByRole("combobox", { name: "Preview as role" })).toBeNull();
  expect(screen.queryByText("Settings page")).toBeNull();
  expect(screen.queryByRole("button", { name: "Back to full access" })).toBeNull();
});

it("tells somebody without events whom to ask", async () => {
  answer = () => Response.json({ ...ana, events: [] });
  show();
  await screen.findByText("No events yet");
});

it("remembers the person without a network, and forgets them when they are signed out", async () => {
  answer = () => Response.json(ana);
  show(); await screen.findByText("Ana (Vale) works here"); cleanup();
  answer = () => { throw new Error("offline"); };
  signInAs(null); show(); await screen.findByText("Ana (Vale) works here"); cleanup();
  answer = () => new Response("", { status: 401 });
  show(); await waitFor(() => expect(localStorage.getItem("fon-me-v1")).toBeNull());
  expect(CURRENT_PERSON_ID).toBe(SAMPLE_PERSON_ID);
});

it("gives a person the rights of their own role in each place, with their exceptions", () => {
  const may = (scope: string, name: string, right: Right, roleId = "full") => accessOf({ "a|role:creative|Offers|approve": "allow" }, scope, roleId, FUNCTIONS.find((f) => f.name === name)!, right).allowed;
  signInAs({ ...ana, events: [{ id: "a", name: "A", role: "creative" }, { id: "b", name: "B", role: "full" }], grants: { "a|person:p-ana|Show day|read": "deny", "a|role:creative|Bookings|edit": "allow" } });
  // Neither the picked role nor the sample exceptions count.
  expect([may("a", "Episode DNA", "edit"), may("a", "Offers", "approve"), may("a", "Show day", "read"), may("a", "Bookings", "edit"), may("b", "Offers", "approve"), may("company", "Episode DNA", "read")]).toEqual([true, false, false, true, true, false]);
  signInAs({ ...ana, isAdmin: true, events: [], grants: { "a|role:creative|Bookings|edit": "allow" } });
  expect([may("x", "Offers", "approve"), may("a", "Bookings", "edit", "creative"), may("x", "Bookings", "edit", "creative")]).toEqual([true, true, false]);
  signInAs(null);
  expect([may("a", "Offers", "approve", "creative"), may("a", "Bookings", "edit", "creative")]).toEqual([true, false]);
});
