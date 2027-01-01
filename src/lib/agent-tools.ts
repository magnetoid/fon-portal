/** What an agent can do in the portal. Each tool calls the address that the screens call, so the same checks and rights apply. */
import { GET as allRecords, PUT as putRecords } from "@/app/api/business/route";
import { GET as allEvents } from "@/app/api/events/route";
import { GET as allPages, PUT as putPage } from "@/app/api/pages/route";
import { GET as allWork, PUT as putWork } from "@/app/api/work/route";
import { POST as putComment } from "@/app/api/work/comments/route";
import { AGENT_TOOLS } from "@/data/agents";
import type { SavedEvent } from "@/data/events";
import { countRows, toInput, whyNotSent, wouldAdd, type ImportInput } from "@/data/imports";
import { isStep } from "@/data/merge";
import { BLOCKS, newBlock, type Block, type BlockType } from "@/data/shared";
import type { SavedBusiness } from "@/data/shared-business";
import { MONEY_KINDS } from "@/data/shared-money";
import type { SavedEntry } from "@/data/shared-pages";
import { PORTAL_KINDS } from "@/data/shared-portal";
import { isRecord, type SavedWork } from "@/data/shared-work";
import { DEPARTMENTS, PRIORITIES, STATUSES } from "@/data/work";
import type { Agent } from "./agent";
import { checkRows, ImportProblem, readWorld } from "./imports";
import { todayAtFon } from "./outside";
import { asPerson } from "./session";

/** A sentence for the agent that says what went wrong. */
class Refused extends Error {}
const no = (why: string): never => { throw new Refused(why); };
async function answer<T>(r: Response | Promise<Response>): Promise<T> {
  const x = await (await r).json();
  if (!(await r).ok) no((x as { error?: string }).error ?? "The portal does not answer right now.");
  return x as T;
}
const send = (method: string, body: unknown) => new Request("http://portal.invalid/", { method, body: JSON.stringify(body) });

type Args = Record<string, unknown>;
const text = (a: Args, k: string) => (typeof a[k] === "string" ? a[k].trim() : "");
const need = (a: Args, k: string) => text(a, k) || no(`“${k}” is missing.`);
const most = (a: Args) => Math.min(Math.max(Math.trunc(Number(a.limit)) || 25, 1), 100);
const has = (x: unknown, words: string) => !words || JSON.stringify(x).toLowerCase().includes(words.toLowerCase());
const some = <T,>(all: T[], a: Args) => ({ found: all.length, shown: all.slice(0, most(a)) });
/** People change approvals, money and access themselves. */
const ONLY_PEOPLE = new Set<string>([...MONEY_KINDS, ...PORTAL_KINDS, "approval", "purchase", "order"]);

const task = ({ id, type, title, scope, projectId, status, due, ownerId, version, movedAt }: SavedWork) => ({ id, type, title, event: scope, project: projectId, status, due, owner: ownerId, last_change: movedAt, version });
const pageLine = (e: Extract<SavedEntry, { kind: "page" }>) => ({ id: e.record.id, title: e.record.title, event: e.record.scope, updated: e.record.updatedAt, version: e.version });
const nameOf = (r: object) => { const x = r as Args; return [x.title, x.name, x.subject, x.code].find((v) => typeof v === "string" && v) ?? ""; };
const pagesNow = async () => (await answer<SavedEntry[]>(allPages()));
const isPage = (e: SavedEntry): e is Extract<SavedEntry, { kind: "page" }> => e.kind === "page";
/** Fields of `changes` replace the old ones, and objects join one level at a time. */
function joined(old: unknown, changes: unknown): unknown {
  if (!isRecord(old) || !isRecord(changes)) return changes;
  const next = { ...old };
  for (const [k, v] of Object.entries(changes)) if (!["__proto__", "constructor", "prototype"].includes(k)) next[k] = joined(old[k], v);
  return next;
}
function blocks(x: unknown): Block[] {
  if (x === undefined) return [];
  if (!Array.isArray(x)) return no("“add” is a list of blocks.");
  return x.map((b) => {
    if (!isRecord(b) || !BLOCKS.some((t) => t.id === b.type) || b.type === "image") return no("Each block needs a type: text, heading, bullet, todo, table, link or divider.");
    return { ...newBlock(b.type as BlockType, typeof b.text === "string" ? b.text : ""), ...(b.type === "todo" ? { done: b.done === true } : {}), ...(b.type === "link" && typeof b.url === "string" ? { url: b.url } : {}), ...(b.type === "table" && Array.isArray(b.rows) ? { rows: b.rows as string[][] } : {}) };
  });
}

