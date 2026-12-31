/**
 * The drawn site map: where each plot and zone of the operating tables stands, and its registered revisions.
 * A shape only points at a plot or zone by id, so moving or resizing it never changes which one it is.
 */
import type { Act } from "./cases";
import { isSignedIn } from "./me";
import { isSharedId } from "./numbering";
import type { Production, R } from "./production";
import type { Scope } from "./work";

/** The map is a sheet of 100 by 60 squares. Shapes sit on whole squares. */
export const GRID = { w: 100, h: 60 };
export const LEAST = 4;
export type Kind = "plot" | "zone";
export type Box = { x: number; y: number; w: number; h: number };
export type Shape = Box & { kind: Kind; id: string };
/** A registered revision is frozen, with the names as they were that day. */
export type MapRevision = { n: number; act: Act; note: string; shapes: Shape[]; names: Record<string, string> };
export type SiteMap = { /** Only in shared ones: one map for each event. */ id?: string; scope: Scope; shapes: Shape[]; revisions: MapRevision[] };

export const keyOf = (x: { kind: Kind; id: string }) => `${x.kind}:${x.id}`;
export const mapOf = (s: Production, scope: Scope): SiteMap => s.maps?.find((m) => m.scope === scope) ?? { scope, shapes: [], revisions: [] };
const put = (s: Production, m: SiteMap): Production => {
  const id = m.id ?? (isSignedIn() && m.shapes.every((x) => isSharedId(x.id)) ? `m-${m.scope}` : undefined);
  return { ...s, maps: [...(s.maps ?? []).filter((x) => x.scope !== m.scope), id ? { ...m, id } : m] };
};
/** Names from the operating tables. A shape without a name here points at nothing and is left out. */
export const namesOf = (s: Production, scope: Scope): Record<string, string> => Object.fromEntries([
  ...s.plots.filter((p) => p.scope === scope).map((p) => [`plot:${p.id}`, p.label]),
  ...s.zones.filter((z) => z.scope === scope).map((z) => [`zone:${z.id}`, z.name]),
]);
const live = (s: Production, scope: Scope) => { const names = namesOf(s, scope); return mapOf(s, scope).shapes.filter((x) => keyOf(x) in names); };

const within = (n: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(n)));
/** The same box on whole squares, inside the sheet and not smaller than the least size. */
export function fit<T extends Box>(b: T): T {
  const w = within(b.w, LEAST, GRID.w), h = within(b.h, LEAST, GRID.h);
  return { ...b, w, h, x: within(b.x, 0, GRID.w - w), y: within(b.y, 0, GRID.h - h) };
}
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

export function place(s: Production, scope: Scope, kind: Kind, id: string): R {
  const name = namesOf(s, scope)[keyOf({ kind, id })];
  if (name === undefined) return kind === "plot" ? "This plot is not in the table of plots." : "This zone is not in the table of zones.";
  const map = mapOf(s, scope);
  if (map.shapes.some((x) => keyOf(x) === keyOf({ kind, id }))) return `${name} is already on the map.`;
  const size = kind === "plot" ? { w: 10, h: 8 } : { w: 30, h: 20 };
  const taken = map.shapes.filter((x) => x.kind === kind);
  let spot: Box = { x: 0, y: 0, ...size };
  search: for (let y = 2; y + size.h <= GRID.h; y += size.h + 2) for (let x = 2; x + size.w <= GRID.w; x += size.w + 2) {
    if (!taken.some((t) => overlap(t, { x, y, ...size }))) { spot = { x, y, ...size }; break search; }
  }
  return put(s, { ...map, shapes: [...map.shapes, { kind, id, ...spot }] });
}
export function reshape(s: Production, scope: Scope, key: string, box: Box): R {
  const map = mapOf(s, scope);
  if (!map.shapes.some((x) => keyOf(x) === key)) return "This is not on the map.";
  const { x, y, w, h } = fit(box);
  return put(s, { ...map, shapes: map.shapes.map((old) => (keyOf(old) === key ? { ...old, x, y, w, h } : old)) });
}
export function takeOff(s: Production, scope: Scope, key: string): R {
  const map = mapOf(s, scope);
  if (!map.shapes.some((x) => keyOf(x) === key)) return "This is not on the map.";
  return put(s, { ...map, shapes: map.shapes.filter((x) => keyOf(x) !== key) });
}
/** Plots and zones of the tables that are not drawn yet. */
export function unplaced(s: Production, scope: Scope): { kind: Kind; id: string; name: string }[] {
  const on = new Set(mapOf(s, scope).shapes.map(keyOf));
  return Object.entries(namesOf(s, scope)).filter(([key]) => !on.has(key)).map(([key, name]) => ({ kind: key.split(":")[0] as Kind, id: key.slice(key.indexOf(":") + 1), name }));
}
/** What is different from the last registered revision, one line each. */
export function changesSince(s: Production, scope: Scope): string[] {
  const last = mapOf(s, scope).revisions.at(-1);
  const names = namesOf(s, scope);
  const now = live(s, scope);
  const out: string[] = [];
  for (const x of now) {
    const name = names[keyOf(x)];
    const old = last?.shapes.find((o) => keyOf(o) === keyOf(x));
    if (!old) { out.push(`${name} added`); continue; }
    const was = last!.names[keyOf(x)];
    if (was !== name) out.push(`${was} renamed to ${name}`);
    const moved = old.x !== x.x || old.y !== x.y, resized = old.w !== x.w || old.h !== x.h;
    if (moved || resized) out.push(`${name} ${[moved ? "moved" : "", resized ? "resized" : ""].filter(Boolean).join(" and ")}`);
  }
  for (const o of last?.shapes ?? []) if (!now.some((x) => keyOf(x) === keyOf(o))) out.push(`${last!.names[keyOf(o)]} removed`);
  return out;
}
export function register(s: Production, scope: Scope, note: string, act: Act): R {
  const map = mapOf(s, scope);
  const names = namesOf(s, scope);
  const shapes = live(s, scope);
  if (!shapes.some((x) => x.kind === "plot")) return "Put at least one plot on the map first.";
  const missing = unplaced(s, scope).filter((x) => x.kind === "plot");
  if (missing.length) return `Place every plot first: ${missing.map((x) => x.name).join(", ")}.`;
  const plots = shapes.filter((x) => x.kind === "plot");
  for (const a of plots) for (const b of plots) if (keyOf(a) < keyOf(b) && overlap(a, b)) return `${names[keyOf(a)]} and ${names[keyOf(b)]} overlap on the map.`;
  const last = map.revisions.at(-1);
  if (!note.trim()) return "Say what changed, for those who read the map.";
  if (last && !changesSince(s, scope).length) return `Nothing changed since revision ${last.n}.`;
  const revision: MapRevision = { n: (last?.n ?? 0) + 1, act, note: note.trim(), shapes: shapes.map((x) => ({ ...x })), names: Object.fromEntries(shapes.map((x) => [keyOf(x), names[keyOf(x)]])) };
  return put(s, { ...map, shapes, revisions: [...map.revisions, revision] });
}