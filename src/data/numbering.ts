/** Ids and codes of cases, bookings, purchases and what belongs to them. */
import { isSignedIn } from "./me";

/** Without letters and digits that look alike. */
const LETTERS = "abcdefghjkmnpqrstuvwxyz", SIGNS = `${LETTERS}23456789`;
const SHARED = new RegExp(`^[a-z][${LETTERS}][${SIGNS}]{5}$`);
/** Only ids like this can be shared. A number would mean another record in every browser. */
export const isSharedId = (x: unknown): x is string => typeof x === "string" && SHARED.test(x);

/** An id that nobody else can get in the same moment. */
export function random(letter: string) {
  const pick = (from: string) => from[Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32) * from.length)];
  return letter + pick(LETTERS) + Array.from({ length: 5 }, () => pick(SIGNS)).join("");
}
/** The next number. For somebody who is signed in, letters and digits that nobody else can get in the same moment, also without a network. */
export function nextId(letter: string, list: { id: string }[]): string {
  if (isSignedIn()) for (;;) { const id = random(letter); if (!list.some((x) => x.id === id)) return id; }
  return letter + (Math.max(0, ...list.map((x) => Number(x.id.slice(1))).filter(Number.isInteger)) + 1);
}
/** An id for what has none in the samples, so that it can be shared. */
export const tag = (letter: string, list: { id?: string }[]): { id?: string } => (isSignedIn() ? { id: nextId(letter, list.map((x) => ({ id: x.id ?? "" }))) } : {});
/** Rows that arrive together travel together, at most this many in one record. */
export const BATCH = 500;
export function batched<T extends { batch?: string }>(letter: string, rows: T[], here: { batch?: string }[]): T[] {
  if (!isSignedIn()) return rows;
  const taken = [...new Set(here.map((x) => x.batch ?? ""))].map((id) => ({ id })), ids: string[] = [];
  return rows.map((x, i) => { if (i % BATCH === 0) ids.push(nextId(letter, taken)); return { ...x, batch: ids.at(-1) }; });
}
/** What people say and write: C-007, or C-K7M2QA. */
export const codeOf = (letter: string, id: string) => `${letter}-${id.slice(1).toUpperCase().padStart(3, "0")}`;
