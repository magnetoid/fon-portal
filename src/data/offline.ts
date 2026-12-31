/**
 * Changes on a show day while there is no network. One person, the one in control, writes them down.
 * When the network is back each of them is settled once: it went into a released timetable, or it is not needed.
 */
import type { Act } from "./cases";
import { nextId } from "./numbering";
import { inControl, lastRelease, type Production } from "./production";
import { personName, type Scope } from "./work";

export type OfflineNote = { id: string; scope: Scope; text: string; /** The version people had in front of them. */ n: number; settled: null | ({ how: "timetable" | "dropped"; text: string; n: number } & Act) } & Act;
type R = Production | string;

export const notesOf = (s: Production, scope: Scope) => (s.offline ?? []).filter((x) => x.scope === scope);
export const unsettled = (s: Production, scope: Scope) => notesOf(s, scope).filter((x) => !x.settled);
/** Why this person cannot log, or nothing. */
export function mayLog(s: Production, scope: Scope, by: string): string {
  const holder = inControl(s, scope);
  if (!holder) return "Choose who has control first. That person logs the changes.";
  return holder === by ? "" : `Only the person in control logs changes without a network. That is ${personName(holder)}.`;
}
export function logOffline(s: Production, scope: Scope, text: string, act: Act): R {
  const no = mayLog(s, scope, act.by);
  if (no) return no;
  if (!text.trim()) return "Write what changed.";
  const all = s.offline ?? [];
  return { ...s, offline: [...all, { id: nextId("n", all), scope, text: text.trim(), n: lastRelease(s, scope)?.n ?? 0, settled: null, ...act }] };
}
/** A change counts as passed on only when a timetable was released after it, so everybody hears of it once and from one place. */
export function settle(s: Production, id: string, how: "timetable" | "dropped", text: string, act: Act): R {
  const note = (s.offline ?? []).find((x) => x.id === id);
  if (!note) return "This change is not here any more.";
  if (note.settled) return "This change is already settled.";
  const last = lastRelease(s, note.scope);
  if (how === "dropped" && !text.trim()) return "Write why it is not needed.";
  if (how === "timetable" && !(last && last.at > note.at)) return "Release the changed timetable first. Then everybody gets the change once.";
  return { ...s, offline: s.offline!.map((x) => (x === note ? { ...x, settled: { how, text: text.trim(), n: last?.n ?? 0, ...act } } : x)) };
}
