/**
 * Who is signed in, and what they may see. Empty where sign-in is off: then the sample person works, with every event.
 * This only tidies the screens. The database checks every right itself.
 * Never call signInAs on the server: one server answers many people at once.
 */
import { setCurrentPerson } from "./work";

export type Me = {
  id: string; name: string; title: string; isAdmin: boolean;
  /** The company and the events this person belongs to, each with their role there. */
  events: { id: string; name: string; role: string }[];
  colleagues: { id: string; name: string }[];
};

let me: Me | null = null;
export function signInAs(next: Me | null) {
  me = next;
  setCurrentPerson(next, next?.colleagues ?? []);
}

export const maySee = (scope: string) => !me || me.isAdmin || me.events.some((e) => e.id === scope);

/** The role somebody has in the picked place. Across all events it is full access only when they have that everywhere. */
export function ownRole(person: Me, episodeId: string): string {
  const roles = person.events.filter((e) => episodeId === "all" || e.id === (episodeId === "global" ? "company" : episodeId)).map((e) => e.role);
  if (roles.length && roles.every((r) => r === "full")) return "full";
  return roles.some((r) => r === "full" || r === "creative") ? "creative" : roles[0] ?? "";
}
