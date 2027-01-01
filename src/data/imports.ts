/** Rows that an AI read from a file or a sheet, before a person lets them in: what may be sent, and what each row would do. */
import { plainDomain, plainName } from "./commercial";
import { CATEGORIES } from "./finance";
import { CURRENCIES } from "./plan";
import { VENDOR_CATEGORIES } from "./purchases";
import { isDay, isRecord, isText } from "./shared-work";
import { DEPARTMENTS, PRIORITIES, STATUSES } from "./work";

type Value = string | number;
export type Values = Record<string, Value>;
type Field = { id: string; label: string; about: string; need?: true; type?: "amount" | "day" | "site" | "person" | "long"; of?: readonly string[] };
export const IMPORT_KINDS = [
  { id: "supplier", one: "supplier", many: "suppliers", companyWide: true, fields: [
    { id: "name", label: "Name", about: "Name of the company.", need: true }, { id: "category", label: "Category", about: "What it supplies.", of: VENDOR_CATEGORIES.map((c) => c.id) }, { id: "city", label: "City", about: "City." }] },
  { id: "company", one: "sponsor company", many: "sponsor companies", companyWide: true, fields: [
    { id: "name", label: "Name", about: "Name of the company.", need: true }, { id: "parent", label: "Parent company", about: "The company it belongs to." }, { id: "aliases", label: "Other names", about: "Other names, with commas." }, { id: "domain", label: "Website", about: "Address of its website.", type: "site" }] },
  { id: "cost", one: "cost", many: "costs", companyWide: false, fields: [
    { id: "supplier", label: "Supplier", about: "Who is paid: a company.", need: true }, { id: "title", label: "What for", about: "What it is for.", need: true }, { id: "amount", label: "Amount", about: "A number with at most two decimals, never text.", need: true, type: "amount" },
    { id: "currency", label: "Currency", about: "Never guess it.", need: true, of: CURRENCIES }, { id: "category", label: "Category", about: "Kind of cost.", of: CATEGORIES }, { id: "due", label: "Due", about: "YYYY-MM-DD", type: "day" }, { id: "invoice", label: "Invoice number", about: "Number of the invoice." }] },
  { id: "task", one: "task", many: "tasks", companyWide: false, fields: [
    { id: "title", label: "Title", about: "What has to be done.", need: true }, { id: "brief", label: "Brief", about: "More about it.", type: "long" }, { id: "due", label: "Due", about: "YYYY-MM-DD", type: "day" }, { id: "department", label: "Department", about: "Department.", of: DEPARTMENTS },
    { id: "priority", label: "Priority", about: "Priority.", of: PRIORITIES }, { id: "status", label: "Status", about: "Status.", of: STATUSES.map((s) => s.id) }, { id: "owner", label: "Owner", about: "Id of a person from portal_overview. Leave it out when you are not sure.", type: "person" }] },
] as const satisfies readonly { id: string; one: string; many: string; companyWide: boolean; fields: readonly Field[] }[];
export type ImportKind = (typeof IMPORT_KINDS)[number]["id"];
export const importKind = (id: string) => IMPORT_KINDS.find((k) => k.id === id)!;
export const fieldsOf = (kind: ImportKind): readonly Field[] => importKind(kind).fields;
export const MOST_ROWS = 300;

/** `key` names the row in its file for good, `where` tells people where to find it. */
export type SourceRow = { key: string; where: string; values: Record<string, unknown> };
export type ImportInput = { kind: ImportKind; scope: string; source: string; rows: SourceRow[] };
/** What came from this row the last time, and the record it became. */
export type Known = { key: string; recordId: string; values: Values };
/** A record of the portal as the import sees it. `locked` says why it cannot change here. */
export type Here = { id: string; version: number; values: Values; /** Nobody may add the same one again. */ strong: string[]; /** Looks like the same one. */ weak: string[]; locked: string };
export type RowState = "new" | "changed" | "same" | "invalid";
export type CheckedRow = { key: string; where: string; name: string; state: RowState; note: string; values: Values; changes: { field: string; from: Value; to: Value }[]; recordId: string; version: number };

/* ---------- What may be sent ---------- */

