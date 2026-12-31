/** Checks for what comes from a browser, and rules for what may change in a record. */
import { PARTY } from "./cases";
import { isDay, isRecord, isText } from "./shared-work";
import { safeLink } from "./work";

export type Check = (x: unknown) => boolean;
export const text = (max = 500): Check => (x) => isText(x, max);
export const name: Check = (x) => isText(x, 500) && !!x.trim();
export const oneOf = (list: readonly unknown[]): Check => (x) => list.includes(x);
export const orNull = (check: Check): Check => (x) => x === null || check(x);
export const maybe = (check: Check): Check => (x) => x === undefined || check(x);
export const list = (check: Check, max = 2000): Check => (x) => Array.isArray(x) && x.length <= max && x.every(check);
/** Exactly these fields, so that nothing unknown is saved. */
export const shape = (fields: Record<string, Check>): Check => (x) => isRecord(x) && Object.keys(x).every((k) => Object.hasOwn(fields, k)) && Object.entries(fields).every(([k, check]) => check(x[k]));
export const LONG = text(50_000);
export const yes: Check = (x) => typeof x === "boolean";
export const amount: Check = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e12;
export const whole: Check = (x) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 1e6;
export const time: Check = (x) => typeof x === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(x) && !Number.isNaN(Date.parse(x));
/** Other people click these links. */
export const link: Check = (x) => x === "" || (isText(x, 2000) && safeLink(x) !== null);
export const realLink: Check = (x) => x !== "" && link(x);
export const day: Check = (x) => x !== null && isDay(x);
export const maybeDay: Check = isDay;
export const who = text(200);
export const side = oneOf(["fon", "them"]);
export const act = { by: who, at: time };
export const note = shape({ id: text(200), ...act, text: LONG });
export const history = list(shape({ id: text(200), ...act, text: LONG, notify: maybe(side), signed: maybe(shape({ n: whole, name, role: text() })), swap: maybe(text(80)) }), 10_000);
export const zone: Check = (x) => { try { return isText(x, 80) && !!new Intl.DateTimeFormat("en", { timeZone: x }); } catch { return false; } };
export const localTime: Check = (x) => x === "" || (typeof x === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(x) && !Number.isNaN(Date.parse(`${x}Z`)));
export const hidden = maybe(text(200));
export const decision = shape({ ok: yes, note: LONG, ...act });

/** The same content in whatever order the database wrote it. */
export const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isRecord(a) || !isRecord(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
};
export const without = (x: object, ...keys: string[]) => Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k)));

export const FIXED = "What was already sent or written down cannot change.", NAME = "This was written under another name.";
/** Collects the first thing that is wrong with a change. `me` is whoever is signed in. */
export function changeRules(me: string) {
  let problem = "";
  const need = (ok: boolean, text: string) => { if (!ok && !problem) problem = text; };
  /** The old entries are still there, in order. Every new one gets `added`. */
  function kept<T extends object>(old: T[] | undefined, next: T[], alike: (a: T, b: T) => boolean = same, added: (x: T) => void = () => {}) {
    const was = old ?? [];
    need(next.length >= was.length && was.every((x, i) => alike(x, next[i])), FIXED);
    next.slice(was.length).forEach((x) => { need(!("by" in x) || x.by === me || x.by === PARTY, NAME); added(x); });
  }
  const numbered = (list: { n: number }[]) => need(list.every((x, i) => x.n === i + 1), FIXED);
  /** Once it is there, it stays. */
  const once = (a: unknown, b: unknown) => need(a === undefined || a === null || same(a, b), FIXED);
  return { need, kept, numbered, once, answer: () => problem };
}
