/** Access to an event that has a last day. The database decides with the same rule, in private.open_memberships. */
import { formatDate } from "./work";

/** The last day in each place, for the places that have one. */
export type Ends = Record<string, string>;
/** The day at FoN, as private.today() in the database, wherever the browser is. */
export const dayAtFon = (now = new Date()) => now.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });
/** The last day still counts. */
export const hasEnded = (ends: Ends | undefined, scope: string, today = dayAtFon()) => !!ends?.[scope] && ends[scope] < today;
export const endText = (ends: Ends | undefined, scope: string, today = dayAtFon()) =>
  !ends?.[scope] ? "" : hasEnded(ends, scope, today) ? ` (ended ${formatDate(ends[scope], today)})` : ` until ${formatDate(ends[scope], today)}`;
/** Only the places that somebody still has. A role that is taken away takes its last day with it. */
export const endsOf = (ends: Ends | undefined, scopes: string[]): Ends => Object.fromEntries(Object.entries(ends ?? {}).filter(([scope]) => scopes.includes(scope)));
/** A day that was saved already may have passed, a new one may not. */
export const whyNotEnds = (next: Ends | undefined, before: Ends | undefined, today = dayAtFon()) =>
  Object.keys(next ?? {}).some((scope) => hasEnded(next, scope, today) && before?.[scope] !== next![scope]) ? "This last day has passed. Choose today or later, or take the access away." : "";

const SOON = 14;
/** Who loses a place in the next two weeks, the first one first. */
export function endingSoon(people: { name: string; ends?: Ends }[], places: { id: string; label: string }[], today = dayAtFon()) {
  const limit = new Date(Date.parse(`${today}T00:00:00Z`) + SOON * 86_400_000).toISOString().slice(0, 10);
  return people.flatMap((p) => places.filter((s) => p.ends?.[s.id] && p.ends[s.id] >= today && p.ends[s.id] <= limit).map((s) => ({ name: p.name, place: s.label, day: p.ends![s.id] })))
    .sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name));
}