const PERSONAL = /[^\s@]+@[^\s@]+\.[^\s@]+|\+\d[\d\s()./-]{7,}\d/;
/** Says what is wrong with the whole list, so that nothing of it is kept. */
export function whyNotSent(x: unknown): string {
  if (!isRecord(x) || !IMPORT_KINDS.some((k) => k.id === x.kind)) return `“kind” is one of: ${IMPORT_KINDS.map((k) => k.id).join(", ")}.`;
  const kind = importKind(x.kind as string), fields = kind.fields.map((f) => f.id as string);
  if (!isText(x.source, 200) || !x.source.trim()) return "“source” is missing: the name of the file and the sheet, the same each time.";
  if (!isText(x.scope, 80) || (!kind.companyWide && (!x.scope || (kind.id === "cost" && x.scope === "company")))) return `Choose the event these ${kind.many} belong to.`;
  if (!Array.isArray(x.rows) || !x.rows.length) return "“rows” is missing.";
  if (x.rows.length > MOST_ROWS) return `Send at most ${MOST_ROWS} rows at a time, and give each part its own source name.`;
  if (PERSONAL.test(x.source)) return "Leave email addresses and phone numbers out of the source name.";
  for (const [i, r] of x.rows.entries()) {
    const at = `Row ${i + 1} of the list`;
    if (!isRecord(r) || !isText(r.key, 200) || !r.key.trim() || !isText(r.where, 200) || !isRecord(r.values)) return `${at} needs a “key”, “where” and “values”.`;
    const extra = Object.keys(r.values).filter((k) => !fields.includes(k));
    if (extra.length) return `${at} has “${extra[0].slice(0, 80)}”. For ${kind.many} only these are taken: ${fields.join(", ")}. Names, emails and phone numbers of people stay out.`;
    if (Object.values(r.values).some((v) => v !== null && typeof v !== "string" && typeof v !== "number")) return `${at} has a value that is not text or a number.`;
    if ([r.key, r.where, ...Object.values(r.values)].some((v) => typeof v === "string" && PERSONAL.test(v))) return `${at} has an email address or a phone number in it. Personal data is not imported yet. Leave it out and send the list again.`;
  }
  return "";
}
export const toInput = (x: ImportInput): ImportInput => ({ kind: x.kind, scope: importKind(x.kind).companyWide ? "company" : x.scope, source: x.source.trim(), rows: x.rows.map((r) => ({ key: r.key.trim(), where: r.where.trim(), values: r.values })) });

/** The value as the portal keeps it, or what is wrong with it. */
function read(f: Field, raw: unknown, people: readonly { id: string }[]): { value: Value } | { problem: string } {
  const text = typeof raw === "string" ? raw.trim() : raw ?? "";
  if (text === "") return f.need ? { problem: `${f.label} is missing.` } : { value: "" };
  if (f.type === "amount") {
    if (typeof text !== "number") return { problem: `${f.label} is not a number: “${String(text).slice(0, 40)}”.` };
    return !(text > 0) || text >= 1e12 ? { problem: `${f.label} has to be more than zero.` } : Math.abs(Math.round(text * 100) - text * 100) > 1e-4 ? { problem: `${f.label} has more than two decimals.` } : { value: Math.round(text * 100) / 100 };
  }
  const s = String(text);
  if (s.length > (f.type === "long" ? 20_000 : 300)) return { problem: `${f.label} is too long.` };
  if (f.type === "day") return isDay(s) ? { value: s } : { problem: `${f.label} is not a date like 2027-06-30: “${s.slice(0, 40)}”.` };
  if (f.type === "person") return people.some((p) => p.id === s) ? { value: s } : { problem: "This owner is not in the portal." };
  if (f.type === "site") return /^[^\s.]+(\.[^\s.]+)+$/.test(plainDomain(s)) ? { value: plainDomain(s) } : { problem: `${f.label} is not an address: “${s.slice(0, 40)}”.` };
  if (f.of) { const found = f.of.find((o) => o.toLowerCase() === s.toLowerCase()); return found ? { value: found } : { problem: `${f.label} “${s.slice(0, 40)}” is not in the list: ${f.of.join(", ")}.` }; }
  return { value: s };
}

/* ---------- What is the same ---------- */

const low = (x: unknown) => String(x ?? "").trim().toLowerCase();
/** The marks by which the portal knows that two are the same. */
export function marks(kind: ImportKind, v: Values): { strong: string[]; weak: string[] } {
  if (kind === "supplier") return { strong: [`n ${plainName(String(v.name))}`], weak: [] };
  if (kind === "company") return { strong: [...[v.name, ...String(v.aliases ?? "").split(",")].map((n) => plainName(String(n))).filter(Boolean).map((n) => `n ${n}`), ...(v.domain ? [`d ${plainDomain(String(v.domain))}`] : [])], weak: [] };
  if (kind === "cost") return v.invoice ? { strong: [`i ${low(v.supplier)}|${low(v.invoice)}`], weak: [] } : { strong: [], weak: [[v.supplier, v.title, v.amount, v.currency, v.due].map(low).join("|")] };
  return { strong: [], weak: [`${low(v.title)}|${low(v.due)}`] };
}

/* ---------- What each row would do ---------- */