const RUN: Record<string, (a: Args, agent: Agent) => Promise<unknown>> = {
  async portal_overview(_a, agent) {
    const [events, people] = await Promise.all([answer<SavedEvent[]>(allEvents()), (await asPerson()).rpc("colleagues")]);
    if (people.error) no("The portal does not answer right now.");
    return { today: todayAtFon(), workingFor: { id: agent.me.id, name: agent.me.name }, mayChange: agent.mayChange, events: [{ id: "company", name: "Company" }, ...events.map((e) => ({ id: e.id, code: e.code, name: e.name, archived: e.archived }))],
      people: people.data, departments: DEPARTMENTS, priorities: PRIORITIES, statuses: STATUSES };
  },
  async find_tasks(a, { me }) {
    const owner = text(a, "owner") === "me" ? me.id : text(a, "owner");
    const all = (await answer<SavedWork[]>(allWork())).filter((w) => (!text(a, "event") || w.scope === a.event) && (!text(a, "status") || w.status === a.status) && (!owner || w.ownerId === owner) && (!text(a, "project") || w.projectId === a.project)
      && (!text(a, "due_before") || (!!w.due && w.due < text(a, "due_before"))) && (a.open !== true || w.status !== "done") && has([w.title, w.details.brief], text(a, "text")));
    return some(all.toSorted((x, y) => (x.due ?? "9").localeCompare(y.due ?? "9")).map(task), a);
  },
  async read_task(a) {
    const w = (await answer<SavedWork[]>(allWork())).find((x) => x.id === need(a, "id")) ?? no("There is no such task, or you may not open it.");
    return { ...task(w), ...w.details, comments: w.comments };
  },
  async save_task(a) {
    const id = text(a, "id"), old = id ? (await answer<SavedWork[]>(allWork())).find((x) => x.id === id) ?? no("There is no such task, or you may not open it.") : null;
    if (old && Number.isInteger(a.version) && a.version !== old.version) no("Somebody changed it since you read it. Read it again first.");
    const given = <T,>(k: string, was: T) => (a[k] === undefined ? was : ((typeof a[k] === "string" ? (a[k] as string).trim() || null : a[k]) as T));
    const status = given("status", old?.status ?? "backlog");
    if (status !== old?.status && (status === "done" ? old?.status === "review" : false)) no("It waits for approval. A person approves it.");
    const w = { id: old?.id ?? crypto.randomUUID(), type: old?.type ?? (a.type === "project" ? "project" : "task"), title: given("title", old?.title ?? ""), scope: given("event", old?.scope ?? "company"), projectId: given("project", old?.projectId ?? null), status, due: given("due", old?.due ?? null), ownerId: given("owner", old?.ownerId ?? null), version: old?.version ?? 0,
      details: { ...(old?.details ?? { links: [] }), department: given("department", old?.details.department ?? "Production"), priority: given("priority", old?.details.priority ?? "Normal"), brief: given("brief", old?.details.brief ?? "") ?? "" } };
    const { version } = await answer<{ version: number }>(putWork(send("PUT", w)));
    return { saved: true, id: w.id, version };
  },
  async comment_on_task(a, { name }) {
    await answer(putComment(send("POST", { id: crypto.randomUUID(), workId: need(a, "id"), text: `${need(a, "text")}\n\nWritten by ${name} (AI)` })));
    return { saved: true };
  },
  async find_pages(a) {
    const all = (await pagesNow()).filter(isPage).filter((e) => (!text(a, "event") || e.record.scope === a.event) && has([e.record.title, e.record.blocks.map((b) => b.text)], text(a, "text")));
    return some(all.map(pageLine), a);
  },
  async read_page(a) {
    const all = await pagesNow(), e = all.filter(isPage).find((x) => x.record.id === need(a, "id")) ?? no("There is no such page, or you may not open it.");
    return { ...pageLine(e), blocks: e.record.blocks, comments: all.flatMap((c) => (c.kind === "comment" && c.record.pageId === e.record.id ? [c.record] : [])) };
  },
  async save_page(a) {
    const id = text(a, "id"), old = id ? (await pagesNow()).filter(isPage).find((x) => x.record.id === id) ?? no("There is no such page, or you may not open it.") : null;
    if (old && a.version !== old.version) no("Somebody changed it since you read it, or “version” is missing. Read the page again first.");
    const edits = a.change === undefined ? [] : Array.isArray(a.change) && a.change.every(isRecord) ? a.change : no("“change” is a list of blocks with their id.");
    const was = old?.record.blocks ?? [], lost = edits.find((c) => !was.some((b) => b.id === c.id));
    if (lost) no(`This page has no block “${String(lost.id)}”.`);
    const now = was.map((b) => { const c = edits.find((x) => x.id === b.id); return c ? { ...b, ...(typeof c.text === "string" ? { text: c.text } : {}), ...(typeof c.done === "boolean" && b.type === "todo" ? { done: c.done } : {}), ...(Array.isArray(c.rows) && b.type === "table" ? { rows: c.rows } : {}) } : b; });
    const record = { id: old?.record.id ?? crypto.randomUUID(), title: text(a, "title") || old?.record.title || need(a, "title"), scope: old?.record.scope ?? (text(a, "event") || "company"), module: old?.record.module ?? "", blocks: [...now, ...blocks(a.add)] };
    const { version } = await answer<{ version: number }>(putPage(send("PUT", { kind: "page", version: old?.version ?? 0, record })));
    return { saved: true, id: record.id, version };
  },
  async find_dates(a) {
    return some((await pagesNow()).flatMap((e) => (e.kind === "date" ? [{ id: e.record.id, kind: e.record.kind, title: e.record.title, event: e.record.scope, date: e.record.date }] : []))
      .filter((d) => (!text(a, "event") || d.event === a.event) && d.date >= text(a, "from") && d.date <= (text(a, "until") || "9999")).toSorted((x, y) => x.date.localeCompare(y.date)), a);
  },
  async add_date(a) {
    const record = { id: crypto.randomUUID(), kind: a.kind === "hold" ? "hold" : "milestone", title: need(a, "title"), scope: text(a, "event") || "company", date: need(a, "date") };
    await answer(putPage(send("PUT", { kind: "date", version: 0, record })));
    return { saved: true, id: record.id };
  },
  async find_records(a) {
    const all = await answer<SavedBusiness[]>(allRecords());
    if (!text(a, "kind") && !text(a, "text")) return { kinds: Object.entries(Object.groupBy(all, (r) => r.kind)).map(([kind, x]) => ({ kind, count: x!.length })) };
    return some(all.filter((r) => (!text(a, "kind") || r.kind === a.kind) && (!text(a, "event") || (r.record as Args).scope === a.event) && has(r.record, text(a, "text"))).map((r) => ({ id: r.id, kind: r.kind, name: nameOf(r.record), event: (r.record as Args).scope ?? null, version: r.version })), a);
  },
  async read_record(a) {
    const r = (await answer<SavedBusiness[]>(allRecords())).find((x) => x.id === need(a, "id")) ?? no("There is no such record, or you may not open it.");
    return { ...r, agentsMayChange: !ONLY_PEOPLE.has(r.kind) };
  },
  async change_record(a) {
    const r = (await answer<SavedBusiness[]>(allRecords())).find((x) => x.id === need(a, "id")) ?? no("There is no such record, or you may not open it.");
    if (ONLY_PEOPLE.has(r.kind)) no("Money, approvals and access are changed by people, in the portal.");
    if (a.version !== r.version) no("Somebody changed it since you read it, or “version” is missing. Read the record again first.");
    if (!isRecord(a.changes) || !Object.keys(a.changes).length) no("“changes” is missing.");
    const next = joined(r.record, a.changes) as Args;
    if (next.id !== (r.record as Args).id) no("The id stays.");
    if (isStep(r.record, next)) no("This is a decision or a next step, such as an approval, a signature or a new state. A person does that in the portal.");
    await answer(putRecords(send("PUT", [{ kind: r.kind, version: r.version, record: next }])));
    return { saved: true, id: r.id, version: r.version + 1 };
  },
  async propose_import(a) {
    const sent = { kind: a.kind, scope: text(a, "event"), source: a.source, rows: a.rows }, why = whyNotSent(sent);
    if (why) no(why);
    const input = toInput(sent as ImportInput), rows = await checkRows(input, await readWorld()), { new: added, changed, same, invalid } = countRows(rows);
    const result = { new: added, changed, already_there: same, problems: invalid, rows_with_problems: rows.filter((r) => r.state === "invalid").slice(0, 50).map((r) => ({ key: r.key, where: r.where, problem: r.note })) };
    if (!wouldAdd(rows)) return { waiting: false, ...result, next: invalid ? "Nothing was kept. Correct these rows in the file, or tell the person about them." : "Everything in this list is already in the portal." };
    const { data, error } = await (await asPerson()).rpc("propose_import", { of_kind: input.kind, place: input.scope, from_source: input.source, new_rows: input.rows });
    if (error) no(/^PT4/.test(error.code) ? error.message : "The portal does not answer right now.");
    return { waiting: true, id: data, ...result, next: "Nothing is added yet. Ask the person to look at the rows in Settings, AI & MCP, and to approve them." };
  },
  async find_imports() {
    const { data, error } = await (await asPerson()).from("imports").select("id,kind,scope_id,source,made_at,decided_at,approved,counts").order("made_at", { ascending: false }).limit(50);
    if (error) no("The portal does not answer right now.");
    return data!.map((i) => ({ id: i.id, kind: i.kind, event: i.scope_id, source: i.source, sent: i.made_at, state: !i.decided_at ? "waits for a person" : i.approved ? "approved" : "declined", result: i.counts }));
  },
};

export async function runTool(name: string, args: unknown, agent: Agent): Promise<{ content: { type: "text"; text: string }[]; isError?: true }> {
  const tool = AGENT_TOOLS.find((t) => t.name === name);
  const say = (x: unknown) => [{ type: "text" as const, text: typeof x === "string" ? x : JSON.stringify(x) }];
  try {
    if (tool!.changes && !agent.mayChange) no("This key may only read.");
    return { content: say(await RUN[name](isRecord(args) ? args : {}, agent)) };
  } catch (e) {
    if (e instanceof ImportProblem) return { content: say(e.message), isError: true };
    if (!(e instanceof Refused)) console.error(`Agent tool ${name} failed`, e instanceof Error ? e.name : "");
    return { content: say(e instanceof Refused ? e.message : "The portal could not do this right now."), isError: true };
  }
}
