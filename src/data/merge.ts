/** Two people changed the same record. What only one of them changed is kept, and what both changed is shown to the second one. */
import { same } from "./checks";
import { isRecord } from "./shared-work";

/** One value that both changed. `plain` is a single value that the second person may simply put back. */
export type Clash = { path: string[]; mine: unknown; plain: boolean };
type Row = Record<string, unknown>;
/** Counted from one. Two people who both add the next one made two different things with one number. */
const COUNTED = ["n", "version"];
const stamped = (x: unknown): x is Row => isRecord(x) && "by" in x && "at" in x;

const keyOf = (x: unknown) => (isRecord(x) ? (typeof x.id === "string" ? x.id : null) : typeof x === "string" ? `=${x}` : null);
function keyed(list: unknown[]): Map<string, unknown> | null {
  const keys = list.map(keyOf);
  return keys.every((k) => k !== null) && new Set(keys).size === keys.length ? new Map(list.map((x, i) => [keys[i]!, x])) : null;
}
const counted = (list: unknown[]) => list.some((x) => isRecord(x) && COUNTED.some((k) => typeof x[k] === "number"));

/** Starts from `base`, which both had. Where both changed the same thing, `theirs` stays, or `mine` with `keepMine`. */
export function merge<T>(base: T, mine: T, theirs: T, keepMine = false): { value: T; clashes: Clash[] } {
  const clashes: Clash[] = [];
  const clash = (path: string[], m: unknown, t: unknown, plain = true) => { clashes.push({ path, mine: m, plain }); return keepMine ? m : t; };

  function lists(path: string[], b: unknown[], m: unknown[], t: unknown[]): unknown {
    const [kb, km, kt] = [keyed(b), keyed(m), keyed(t)];
    if (!kb || !km || !kt) {
      // Lines that are only added, like a history. Both keep theirs.
      const starts = (x: unknown[]) => b.every((y, i) => same(y, x[i]));
      return starts(m) && starts(t) && !counted([...m.slice(b.length), ...t.slice(b.length)]) && m.slice(b.length).every(isRecord) ? [...t, ...m.slice(b.length)] : clash(path, m, t, false);
    }
    const added = (k: Map<string, unknown>) => [...k].flatMap(([id, x]) => (kb.has(id) ? [] : [x]));
    if (counted(added(km)) && counted(added(kt))) return clash(path, m, t, false);
    const order = (k: Map<string, unknown>) => { const both = (x: string) => kb.has(x) && k.has(x); return !same([...k.keys()].filter(both), [...kb.keys()].filter(both)); };
    if (order(km) && order(kt)) return clash(path, m, t, false);
    const [first, second] = order(km) ? [km, kt] : [kt, km];
    const out = [...first.keys()];
    // What the other one added goes where they put it.
    [...second.keys()].forEach((id, i, all) => { if (!first.has(id) && !kb.has(id)) out.splice(i ? out.indexOf(all[i - 1]) + 1 || out.length : 0, 0, id); });
    return out.flatMap((id) => {
      const [x, y, z] = [kb.get(id), km.get(id), kt.get(id)];
      if (kb.has(id) && (!km.has(id) || !kt.has(id))) {
        // One took it away. That counts only when the other one left it as it was.
        if (same(x, km.has(id) ? y : z)) return [];
        clashes.push({ path: [...path, id], mine: y, plain: false });
        return km.has(id) ? [y] : [z];
      }
      return [!kb.has(id) ? (km.has(id) && kt.has(id) ? either([...path, id], undefined, y, z) : km.has(id) ? y : z) : either([...path, id], x, y, z)];
    });
  }
  function either(path: string[], b: unknown, m: unknown, t: unknown): unknown {
    const last = path.at(-1) ?? "";
    if (COUNTED.includes(last) && !same(m, b) && !same(t, b)) return clash(path, m, t, false);
    if (same(m, t) || same(m, b)) return t;
    if (same(t, b)) return m;
    if (Array.isArray(b) && Array.isArray(m) && Array.isArray(t)) return lists(path, b, m, t);
    if (!isRecord(b) || !isRecord(m) || !isRecord(t)) return clash(path, m, t, !Array.isArray(m) && !Array.isArray(t));
    // Two people who both decided. Half of each is nobody's decision.
    if (stamped(m) && stamped(t) && !same(m.at, b.at) && !same(t.at, b.at)) return clash(path, m, t);
    return Object.fromEntries([...new Set([...Object.keys(t), ...Object.keys(m)])].flatMap((k) => { const v = either([...path, k], b[k], m[k], t[k]); return v === undefined ? [] : [[k, v]]; }));
  }
  return { value: either([], base, mine, theirs) as T, clashes };
}

const STEP = /^(state|status|stage|outcome|approved|decision|closed|live|caseId)$/;
function adds(b: unknown, x: unknown): boolean {
  if (same(b, x)) return false;
  if (Array.isArray(x)) return x.some((y) => { const id = keyOf(y), was = Array.isArray(b) ? b.find((z) => (id === null ? same(z, y) : keyOf(z) === id)) : undefined; return adds(was, y); });
  if (!isRecord(x)) return false;
  if (stamped(x) && !(isRecord(b) && same(b.at, x.at))) return true;
  return Object.keys(x).some((k) => { const was = isRecord(b) ? b[k] : undefined; return !same(was, x[k]) && (STEP.test(k) || adds(was, x[k])); });
}
/** True when a change is a step, such as an approval. It was made about what this person saw, so it never joins what somebody else wrote meanwhile. */
export const isStep = (before: unknown, after: unknown) => adds(before, after) || adds(after, before);

const WORDS: Record<string, string> = { ownerId: "owner", due: "due date", until: "last day", projectId: "project" };
/** What both changed, in words, with what this person wrote where that is a short text. */
export function tell(clashes: Clash[]): { fields: string; yours: string } {
  const named = clashes.flatMap(({ path, mine }) => {
    const key = path.findLast((x) => /^[a-z][A-Za-z]*$/.test(x) && !["record", "details", "data", "blocks"].includes(x));
    if (!key) return [];
    const text = typeof mine === "string" || typeof mine === "number" ? String(mine).trim() : "";
    return [{ word: WORDS[key] ?? key.replace(/Id$/, "").replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`), text: /Id$/.test(key) || text.length > 300 ? "" : text }];
  });
  const words = [...new Set(named.map((x) => x.word))].slice(0, 3), texts = named.filter((x) => x.text).slice(0, 3);
  return { fields: words.join(", "), yours: texts.length ? `Yours was: ${texts.map((x) => `“${x.text}”`).join(", ")}.` : "" };
}
