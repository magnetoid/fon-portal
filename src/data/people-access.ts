/** People and rights between the Settings screens and the database. Only for administrators. */
import { hasEnded, type Ends } from "./access-end";
import { FUNCTIONS, grantKey, isEmail, PRESETS, RIGHTS, type Grants, type Right, type User } from "./settings";
import { isDay, isRecord, isText, isUuid } from "./shared-work";

/** Where somebody can still go today. */
export const openPlaces = (p: RealPerson) => Object.keys(p.places).filter((scope) => !hasEnded(p.ends, scope));
/** A real person. `places` is the role in each place they may open. */
export type RealPerson = { id: string; name: string; email: string; title: string; team: string; isAdmin: boolean; active: boolean; /** Whether they ever set a password. */ joined: boolean; places: Record<string, string>; /** The last day in a place, where there is one. */ ends?: Ends; version: number };
export type Place = { id: string; label: string };
export type Access = { people: RealPerson[]; places: Place[]; grants: Grants };
export type GrantRow = { scope_id: string; person_id: string | null; preset_id: string | null; function_name: string; right: Right; allowed: boolean };
export type RightChange = { scope: string; person: string | null; preset: string | null; fn: string; right: Right; was: boolean | null; allowed: boolean | null };

export const newRealPerson = (): RealPerson => ({ id: crypto.randomUUID(), name: "", email: "", title: "", team: "", isAdmin: false, active: true, joined: false, places: {}, version: 0 });
export const toGrants = (rows: GrantRow[]): Grants => Object.fromEntries(rows.flatMap((r) => {
  const fn = FUNCTIONS.find((f) => f.name === r.function_name);
  return fn ? [[grantKey(r.scope_id, r.person_id ? `person:${r.person_id}` : `role:${r.preset_id}`, fn, r.right), r.allowed ? "allow" as const : "deny" as const]] : [];
}));
/** The same person as the permissions table and its rules know them, in one place. */
export const toUser = (p: RealPerson, scope: string, places: Place[]): User => ({
  id: p.id, name: p.name, email: p.email, title: p.title, teamId: p.team, presetId: p.isAdmin ? "full" : p.places[scope] ?? "local-hero", scopes: p.isAdmin ? places.map((x) => x.id) : Object.keys(p.places), ends: p.ends, active: p.active,
});

const word = (g?: "allow" | "deny") => (g ? g === "allow" : null);
export function changesOf(before: Grants, after: Grants): RightChange[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key]).map((key) => {
    const [scope, who, fn, right] = key.split("|"), [kind, id] = who.split(":");
    return { scope, person: kind === "person" ? id : null, preset: kind === "role" ? id : null, fn, right: right as Right, was: word(before[key]), allowed: word(after[key]) };
  });
}

export function checkRealPerson(p: RealPerson): string {
  if (!p.name.trim()) return "Enter a name.";
  if (!isEmail(p.email.trim())) return "Enter their full work email. They sign in with it.";
  return "";
}
export type PersonInput = Omit<RealPerson, "joined">;
const isScope = (x: unknown) => typeof x === "string" && /^[a-z0-9-]{1,80}$/.test(x);
const isPreset = (x: unknown) => PRESETS.some((r) => r.id === x);
export function isPersonInput(x: unknown): x is PersonInput {
  return isRecord(x) && isUuid(x.id) && isText(x.name, 200) && isText(x.email, 320) && isText(x.title, 200) && isText(x.team, 200) && typeof x.isAdmin === "boolean" && typeof x.active === "boolean"
    && Number.isInteger(x.version) && (x.version as number) >= 0 && isRecord(x.places) && Object.entries(x.places).every(([scope, role]) => isScope(scope) && isPreset(role))
    && (x.ends === undefined || (isRecord(x.ends) && Object.entries(x.ends).every(([scope, end]) => isScope(scope) && end !== null && isDay(end)))) && !checkRealPerson(x as RealPerson);
}
const isAnswer = (x: unknown) => x === null || typeof x === "boolean";
export const isRightChanges = (x: unknown): x is RightChange[] => Array.isArray(x) && x.length > 0 && x.length <= 5000 && x.every((c) => isRecord(c) && isScope(c.scope)
  && ((isUuid(c.person) && c.preset === null) || (c.person === null && isPreset(c.preset))) && FUNCTIONS.some((f) => f.name === c.fn) && RIGHTS.some((r) => r.id === c.right) && isAnswer(c.was) && isAnswer(c.allowed));
