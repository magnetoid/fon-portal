/**
 * Who is signed in, and what they may see. Empty where sign-in is off: then the sample person works, with every event.
 * This only tidies the screens. The database checks every right itself.
 * Never call signInAs on the server: one server answers many people at once. asOwner is the one way around it.
 */
import { dayAtFon } from "./access-end";
import { accessFor, type Access, type Grants, type PortalFunction, type Right } from "./settings";
import { setCurrentPerson, type WorkItem } from "./work";

export type Me = {
  id: string; name: string; title: string; isAdmin: boolean;
  /** The company and the events this person belongs to, each with their role there. */
  events: { id: string; name: string; role: string; /** Their last day there, when there is one. */ until?: string }[];
  colleagues: { id: string; name: string; /** The id of their team in Settings, or empty. */ team?: string }[];
  /** Exceptions to the roles that count for this person. Missing in what a device remembered before they existed. */
  grants?: Grants;
};

/** Without the places whose last day has passed. Empty for somebody who had places and has none any more. */
export function stillOpen(who: Me, today = dayAtFon()): Me | null {
  const events = who.events.filter((e) => !e.until || e.until >= today);
  return events.length === who.events.length ? who : events.length || who.isAdmin ? { ...who, events } : null;
}

let me: Me | null = null;
export function signInAs(next: Me | null) {
  me = next;
  setCurrentPerson(next, next?.colleagues ?? []);
}

/**
 * Only for lib/outside.ts, which runs the rules for somebody outside on the server: with real names, ids that nobody else can get, and an owner for what is new.
 * `run` may never wait for anything, because everybody else on this server would be that person in the meantime.
 */
export function asOwner<T>(id: string, names: Me["colleagues"], run: () => T extends Promise<unknown> ? never : T): T {
  const before = me;
  signInAs({ id, name: names.find((n) => n.id === id)?.name ?? "", title: "", isAdmin: false, events: [], colleagues: names });
  try { return run(); } finally { signInAs(before); }
}

export const isSignedIn = () => !!me;
/** Who looks after something new: the person who makes it. Where sign-in is off, a role of the sample. */
export const ownerOr = (role: string) => me?.id ?? role;
export const colleagues = () => me?.colleagues ?? [];
/** After an administrator changed somebody, so names, teams and owners are right without a reload. */
export function keepColleague({ active, ...person }: Me["colleagues"][number] & { active: boolean }) {
  if (me) signInAs({ ...me, colleagues: [...me.colleagues.filter((c) => c.id !== person.id), ...(active ? [person] : [])].sort((a, b) => a.name.localeCompare(b.name)) });
}
export const maySee = (scope: string) => !me || me.isAdmin || me.events.some((e) => e.id === scope);

/** Its owner, the person who made it, and people with full access in its event. Work that is only in this browser stays open to its user. */
export const mayChange = (item: WorkItem) => !me || me.isAdmin || item.creatorId === undefined || me.id === item.creatorId || me.id === item.ownerId || me.events.some((e) => e.id === item.scope && e.role === "full");
/** Anybody in the event may take work that has no owner, and only that. */
export const mayTake = (item: WorkItem) => !item.ownerId && item.status !== "done" && maySee(item.scope);
/** Administrators, and people with full access in this place. */
export const mayRun = (scope: string) => !me || me.isAdmin || me.events.some((e) => e.id === scope && e.role === "full");
/** A page or date is deleted by whoever made it and by those who run its event. */
export const mayRemove = (item: { scope: string; creatorId?: string }) => !me || item.creatorId === undefined || item.creatorId === me.id || mayRun(item.scope);
export const NOT_YOURS = "Only its owner, the person who made it and people with full access can change this.";

/**
 * What somebody may do in one place. Where sign-in is off, the chosen role and the sample exceptions decide.
 * A signed-in person has their own role in that very place, whatever is picked in the top bar. An administrator may look as another role.
 */
export function accessOf(sample: Grants, scope: string, roleId: string, fn: PortalFunction, right: Right): Access {
  if (!me) return accessFor(sample, scope, { presetId: roleId }, fn, right);
  const grants = me.grants ?? {};
  if (me.isAdmin) return accessFor(grants, scope, { presetId: roleId }, fn, right);
  const presetId = me.events.find((e) => e.id === scope)?.role ?? "";
  return accessFor(grants, scope, { presetId, user: { id: me.id, name: me.name, email: "", title: "", teamId: "", presetId, scopes: me.events.map((e) => e.id), active: true } }, fn, right);
}

/** The role somebody has in the picked place. Across all events it is full access only when they have that everywhere. */
export function ownRole(person: Me, episodeId: string): string {
  const roles = person.events.filter((e) => episodeId === "all" || e.id === (episodeId === "global" ? "company" : episodeId)).map((e) => e.role);
  if (roles.length && roles.every((r) => r === "full")) return "full";
  return roles.some((r) => r === "full" || r === "creative") ? "creative" : roles[0] ?? "";
}