/** Compares every row with what came from it before and with what is in the portal now. Nothing is added twice, and what people changed here stays. */
export function checkImport(input: ImportInput, here: Here[], known: Known[], people: readonly { id: string }[]): CheckedRow[] {
  const fields = fieldsOf(input.kind), label = (id: string) => fields.find((f) => f.id === id)!.label;
  const byId = new Map(here.map((h) => [h.id, h])), links = new Map(known.map((k) => [k.key, k]));
  const keys = new Map<string, number>();
  for (const r of input.rows) keys.set(r.key, (keys.get(r.key) ?? 0) + 1);
  // Records that a row of this file already stands for, so that one record never answers for two rows.
  const taken = new Map<string, string>(), added = new Map<string, string>();
  for (const r of input.rows) { const k = links.get(r.key); if (k && keys.get(r.key) === 1) taken.set(k.recordId, r.where); }
  return input.rows.map((r): CheckedRow => {
    const values: Values = {}, problems: string[] = [], link = links.get(r.key), old = link && byId.get(link.recordId);
    for (const f of fields) {
      if (!(f.id in r.values)) { if (f.need) problems.push(`${f.label} is missing.`); continue; }
      const x = read(f, r.values[f.id], people);
      if ("problem" in x) problems.push(x.problem);
      // An empty cell in a list of choices says nothing.
      else if (!(x.value === "" && f.of)) values[f.id] = x.value;
    }
    const name = String(r.values.name ?? r.values.title ?? "").trim().slice(0, 300) || "No name";
    const row = (state: RowState, note = "", more: Partial<CheckedRow> = {}): CheckedRow => ({ key: r.key, where: r.where, name, state, note, values, changes: [], recordId: "", version: 0, ...more });
    if (keys.get(r.key)! > 1) return row("invalid", "Another row of this file has the same key, so they cannot be told apart.");
    if (problems.length) return row("invalid", problems.join(" "));
    const now = { ...old?.values, ...values }, { strong, weak } = marks(input.kind, now);
    const twin = here.find((h) => h.id !== old?.id && strong.some((m) => h.strong.includes(m))), sameRow = strong.map((m) => added.get(m)).find(Boolean);
    if (link) {
      if (!old) return row("invalid", "It was added from this row before, and it is no longer here or you cannot open it.");
      const changes: CheckedRow["changes"] = [], both: string[] = [];
      for (const [field, to] of Object.entries(values)) {
        const from = old.values[field] ?? "", last = link.values[field] ?? "";
        if (to === from || to === last) continue;
        if (from === last) changes.push({ field, from, to }); else both.push(label(field));
      }
      if (both.length) return row("invalid", `Changed in the file and also in the portal: ${both.join(", ")}. Decide which one is right, and change it in the portal.`);
      if (!changes.length) return row("same", "Nothing new in this row.", { recordId: old.id, version: old.version });
      if (old.locked) return row("invalid", old.locked);
      if (twin || sameRow) return row("invalid", twin ? `${Object.values(twin.values)[0]} is already here.` : `The same as ${sameRow}.`);
      strong.forEach((m) => added.set(m, r.where));
      return row("changed", "", { changes, recordId: old.id, version: old.version });
    }
    const found = twin ?? here.find((h) => !taken.has(h.id) && weak.some((m) => h.weak.includes(m)));
    if (found) {
      if (taken.has(found.id)) return row("invalid", `The same as ${taken.get(found.id)}.`);
      if (input.kind === "cost" && (found.values.amount !== values.amount || found.values.currency !== values.currency)) return row("invalid", `Invoice ${values.invoice} from ${values.supplier} is already here with another amount.`);
      taken.set(found.id, r.where);
      return row("same", "Already in the portal.", { recordId: found.id, version: found.version });
    }
    if (sameRow) return row("invalid", `The same as ${sameRow}.`);
    strong.forEach((m) => added.set(m, r.where));
    return row("new");
  });
}
export type Counts = Record<RowState, number>;
export const countRows = (rows: CheckedRow[]): Counts => rows.reduce((n, r) => ({ ...n, [r.state]: n[r.state] + 1 }), { new: 0, changed: 0, same: 0, invalid: 0 });
export const wouldAdd = (rows: CheckedRow[]) => rows.some((r) => r.state === "new" || r.state === "changed");

/* ---------- What the screen gets ---------- */

export type WaitingImport = { id: string; kind: ImportKind; scope: string; source: string; agent: string; madeAt: string; rows: CheckedRow[]; /** What the person saw. Something else may not be approved. */ seen: string };
export type PastImport = { id: string; kind: ImportKind; scope: string; source: string; agent: string; decidedAt: string; approved: boolean; counts: { added: number; changed: number; same: number; left: number } | null };
export type Imports = { waiting: WaitingImport[]; past: PastImport[] };
export type Decision = { id: string; seen: string; skip: string[] };
export const isDecision = (x: unknown): x is Decision => isRecord(x) && isText(x.id, 36) && isText(x.seen, 64) && Array.isArray(x.skip) && x.skip.length <= MOST_ROWS && x.skip.every((k) => isText(k, 200));
