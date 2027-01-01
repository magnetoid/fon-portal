/** Imports on the server: compares proposed rows with the database as the person who asks, and turns approved rows into records. */
import { createHash } from "node:crypto";
import { GET as allRecords } from "@/app/api/business/route";
import { GET as allWork } from "@/app/api/work/route";
import { checkImport, marks, type CheckedRow, type Here, type ImportInput, type ImportKind, type Known, type Values } from "@/data/imports";
import { random } from "@/data/numbering";
import { businessId, isBusinessInput, type BusinessInput, type SavedBusiness } from "@/data/shared-business";
import { isWorkInput, type SavedWork, type WorkInput } from "@/data/shared-work";
import { asPerson } from "./session";

/** A sentence for people that says why it did not work. */
export class ImportProblem extends Error { constructor(message: string, readonly status: number) { super(message); } }
async function answer<T>(r: Response): Promise<T> {
  const x = await r.json();
  if (!r.ok) throw new ImportProblem((x as { error?: string }).error ?? "The database does not answer right now.", r.status);
  return x as T;
}
type Any = Record<string, unknown>;
const KIND = { supplier: "vendor", company: "company", cost: "expense" } as const;
const text = (x: unknown) => (typeof x === "string" ? x : "");
type Part = { label: string; amount: number; day: number | null; date: string | null };

function valuesOf(kind: ImportKind, r: Any): Values {
  if (kind === "supplier") return { name: text(r.name), category: text(r.category), city: text(r.city) };
  if (kind === "company") return { name: text(r.name), parent: text(r.parent), aliases: text(r.aliases), domain: text(r.domain) };
  const parts = (r.parts ?? []) as Part[];
  return { supplier: text(r.party), title: text(r.title), amount: Number(r.amount), currency: text(r.currency), category: text(r.category), due: parts.length === 1 ? parts[0].date ?? "" : "", invoice: text(r.ref) };
}
const taskValues = (w: SavedWork): Values => ({ title: w.title, brief: w.details.brief, due: w.due ?? "", department: w.details.department, priority: w.details.priority, status: w.status, owner: w.ownerId ?? "" });

/** Everything that rows are compared with, read once. */
export type World = { records: SavedBusiness[]; work: SavedWork[]; people: { id: string; name: string }[] };
export async function readWorld(): Promise<World> {
  const [records, work, people] = await Promise.all([allRecords().then((r) => answer<SavedBusiness[]>(r)), allWork().then((r) => answer<SavedWork[]>(r)), (await asPerson()).rpc("colleagues")]);
  if (people.error) throw new ImportProblem("The database does not answer right now.", 503);
  return { records, work, people: people.data };
}
function hereOf(kind: ImportKind, scope: string, world: World): Here[] {
  if (kind === "task") return world.work.filter((w) => w.type === "task" && w.scope === scope).map((w) => { const values = taskValues(w); return { id: w.id, version: w.version, values, ...marks(kind, values), locked: "" }; });
  const paid = new Set(world.records.filter((r) => r.kind === "payment").map((r) => (r.record as unknown as Any).key));
  return world.records.filter((r) => r.kind === KIND[kind]).flatMap((r): Here[] => {
    const x = r.record as unknown as Any, id = text(x.id);
    if (x.removed || (kind === "cost" && (x.cancelled || x.dir !== "out"))) return [];
    const values = valuesOf(kind, x), own = marks(kind, values);
    // The website of a record that was joined still leads to the company that was kept.
    const joined = kind !== "company" ? [] : world.records.filter((j) => j.kind === "join" && (j.record as unknown as Any).keep === id && !(j.record as unknown as Any).undone).flatMap((j) => marks(kind, valuesOf(kind, (j.record as unknown as { other: Any }).other)).strong);
    const locked = x.hidden ? "You cannot see all of this record, so it cannot change here." : kind !== "cost" ? "" : x.approved || paid.has(`expense:${id}`) ? "This cost was already approved or paid. Change it in Finance." : ((x.parts as Part[]) ?? []).length > 1 ? "This cost is paid in parts. Change it in Finance." : "";
    return [{ id, version: r.version, values, strong: [...own.strong, ...joined], weak: x.scope === undefined || x.scope === scope ? own.weak : [], locked }];
  });
}

