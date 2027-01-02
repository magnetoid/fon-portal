/** What an agent can do in the portal. Each tool calls the address that the screens call, so the same checks and rights apply. */
import { GET as allRecords, PUT as putRecords } from "@/app/api/business/route";
import { GET as allEvents } from "@/app/api/events/route";
import { GET as allPages, PUT as putPage } from "@/app/api/pages/route";
import { GET as allWork, PUT as putWork } from "@/app/api/work/route";
import { POST as putComment } from "@/app/api/work/comments/route";
import { AGENT_TOOLS } from "@/data/agents";
import type { SavedEvent } from "@/data/events";
import { countRows, toInput, whyNotSent, wouldAdd, type ImportInput } from "@/data/imports";
import { pageLink, recordLink, taskLink, type ChangeLine, type JanusSource } from "@/data/janus";
import { isStep } from "@/data/merge";
import { BLOCKS, newBlock, type Block, type BlockType } from "@/data/shared";
import { isBusinessInput, whyNotSaved, type SavedBusiness } from "@/data/shared-business";
import { MONEY_KINDS } from "@/data/shared-money";
import { isEntryInput, type SavedEntry } from "@/data/shared-pages";
import { PORTAL_KINDS } from "@/data/shared-portal";
import { isRecord, isUuid, isWorkInput, type SavedWork } from "@/data/shared-work";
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

const task = ({ id, type, title, scope, projectId, status, due, ownerId, version, movedAt }: SavedWork) => ({ id, type, title, event: scope, project: projectId, status, due, owner: ownerId, last_change: movedAt, version, link: taskLink(id) });
const pageLine = (e: Extract<SavedEntry, { kind: "page" }>) => ({ id: e.record.id, title: e.record.title, event: e.record.scope, updated: e.record.updatedAt, version: e.version, link: pageLink(e.record.id) });
const nameOf = (r: object) => { const x = r as Args; return [x.title, x.name, x.subject, x.code].find((v) => typeof v === "string" && v) ?? ""; };
const plainId = (r: SavedBusiness) => String((r.record as Args).id ?? "");
const linked = (r: SavedBusiness) => { const link = recordLink(r.kind, plainId(r)); return link ? { link } : {}; };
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

/** A change that is ready and not saved yet. An agent with the right to change saves it at once, and for Janus the person looks at it first. */
type Plan = { title: string; href: string; /** What the person reads. Only asked for when a person decides. */ lines: () => Promise<ChangeLine[]>; /** Saves only on top of what was read now. */ version?: number; save: () => Promise<unknown> };
const clip = (x: string, most: number) => (x.length > most ? `${x.slice(0, most)}…` : x);
const shownAs = (x: unknown): string => (x === undefined || x === null || x === "" ? "" : typeof x === "string" ? x : typeof x === "boolean" ? (x ? "yes" : "no") : typeof x === "number" ? String(x) : Array.isArray(x) ? x.map(shownAs).join("; ") : Object.entries(x as object).filter(([k]) => k !== "id").map(([k, v]) => `${k}: ${shownAs(v)}`).join(", "));
const line = (name: string, from: unknown, to: unknown): ChangeLine[] => { const [f, t] = [shownAs(from), shownAs(to)]; return f === t ? [] : [{ name, from: f, to: t }]; };
/** Names instead of ids, for people. */
async function names(): Promise<(id: unknown) => string> {
  const [events, people, work] = await Promise.all([answer<SavedEvent[]>(allEvents()), (await asPerson()).rpc("colleagues"), answer<SavedWork[]>(allWork())]);
  const all = new Map<unknown, string>([["company", "Company"], ...events.map((e) => [e.id, e.name] as const), ...((people.data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name] as const), ...work.map((w) => [w.id, w.title] as const)]);
  return (id) => (id ? all.get(id) ?? "Unknown" : "");
}
const spoken = (k: string) => { const x = k.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(); return x[0].toUpperCase() + x.slice(1); };
function differences(old: unknown, changes: Args, at = ""): ChangeLine[] {
  const was = isRecord(old) ? old : {};
  return Object.entries(changes).flatMap(([k, v]) => { const name = at ? `${at}, ${spoken(k).toLowerCase()}` : spoken(k); return isRecord(v) && isRecord(was[k]) ? differences(was[k], v, name) : line(name, was[k], v); });
}

