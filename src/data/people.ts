/**
 * The people of FoN: who reports to whom, in the company and in each episode, and what each person shares.
 * Accounts and permissions live in settings.ts. Nothing here gives anybody access.
 * Every change returns a new list, or a sentence that says why nothing changed.
 */
import { isSignedIn } from "./me";
import { isTimeZone } from "./settings";
import { isUuid } from "./shared-work";
import { SAMPLE_PERSON_ID, type Scope } from "./work";

/** A place in one chart. An assistant helps the person above and leads nobody. */
export type Place = { scope: Scope; managerId: string | null; assistant: boolean };
export type Person = {
  id: string; name: string; title: string; teamId: string; vacant: boolean; places: Place[];
  zone: string; email: string; whatsapp: string; shareEmail: boolean; shareWhatsapp: boolean; away: string;
  /** A small square JPEG as a data address. Missing means initials. */
  photo?: string;
};
export type People = Person[];
export type PeopleResult = People | string;

export const placeIn = (p: Person, scope: Scope) => p.places.find((x) => x.scope === scope);
export const inChart = (people: People, scope: Scope) => people.filter((p) => placeIn(p, scope));
export const under = (people: People, managerId: string | null, scope: Scope) => people.filter((p) => placeIn(p, scope)?.managerId === managerId);
const replace = (people: People, next: Person) => people.map((p) => (p.id === next.id ? next : p));

/** Says why somebody cannot take a place in a chart, or "" when they can. */
export function checkPlace(people: People, id: string, to: Place): string {
  const name = (x: string) => people.find((p) => p.id === x)?.name ?? "This person";
  if (to.assistant && !to.managerId) return "Choose whom the assistant helps.";
  if (isSignedIn() && to.managerId && isUuid(id) !== isUuid(to.managerId)) return isUuid(id) ? "This is a sample card. Choose a real person, or put them at the top of the chart." : "A sample card cannot report to a real person.";
  if (to.assistant && under(people, id, to.scope).length) return `${name(id)} leads other people here. Move them first.`;
  const seen = new Set<string>();
  for (let above = to.managerId; above && !seen.has(above); ) {
    if (above === id) return `${name(to.managerId!)} already reports to ${name(id)}, so this would go in a circle.`;
    seen.add(above);
    const place = placeIn(people.find((p) => p.id === above) ?? people[0], to.scope);
    if (!place) return `${name(above)} is not in this chart.`;
    if (above === to.managerId && place.assistant) return `${name(above)} is an assistant and cannot lead people.`;
    above = place.managerId;
  }
  return "";
}
export function setPlace(people: People, id: string, to: Place): PeopleResult {
  const problem = checkPlace(people, id, to);
  if (problem) return problem;
  const person = people.find((p) => p.id === id)!;
  return replace(people, { ...person, places: [...person.places.filter((x) => x.scope !== to.scope), to] });
}
/** Takes a person out of one chart. Their record and their other places stay. */
export function leaveChart(people: People, id: string, scope: Scope): PeopleResult {
  const person = people.find((p) => p.id === id)!;
  const reports = under(people, id, scope).length;
  if (reports) return `${reports} ${reports === 1 ? "person reports" : "people report"} to ${person.name}. Move them first.`;
  return replace(people, { ...person, places: person.places.filter((x) => x.scope !== scope) });
}

export const newPerson = (id: string): Person => ({ id, name: "", title: "", teamId: "", vacant: false, places: [], zone: "", email: "", whatsapp: "", shareEmail: false, shareWhatsapp: false, away: "" });
export function addPerson(people: People, person: Person, place: Place): PeopleResult {
  const problem = checkPerson(person);
  return problem || setPlace([...people, tidy(person)], person.id, place);
}
const tidy = (p: Person): Person => ({ ...p, name: p.name.trim(), title: p.title.trim(), email: p.email.trim(), whatsapp: p.whatsapp.trim(), zone: p.zone.trim(), away: p.away.trim() });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** An international number without its spaces, or "" when it is not one. */
export const phoneDigits = (text: string) => (/^\+[1-9][\d\s()-]+$/.test(text.trim()) ? text.replace(/\D/g, "") : "").replace(/^(?!\d{8,15}$).*$/, "");
export function checkPerson(p: Person): string {
  if (!p.name.trim()) return p.vacant ? "Name the open position." : "Enter a name.";
  if (p.zone.trim() && !isTimeZone(p.zone.trim())) return "Enter a time zone such as Europe/Lisbon.";
  if (p.email.trim() && !EMAIL.test(p.email.trim())) return "Enter a full email address.";
  if (p.whatsapp.trim() && !phoneDigits(p.whatsapp)) return "Enter the number with its country code, such as +351 912 345 678.";
  if (p.shareEmail && !p.email.trim()) return "Add an email address before you share it.";
  if (p.shareWhatsapp && !p.whatsapp.trim()) return "Add a number before you share it.";
  return "";
}
export function changePerson(people: People, id: string, change: Partial<Omit<Person, "id" | "places">>): PeopleResult {
  const next = tidy({ ...people.find((p) => p.id === id)!, ...change });
  return checkPerson(next) || replace(people, next);
}

/** The only contact details colleagues get. */
export const teamCard = (p: Person) => ({
  name: p.name, title: p.title, zone: p.zone, away: p.away,
  email: p.shareEmail ? p.email : "", whatsapp: p.shareWhatsapp ? phoneDigits(p.whatsapp) : "",
});

/* ---------- Sample: roles instead of names ---------- */

const role = (id: string, name: string, teamId: string, managerId: string | null, more: Partial<Person> = {}, extra: Place[] = [], assistant = false): Person =>
  ({ ...newPerson(id), name, title: name, teamId, places: [{ scope: "company", managerId, assistant }, ...extra], ...more });
const inFestival = (managerId: string | null): Place[] => [{ scope: "s2-e03", managerId, assistant: false }];
export const SAMPLE_PEOPLE: People = [
  role("director", "Managing director", "", null, { vacant: true }),
  role("director-assistant", "Executive assistant", "", "director", { vacant: true }, [], true),
  role(SAMPLE_PERSON_ID, "Creative lead", "creative", "director", { zone: "Europe/Lisbon" }, inFestival(null)),
  role("production-lead", "Production lead", "production", "director", { zone: "Europe/Lisbon" }, inFestival(SAMPLE_PERSON_ID)),
  role("commercial-lead", "Commercial lead", "commercial", "director"),
  role("marketing-lead", "Marketing lead", "marketing", "director"),
  role("finance-lead", "Finance lead", "finance", "director"),
  role("people-lead", "People lead", "people", "director"),
  role("artist-liaison", "Artist liaison", "artists", "production-lead", {}, inFestival("production-lead")),
  role("digital-team", "Digital team", "digital", "marketing-lead"),
  role("illustrator", "Illustrator", "creative", SAMPLE_PERSON_ID, { vacant: true }),
  role("crew-booker", "Local crew booker", "production", "production-lead", { vacant: true }, inFestival("production-lead")),
];