export async function checkRows(input: ImportInput, world: World): Promise<CheckedRow[]> {
  const { data, error } = await (await asPerson()).from("import_links").select("row_key,record_id,row_values").match({ kind: input.kind, scope_id: input.scope, source: input.source }).limit(10_000).returns<{ row_key: string; record_id: string; row_values: Values }[]>();
  if (error) throw new ImportProblem("The database does not answer right now.", 503);
  return checkImport(input, hereOf(input.kind, input.scope, world), data.map((k): Known => ({ key: k.row_key, recordId: k.record_id, values: k.row_values })), world.people);
}
/** Changes when anything about the preview changes. */
export const seenOf = (rows: CheckedRow[]) => createHash("sha256").update(JSON.stringify(rows)).digest("hex");

/** The records that these rows become. */
export function toSave(input: ImportInput, rows: CheckedRow[], world: World, me: string, now: string) {
  const entries: BusinessInput[] = [], tasks: WorkInput[] = [], links: { key: string; recordId: string; values: Values }[] = [];
  for (const r of rows) {
    if (r.state === "invalid") continue;
    let recordId = r.recordId;
    const change: Values = r.state === "new" ? r.values : Object.fromEntries(r.changes.map((c) => [c.field, c.to]));
    if (r.state !== "same" && input.kind === "task") {
      const old = world.work.find((w) => w.id === recordId), v = { department: "Production", priority: "Normal", status: "backlog", brief: "", due: "", owner: "", ...(old ? taskValues(old) : {}), ...change } as Record<string, string>;
      const w = { id: old?.id ?? crypto.randomUUID(), type: "task", title: v.title, scope: old?.scope ?? input.scope, projectId: old?.projectId ?? null, status: v.status, due: v.due || null, ownerId: v.owner || null, version: old?.version ?? 0,
        details: { ...(old?.details ?? { links: [] }), department: v.department, priority: v.priority, brief: v.brief } };
      if (!isWorkInput(w)) throw new ImportProblem(`${r.where} cannot be saved like this.`, 422);
      tasks.push(w); recordId = w.id;
    } else if (r.state !== "same" && input.kind !== "task") {
      const kind = KIND[input.kind], old = world.records.find((x) => x.id === businessId(kind, recordId))?.record as unknown as Any | undefined, v: Values = { ...(old ? valuesOf(input.kind, old) : {}), ...change };
      const id = old ? recordId : random(input.kind === "supplier" ? "v" : input.kind === "company" ? "a" : "e");
      const record: Any = input.kind === "supplier" ? { contact: "", email: "", documents: [], ...old, id, name: v.name, category: v.category ?? "Other", city: v.city ?? "" }
        : input.kind === "company" ? { contact: "", email: "", ownerId: me, ...old, id, name: v.name, parent: v.parent ?? "", aliases: v.aliases ?? "", domain: v.domain ?? "" }
        : { scope: input.scope, dir: "out", terms: "", link: "", stream: null, approved: null, cancelled: "", by: me, at: now, ...old, id, party: v.supplier, title: v.title, amount: v.amount, currency: v.currency, category: v.category ?? "Other", ref: v.invoice ?? "", invoiced: !!v.invoice || !!old?.invoiced,
          parts: [{ label: "Full amount", day: null, ...(old?.parts as Part[] | undefined)?.[0], amount: v.amount, date: v.due || null }] };
      const entry = { kind, version: old ? r.version : 0, record };
      if (!isBusinessInput(entry)) throw new ImportProblem(`${r.where} cannot be saved like this.`, 422);
      entries.push(entry); recordId = id;
    }
    links.push({ key: r.key, recordId, values: r.values });
  }
  return { entries, tasks, links };
}