const PLAN: Record<string, (a: Args, agent: Agent, newId: string) => Promise<Plan>> = {
  async save_task(a, _agent, newId) {
    const id = text(a, "id"), old = id ? (await answer<SavedWork[]>(allWork())).find((x) => x.id === id) ?? no("There is no such task, or you may not open it.") : null;
    if (old && Number.isInteger(a.version) && a.version !== old.version) no("Somebody changed it since you read it. Read it again first.");
    const given = <T,>(k: string, was: T) => (a[k] === undefined ? was : ((typeof a[k] === "string" ? (a[k] as string).trim() || null : a[k]) as T));
    const status = given("status", old?.status ?? "backlog");
    if (status !== old?.status && (status === "done" ? old?.status === "review" : false)) no("It waits for approval. A person approves it.");
    const w = { id: old?.id ?? newId, type: old?.type ?? (a.type === "project" ? "project" : "task"), title: given("title", old?.title ?? ""), scope: given("event", old?.scope ?? "company"), projectId: given("project", old?.projectId ?? null), status, due: given("due", old?.due ?? null), ownerId: given("owner", old?.ownerId ?? null), version: old?.version ?? 0,
      details: { ...(old?.details ?? { links: [] }), department: given("department", old?.details.department ?? "Production"), priority: given("priority", old?.details.priority ?? "Normal"), brief: given("brief", old?.details.brief ?? "") ?? "" } };
    if (!isWorkInput(w)) no("This work is not complete, or a field has a value that is not allowed.");
    return {
      title: `${old ? "Change" : "Add"} the ${w.type} “${w.title}”`, href: taskLink(w.id), version: old?.version,
      async lines() {
        const name = await names(), label = (x: unknown) => STATUSES.find((s) => s.id === x)?.label ?? "", o = old?.details;
        if ([w.ownerId, w.projectId, w.scope].some((x) => name(x) === "Unknown")) no("There is no such person, project or event. Look at portal_overview.");
        return [...line("Title", old?.title, w.title), ...line("Event", name(old?.scope), name(w.scope)), ...line("Project", name(old?.projectId), name(w.projectId)), ...line("Status", label(old?.status), label(w.status)), ...line("Due date", old?.due, w.due),
          ...line("Owner", name(old?.ownerId), name(w.ownerId)), ...line("Department", o?.department, w.details.department), ...line("Priority", o?.priority, w.details.priority), ...line("Brief", o?.brief, w.details.brief)];
      },
      async save() { const { version } = await answer<{ version: number }>(putWork(send("PUT", w))); return { saved: true, id: w.id, version }; },
    };
  },
  async comment_on_task(a, { name }, newId) {
    const workId = need(a, "id"), text_ = need(a, "text"), w = (await answer<SavedWork[]>(allWork())).find((x) => x.id === workId) ?? no("There is no such task, or you may not open it.");
    return { title: `Comment on “${w.title}”`, href: taskLink(workId), lines: async () => line("Comment", "", text_),
      async save() { await answer(putComment(send("POST", { id: newId, workId, text: `${text_}\n\nWritten by ${name} (AI)` }))); return { saved: true }; } };
  },
  async save_page(a, _agent, newId) {
    const id = text(a, "id"), old = id ? (await pagesNow()).filter(isPage).find((x) => x.record.id === id) ?? no("There is no such page, or you may not open it.") : null;
    if (old && a.version !== old.version) no("Somebody changed it since you read it, or “version” is missing. Read the page again first.");
    const edits = a.change === undefined ? [] : Array.isArray(a.change) && a.change.every(isRecord) ? a.change : no("“change” is a list of blocks with their id.");
    const was = old?.record.blocks ?? [], lost = edits.find((c) => !was.some((b) => b.id === c.id));
    if (lost) no(`This page has no block “${String(lost.id)}”.`);
    const now = was.map((b) => { const c = edits.find((x) => x.id === b.id); return c ? { ...b, ...(typeof c.text === "string" ? { text: c.text } : {}), ...(typeof c.done === "boolean" && b.type === "todo" ? { done: c.done } : {}), ...(Array.isArray(c.rows) && b.type === "table" ? { rows: c.rows } : {}) } : b; });
    const added = blocks(a.add);
    const record = { id: old?.record.id ?? newId, title: text(a, "title") || old?.record.title || need(a, "title"), scope: old?.record.scope ?? (text(a, "event") || "company"), module: old?.record.module ?? "", blocks: [...now, ...added] };
    const entry = { kind: "page", version: old?.version ?? 0, record };
    if (!isEntryInput(entry)) no("This page is not complete, or it is too long.");
    return {
      title: `${old ? "Change" : "Add"} the page “${record.title}”`, href: pageLink(record.id), version: old?.version,
      async lines() {
        const words = (b: Block) => [b.type === "todo" ? (b.done ? "[x]" : "[ ]") : "", b.text, b.type === "link" ? b.url : "", b.type === "table" ? shownAs(b.rows) : ""].filter(Boolean).join(" ");
        return [...line("Title", old?.record.title, record.title), ...(old ? [] : line("Event", "", (await names())(record.scope))), ...now.flatMap((b, i) => line("Text", words(was[i]), words(b))), ...line("New text", "", added.map(words).join("\n"))];
      },
      async save() { const { version } = await answer<{ version: number }>(putPage(send("PUT", entry))); return { saved: true, id: record.id, version }; },
    };
  },
  async add_date(a, _agent, newId) {
    const record = { id: newId, kind: a.kind === "hold" ? "hold" : "milestone", title: need(a, "title"), scope: text(a, "event") || "company", date: need(a, "date") };
    const entry = { kind: "date", version: 0, record };
    if (!isEntryInput(entry)) no("This date is not complete. Send it as YYYY-MM-DD.");
    return { title: `Add the date “${record.title}”`, href: "/calendar", lines: async () => [...line("Date", "", record.date), ...line("Kind", "", record.kind === "hold" ? "Hold" : "Milestone"), ...line("Event", "", (await names())(record.scope))],
      async save() { await answer(putPage(send("PUT", entry))); return { saved: true, id: record.id }; } };
  },
  async change_record(a, { me }) {
    const r = (await answer<SavedBusiness[]>(allRecords())).find((x) => x.id === need(a, "id")) ?? no("There is no such record, or you may not open it.");
    if (ONLY_PEOPLE.has(r.kind)) no("Money, approvals and access are changed by people, in the portal.");
    if (a.version !== r.version) no("Somebody changed it since you read it, or “version” is missing. Read the record again first.");
    if (!isRecord(a.changes) || !Object.keys(a.changes).length) no("“changes” is missing.");
    const next = joined(r.record, a.changes) as Args;
    if (next.id !== (r.record as Args).id) no("The id stays.");
    if (isStep(r.record, next)) no("This is a decision or a next step, such as an approval, a signature or a new state. A person does that in the portal.");
    const entry = { kind: r.kind, version: r.version, record: next }, why = isBusinessInput(entry) ? whyNotSaved(r.kind, r.record, next, me.id) : "This is not complete, or a field has a value that is not allowed.";
    if (why) no(why);
    return { title: `Change “${nameOf(r.record) || plainId(r)}”`, href: recordLink(r.kind, plainId(r)), version: r.version, lines: async () => differences(r.record, a.changes as Args),
      async save() { await answer(putRecords(send("PUT", [entry]))); return { saved: true, id: r.id, version: r.version + 1 }; } };
  },
};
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
  async find_pages(a) {
    const all = (await pagesNow()).filter(isPage).filter((e) => (!text(a, "event") || e.record.scope === a.event) && has([e.record.title, e.record.blocks.map((b) => b.text)], text(a, "text")));
    return some(all.map(pageLine), a);
  },
  async read_page(a) {
    const all = await pagesNow(), e = all.filter(isPage).find((x) => x.record.id === need(a, "id")) ?? no("There is no such page, or you may not open it.");
    return { ...pageLine(e), blocks: e.record.blocks, comments: all.flatMap((c) => (c.kind === "comment" && c.record.pageId === e.record.id ? [c.record] : [])) };
  },
  async find_dates(a) {
    return some((await pagesNow()).flatMap((e) => (e.kind === "date" ? [{ id: e.record.id, kind: e.record.kind, title: e.record.title, event: e.record.scope, date: e.record.date }] : []))
      .filter((d) => (!text(a, "event") || d.event === a.event) && d.date >= text(a, "from") && d.date <= (text(a, "until") || "9999")).toSorted((x, y) => x.date.localeCompare(y.date)), a);
  },
  async find_records(a) {
    const all = await answer<SavedBusiness[]>(allRecords());
    if (!text(a, "kind") && !text(a, "text")) return { kinds: Object.entries(Object.groupBy(all, (r) => r.kind)).map(([kind, x]) => ({ kind, count: x!.length })) };
    return some(all.filter((r) => (!text(a, "kind") || r.kind === a.kind) && (!text(a, "event") || (r.record as Args).scope === a.event) && has(r.record, text(a, "text"))).map((r) => ({ id: r.id, kind: r.kind, name: nameOf(r.record), event: (r.record as Args).scope ?? null, version: r.version, ...linked(r) })), a);
  },
  async read_record(a) {
    const r = (await answer<SavedBusiness[]>(allRecords())).find((x) => x.id === need(a, "id")) ?? no("There is no such record, or you may not open it.");
    return { ...r, agentsMayChange: !ONLY_PEOPLE.has(r.kind), ...linked(r) };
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

/** How Janus differs: it never saves, and the portal notes what it read. */
export type Janus = { propose: (p: { tool: string; args: Args; preview: { title: string; lines: ChangeLine[]; href: string } }) => Promise<unknown>; saw: (s: JanusSource) => void };
const sourceOf = (x: unknown): JanusSource | null => { const r = x as Args & { record?: Args }, title = text(r, "title") || (isRecord(r.record) ? String(nameOf(r.record)) : ""); return title ? { title: clip(title, 200), href: text(r, "link") } : null; };
const LOOKED: Record<string, (a: Args) => JanusSource> = { find_tasks: () => ({ title: "Tasks", href: "/projects-tasks" }), find_pages: () => ({ title: "Pages", href: "/pages" }), find_dates: () => ({ title: "Calendar", href: "/calendar" }), find_records: (a) => ({ title: text(a, "kind") ? `Records: ${text(a, "kind").slice(0, 60)}` : "Records", href: "" }) };
async function work(name: string, a: Args, agent: Agent, janus?: Janus): Promise<unknown> {
  if (!Object.hasOwn(PLAN, name)) {
    const found = await RUN[name](a, agent), source = janus ? LOOKED[name]?.(a) ?? (name.startsWith("read_") ? sourceOf(found) : null) : null;
    if (source) janus!.saw(source);
    return found;
  }
  const newId = crypto.randomUUID(), plan = await PLAN[name](a, agent, newId);
  if (!janus) return plan.save();
  const lines = await plan.lines();
  if (!lines.length) no("This would change nothing.");
  await janus.propose({ tool: name, args: { ...a, new_id: newId, ...(plan.version === undefined ? {} : { version: plan.version }) }, preview: { title: clip(plan.title, 300), lines, href: plan.href } });
  return { prepared: true, saved: false, next: "The person sees this change under your answer and decides. Do not say that it is done." };
}
/** Saves what Janus prepared, after the person let it in. Everything is checked again. Empty when it is saved, or a sentence that says why not. */
export async function letIn(tool: string, args: Args, agent: Agent): Promise<string> {
  try {
    if (!Object.hasOwn(PLAN, tool) || !isUuid(args.new_id)) no("This change cannot be saved.");
    await (await PLAN[tool](args, agent, args.new_id as string)).save();
    return "";
  } catch (e) {
    if (!(e instanceof Refused)) console.error(`Saving ${tool} for Janus failed`, e instanceof Error ? e.name : "");
    return e instanceof Refused ? e.message : "The portal could not save this right now.";
  }
}

export async function runTool(name: string, args: unknown, agent: Agent, janus?: Janus): Promise<{ content: { type: "text"; text: string }[]; isError?: true }> {
  const tool = AGENT_TOOLS.find((t) => t.name === name);
  const say = (x: unknown) => [{ type: "text" as const, text: typeof x === "string" ? x : JSON.stringify(x) }];
  try {
    if (tool!.changes && !agent.mayChange && !janus) no("This key may only read.");
    return { content: say(await work(name, isRecord(args) ? args : {}, agent, janus)) };
  } catch (e) {
    if (e instanceof ImportProblem) return { content: say(e.message), isError: true };
    if (!(e instanceof Refused)) console.error(`Agent tool ${name} failed`, e instanceof Error ? e.name : "");
    return { content: say(e instanceof Refused ? e.message : "The portal could not do this right now."), isError: true };
  }
}
