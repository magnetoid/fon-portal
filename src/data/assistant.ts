/**
 * Workspace assistant. No AI model is connected: it answers from the records and rules the portal already has, and says so.
 * A reply never changes anything. It may hold a proposal, which a person reads, corrects and confirms, and which is checked again at that moment.
 */
import { CASE_TYPES } from "./cases";
import type { StepId } from "./creative";
import { mayChange, NOT_YOURS } from "./me";
import type { Ref } from "./media";
import { conflictOf, lookUp, mayRead, wordsOf, type Audience, type Knowledge } from "./settings";
import { newBlock, type Block } from "./shared";
import { addDays, formatDate, PEOPLE, personName, scopeLabel, STATUSES, statusLabel, type Scope, type ScopeOption, type Status, type WorkItem } from "./work";

export const TOOLS = [{ id: "work", label: "Help with work" }, { id: "write", label: "Write" }, { id: "research", label: "Research plan" }, { id: "image", label: "Image concepts" }] as const;
export type Tool = (typeof TOOLS)[number]["id"];
/** How much one answer shows. Real models replace these names later, and the conversation stays. */
export const MODELS = [{ id: "normal", label: "FoN assistant", size: 4 }, { id: "detailed", label: "Detailed", size: 20 }, { id: "concise", label: "Concise", size: 1 }];

/** Where a question was asked. `scope` is "all" when no episode is chosen. */
export type Place = { scope: Scope | "all"; path: string; page: string; record: string; name: string; stepId?: StepId };
export type Point = { text: string; note: string; href: string };
export type Source = { id: string; title: string; version: number; draft: boolean; from: string };
type Base = { id: string; scope: Scope; title: string; state: "waiting" | "applied" | "failed" | "dropped"; result: string; href: string };
export type Proposal = Base & (
  | { kind: "task"; ownerId: string; due: string | null }
  | { kind: "change"; itemId: string; field: "status" | "due" | "ownerId"; from: string; to: string }
  | { kind: "page"; blocks: Block[] }
  | { kind: "idea"; stepId: StepId; text: string });
export type Reply = { state: "answer" | "draft" | "waiting" | "failed"; text: string; points: Point[]; more: number; sources: Source[]; proposal: Proposal | null; /** The event this answer opened, in words. Work mode can start from it. */ edition?: { id: Scope; name: string } };
export type Turn = { id: string; at: string; text: string; tool: Tool; model: string; place: Place; files: (Ref & { name: string })[]; reply: Reply };
export type Assistant = { threads: Record<string, Turn[]>; drafts: Record<string, string> };

/** One thing that waits, whatever module it comes from. `who` is filled when somebody outside FoN has to act. */
export type Waiting = { id: string; text: string; title: string; name: string; area: string; scope: Scope; ownerId: string | null; who: string; due: string | null; href: string; records: string[] };
/** Everything a question may be answered from. The screen fills it with what the role may open, and nothing else. */
export type World = {
  today: string; scopes: ScopeOption[]; waiting: Waiting[]; work: WorkItem[]; knowledge: Knowledge[]; audience: Audience;
  screens: { title: string; note: string; href: string }[]; choices: { scope: Scope; stepId: StepId; step: string; title: string; text: string }[]; ideas: boolean;
  /** Events with a profile to open. */ editions?: Edition[];
  /** The report figures of the chosen episode. Missing where no episode is chosen. */ figures?: Figure[];
};
export type Edition = { id: Scope; name: string; code: string; city: string; date: string | null; href: string; where: string };
export type Figure = { name: string; report: string; value: string; known: boolean; note: string; href: string };

/* ---------- Reading a request ---------- */

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const real = (date: string) => !Number.isNaN(Date.parse(date)) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);
/** Finds a day in the text and gives back the text without it. A day without a year is the next one. */
export function dayIn(text: string, today: string): { date: string | null; rest: string } {
  const cut = (m: RegExpMatchArray, date: string) => (real(date) ? { date, rest: `${text.slice(0, m.index)} ${text.slice(m.index! + m[0].length)}`.replace(/\s+/g, " ").trim() } : { date: null, rest: text });
  const lead = "\\b(?:(?:by|on|until|before|due|to|for)\\s+)?";
  let m = text.match(new RegExp(`${lead}(\\d{4}-\\d{2}-\\d{2})\\b`, "i"));
  if (m) return cut(m, m[1]);
  m = text.match(new RegExp(`${lead}(today|tomorrow)\\b`, "i"));
  if (m) return cut(m, addDays(today, m[1].toLowerCase() === "today" ? 0 : 1));
  m = text.match(/\bin (\d{1,3}) days?\b/i);
  if (m) return cut(m, addDays(today, Number(m[1])));
  const month = `(${MONTHS.map((x) => `${x}|${x.slice(0, 3)}`).join("|")})`;
  m = text.match(new RegExp(`${lead}(\\d{1,2})(?:st|nd|rd|th)? ${month}\\b(?:,? (\\d{4}))?`, "i"));
  const swapped = m ? null : text.match(new RegExp(`${lead}${month} (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (\\d{4}))?`, "i"));
  const found = m ?? swapped;
  if (found) {
    const [day, word] = m ? [found[1], found[2]] : [found[2], found[1]];
    const rest = `-${String(MONTHS.findIndex((x) => x.startsWith(word.toLowerCase())) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
    const year = Number(found[3] ?? today.slice(0, 4));
    return cut(found, `${!found[3] && `${year}${rest}` < today ? year + 1 : year}${rest}`);
  }
  m = text.match(new RegExp(`${lead}(?:next )?(${DAYS.join("|")})\\b`, "i"));
  if (m) return cut(m, addDays(today, (DAYS.indexOf(m[1].toLowerCase()) - new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7 + 1));
  return { date: null, rest: text };
}
function personIn(text: string, me: string): { id: string; rest: string } {
  for (const p of PEOPLE) {
    const m = text.match(new RegExp(`\\b(?:(?:for|to|by|with)\\s+)?(?:the\\s+)?${p.name}\\b`, "i"));
    if (m) return { id: p.id, rest: `${text.slice(0, m.index)} ${text.slice(m.index! + m[0].length)}`.replace(/\s+/g, " ").trim() };
  }
  const own = text.match(/\b(?:for|to) me\b/i);
  return own ? { id: me, rest: text.replace(own[0], " ").replace(/\s+/g, " ").trim() } : { id: "", rest: text };
}
const POLITE = /^(?:(?:please|can you|could you|would you|i want to|i need to|let's)\s+)+/i;
const NEW_TASK = /^(?:create|add|make|open|write)?\s*(?:an?\s+)?(?:new\s+)?(?:task|to-?do|reminder)\b\s*(?:to|for|:|called|named)?\s*/i;
const REMIND = /^remind me\s*(?:to|about)?\s*/i;
/** Done only by a person, on the page where the record is. */
const OUTSIDE = /^(send|e-?mail|publish|post|pay|refund|sign|invite|delete|remove|approve|release|order|book|cancel)\b/i;
const CHANGE = /^(mark|set|move|assign|give|finish|complete|reschedule|change)\b/i;
const WAITS = /block|stuck|missing|wait|next|overdue|\blate\b|to do\b|todo|urgent|deadline|\bdue\b|should i|open point|stops?\b|holding/i;
const FIND = /^(?:open|where|go to|show|find|take me)\b/i;
const HOW = /^(?:how|explain|what happens|what is the (?:process|workflow))\b/i;
/** Words that say what kind of question it is, not what it is about. */
const PLAIN = ["block", "blocking", "blocked", "stuck", "missing", "waiting", "waits", "next", "overdue", "late", "urgent", "deadline", "due", "should", "open", "show", "find", "page", "work", "now", "today", "still", "things", "everything", "episode", "event", "stops", "stop", "holding", "point", "points", "which", "why", "take", "todo", "week", "responsible", "send", "email", "publish", "pay", "delete", "cancel", "approve", "release"];
/** "offers" finds "offer". */
const stem = (w: string) => (w.length > 4 ? w.replace(/(ies|es|s)$/, "") : w);
const topic = (text: string) => wordsOf(text).filter((w) => !PLAIN.includes(w) && !PLAIN.includes(w.replace(/s$/, "")));
const score = (words: string[], text: string) => { const low = text.toLowerCase(); return words.filter((w) => low.includes(stem(w))).length; };

/* ---------- Answers ---------- */

const say = (state: Reply["state"], text: string, more: Partial<Reply> = {}): Reply => ({ state, text, points: [], more: 0, sources: [], proposal: null, ...more });
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const where = (w: World, scope: string) => (scope === "all" ? "all episodes" : scopeLabel(w.scopes, scope));
const short = (points: Point[], size: number) => ({ points: points.slice(0, size), more: Math.max(0, points.length - size) });
const here = (scope: Scope, place: Place) => place.scope === "all" || scope === place.scope;

/** Words of the record count twice, the name of its module once. */
const fits = (words: string[], x: Waiting) => score(words, `${x.text} ${x.title}`) * 2 + score(words, x.area);
/** A named record comes first, then the open one if the question is about it, then the subject. Nothing from another episode is ever a candidate. */
export function waitingFor(w: World, text: string, place: Place): { list: Waiting[]; about: string } {
  const late = /overdue|\blate\b/i.test(text);
  const all = w.waiting.filter((x) => here(x.scope, place) && (!late || (!!x.due && x.due < w.today))).toSorted((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const low = text.toLowerCase();
  const named = all.filter((x) => x.name.length > 2 && low.includes(x.name.toLowerCase()));
  if (named.length) return { list: named, about: named[0].name };
  const words = topic(text);
  const open = place.record ? all.filter((x) => x.records.includes(place.record)) : [];
  if (open.length && (!words.length || open.some((x) => fits(words, x)))) return { list: open, about: place.name };
  if (!words.length) return { list: all, about: "" };
  const best = Math.max(0, ...all.map((x) => fits(words, x)));
  return { list: best ? all.filter((x) => fits(words, x) === best) : [], about: "" };
}
function waitingReply(w: World, text: string, place: Place, size: number, intro = ""): Reply {
  const { list, about } = waitingFor(w, text, place);
  const at = about || where(w, place.scope);
  if (!list.length) return say("answer", `Nothing I can see is waiting for that in ${where(w, place.scope)}. I only see what your role may open.`);
  const points = list.map((x) => ({ text: x.text, href: x.href, note: [x.title, x.who ? `waits for ${x.who}` : personName(x.ownerId), x.due && `${x.due < w.today ? "was due" : "due"} ${formatDate(x.due, w.today)}`, place.scope === "all" && where(w, x.scope)].filter(Boolean).join(" · ") }));
  return say("answer", `${intro}${count(list.length, "thing is", "things are")} waiting for ${at}.${points.length > size ? " The most urgent first." : ""}`, short(points, size));
}
/** Staff text, with drafts and doubts named. */
function facts(w: World, text: string, place: Place) {
  const words = wordsOf(text);
  const found = words.length ? lookUp(w.knowledge, text, place.scope === "all" ? "company" : place.scope, w.audience, w.today) : [];
  return found.filter((a) => score(words, `${a.title} ${a.text}`) * 2 >= words.length);
}
function factReply(w: World, found: ReturnType<typeof facts>, size: number): Reply {
  const list = found.slice(0, Math.max(1, size - 1));
  const points = list.map((a) => {
    const k = w.knowledge.find((x) => x.id === a.id)!;
    const other = conflictOf(w.knowledge, k, w.today);
    return { text: a.text, href: "", note: [a.title, a.draft && "a draft, not confirmed", other && `another record says something else, ask ${a.owner || "its owner"}`, k.reviewBy && k.reviewBy < w.today && `should have been checked by ${formatDate(k.reviewBy, w.today)}, ask ${a.owner || "its owner"}`].filter(Boolean).join(" · ") };
  });
  return say("answer", list.every((a) => a.draft) ? "Only a draft says something about that." : "This is in company knowledge.", { points, more: found.length - list.length, sources: list.map((a) => ({ id: a.id, title: a.title, version: a.version, draft: a.draft, from: a.source })) });
}
function screensFor(w: World, text: string) {
  const words = topic(text);
  const rated = w.screens.map((x) => ({ x, n: score(words, x.title) * 2 + score(words, x.note) }));
  const best = Math.max(1, ...rated.map((r) => r.n));
  return rated.filter((r, i) => r.n === best && rated.findIndex((o) => o.x.href === r.x.href) === i).map(({ x }): Point => ({ text: x.title, note: x.note, href: x.href }));
}
function workflow(text: string, size: number): Reply | null {
  const type = CASE_TYPES.find((t) => t.label.toLowerCase().split(" or ").some((l) => text.toLowerCase().includes(l)));
  if (!type) return null;
  const points = type.stages.map(([title, ownerId], i) => ({ text: `${i + 1}. ${title}`, note: [personName(ownerId), type.items.filter((x) => x[1] === i).map((x) => x[0]).join(", ")].filter(Boolean).join(" · "), href: "" }));
  return say("answer", `${type.label}: ${count(points.length, "stage", "stages")}. A stage ends when its items are accepted.`, size === 1 ? { points: [{ text: type.stages.map((x) => x[0]).join(", then "), note: "", href: "/cases" }] } : { points });
}
const base = (id: string, scope: Scope, title: string): Base => ({ id, scope, title, state: "waiting", result: "", href: "" });
/** Nothing is guessed: without one clear task there is no proposal. */
function changeReply(w: World, id: string, text: string, place: Place, me: string): Reply | null {
  const verb = text.match(CHANGE)![1].toLowerCase();
  const day = dayIn(text, w.today);
  const who = personIn(text, me);
  const status = verb === "finish" || verb === "complete" ? "done" : STATUSES.find((s) => new RegExp(`\\b(?:as|to|is)?\\s*(?:${s.label}|${s.id.replace("-", " ")})\\b`, "i").test(text))?.id;
  const [field, to]: [Extract<Proposal, { kind: "change" }>["field"], string] | [null, ""] = (verb === "assign" || verb === "give") && who.id ? ["ownerId", who.id] : status ? ["status", status] : day.date ? ["due", day.date] : who.id ? ["ownerId", who.id] : [null, ""];
  if (!field) return null;
  const left = wordsOf((field === "due" ? day.rest : field === "ownerId" ? who.rest : text).replace(CHANGE, "").replace(/"|“|”/g, " ")).filter((x) => !(field === "status" && wordsOf(statusLabel(to as Status)).includes(x)) && !["task", "project", "due", "date", "owner", "status"].includes(x));
  const open = w.work.filter((x) => here(x.scope, place));
  const current = open.find((x) => x.id === place.record);
  const hits = left.length ? open.filter((x) => score(left, x.title) === left.length) : current ? [current] : [];
  if (!hits.length) return say("answer", `I did not find that task in ${where(w, place.scope)}. Nothing changed.`, { points: [{ text: "Projects & Tasks", note: "Find it there", href: "/projects-tasks" }] });
  if (hits.length > 1) return say("answer", "More than one task fits. Write the whole title. Nothing changed.", short(hits.map((x) => ({ text: x.title, note: where(w, x.scope), href: `/projects-tasks?record=${x.id}` })), 6));
  const from = String(hits[0][field] ?? "");
  if (from === to) return say("answer", `${hits[0].title} already has that. Nothing changed.`);
  return say("waiting", "I can make this change. Read it and confirm.", { proposal: { ...base(id, hits[0].scope, hits[0].title), kind: "change", itemId: hits[0].id, field, from, to } });
}
export const valueText = (field: string, value: string, today: string) => (field === "status" ? statusLabel(value as Status) : field === "due" ? (value ? formatDate(value, today) : "No date") : personName(value || null));
export const FIELD_LABEL = { status: "Status", due: "Due date", ownerId: "Owner" };

function drafting(w: World, id: string, tool: Tool, text: string, place: Place): Reply {
  const scope = place.scope === "all" ? "company" : place.scope;
  const found = facts(w, text, place);
  const sure = found.filter((a) => !a.draft && !conflictOf(w.knowledge, w.knowledge.find((k) => k.id === a.id)!, w.today));
  const open = found.filter((a) => !sure.includes(a));
  const chosen = w.choices.filter((c) => c.scope === scope);
  const tone = w.knowledge.filter((k) => k.released && mayRead(k, w.audience) && (k.kind === "Tone example" || /tone of voice/i.test(k.title)) && ["company", scope].includes(k.scope))[0];
  const sources = [...found.map((a) => ({ id: a.id, title: a.title, version: a.version, draft: a.draft, from: a.source })), ...(tone && !found.some((a) => a.id === tone.id) && tool === "write" ? [{ id: tone.id, title: tone.released!.title, version: tone.released!.version, draft: false, from: tone.source }] : [])];
  const h = (t: string) => newBlock("heading", t);
  const b = (t: string) => newBlock("bullet", t);
  const known = [...chosen.map((c) => b(`${c.step}: ${c.title}. ${c.text}`.trim())), ...sure.map((a) => b(`${a.title}: ${a.text}`))];
  const unsure = open.map((a) => newBlock("todo", `Ask ${a.owner || "the owner"} about “${a.title}”. It is not confirmed.`));
  const blocks = tool === "research"
    ? [h("What we want to know"), newBlock("text", text), h("What we know already"), ...(known.length ? known : [b("Nothing in the portal yet.")]), h("Find out"), newBlock("todo", "Two independent sources for every important claim"), newBlock("todo", "What is different in this city and this year"), ...unsure, h("Sources"), { ...newBlock("table"), rows: [["Address", "Who published it", "Date", "What it says"], ["", "", "", ""]] }]
    : tool === "write"
      ? [h("What to write"), newBlock("text", text), h("Confirmed, can be used"), ...(known.length ? known : [b("Nothing confirmed about this yet.")]), ...(unsure.length ? [h("Not confirmed, leave it out"), ...unsure] : []), ...(tone ? [h("How we write"), newBlock("text", tone.released!.text)] : []), h("Text"), newBlock("text", "")]
      : [h("Picture"), newBlock("text", text), h("What it has to follow"), ...(known.length ? known : [b("No creative choices yet.")]), ...unsure];
  const title = `${tool === "research" ? "Research" : tool === "write" ? "Writing notes" : "Picture brief"}: ${text.split(/\s+/).slice(0, 8).join(" ")}`;
  const proposal: Proposal = place.stepId && w.ideas
    ? { ...base(id, scope, text.split(/\s+/).slice(0, 8).join(" ")), kind: "idea", stepId: place.stepId, text: tool === "image" || tool === "write" ? text : blocks.filter((x) => x.text).map((x) => x.text).join("\n") }
    : { ...base(id, scope, title), kind: "page", blocks };
  const points = blocks.filter((x) => x.type === "bullet" || x.type === "todo").map((x) => ({ text: x.text, note: "", href: "" }));
  const words = { write: "These are notes to write from, not a finished text. No AI model is connected.", research: "This is a plan, not a result. Nothing was searched on the internet.", image: "No picture was made, because no image tool is connected. Here is the brief for it, from your words and the choices so far.", work: "" }[tool];
  return say(tool === "image" ? "failed" : "draft", words, { points, sources, proposal });
}

/** Figures as the reports show them, with what is missing. It does not explain why a figure moved. */
function figureReply(w: World, text: string, place: Place, size: number): Reply {
  const all = w.figures ?? [];
  if (!all.length) return say("answer", "Choose an episode at the top. Then I can read its figures.", { points: [{ text: "Dashboards & reporting", note: "Every figure, with its records", href: "/reports" }] });
  const low = text.toLowerCase();
  const words = topic(text).filter((x) => !/^figures?$/.test(x));
  const best = Math.max(0, ...all.map((f) => score(words, f.name)));
  const byReport = all.filter((f) => low.includes(f.report.toLowerCase()));
  const list = byReport.length ? byReport : best ? all.filter((f) => score(words, f.name) === best) : all;
  const gaps = list.filter((f) => !f.known).length;
  const points = list.toSorted((a, b) => Number(b.known) - Number(a.known)).map((f) => ({ text: `${f.name}: ${f.value}`, note: f.note, href: f.href }));
  return say("answer", `${count(list.length, "figure", "figures")}${byReport.length ? ` of ${byReport[0].report}` : ""} for ${where(w, place.scope)}.${gaps ? ` ${gaps} of them ${gaps === 1 ? "has" : "have"} no value yet.` : ""} Open one to see its records.`, short(points, size));
}

const EDITION = /\b(?:last|previous|latest)\s+(?:edition|episode|event)\b/i;
/** The profile of one event and where it is kept. When more than one fits, it asks. */
function editionReply(w: World, text: string, place: Place): Reply | null {
  const all = w.editions ?? [], low = text.toLowerCase();
  const named = all.filter((e) => low.includes(e.name.toLowerCase()) || low.includes(e.code.toLowerCase()));
  const last = EDITION.test(text);
  if (!(last && (FIND.test(text) || /\bprofile\b/i.test(text))) && !(/\bprofile\b/i.test(text) && (named.length || /\b(?:edition|episode|event)\b/i.test(text)))) return null;
  const chosen = all.find((e) => e.id === place.scope);
  const before = last ? all.filter((e) => e.date && e.date < (chosen?.date ?? w.today) && e.id !== chosen?.id).toSorted((a, b) => b.date!.localeCompare(a.date!)) : [];
  const fit = named.length ? named : last ? before.filter((e) => e.date === before[0].date) : chosen ? [chosen] : [];
  const point = (e: Edition): Point => ({ text: e.name, href: e.href, note: [e.code, e.date ? formatDate(e.date, w.today) : "Date to confirm", e.city || "City to confirm", e.where].join(" · ") });
  if (fit.length === 1) return say("answer", `This is the profile of ${fit[0].name}. It is in ${fit[0].where}.`, { points: [point(fit[0])], edition: { id: fit[0].id, name: `${fit[0].name}, ${fit[0].code}` } });
  if (!all.length) return say("answer", "I see no events that your role may open.");
  return say("answer", last && !named.length && !fit.length ? "No earlier event has a date, so I cannot tell which was last. Which one do you mean?" : "Which event do you mean?", { points: (fit.length ? fit : all).map(point) });
}
function todayReply(w: World, place: Place, size: number): Reply {
  const list = [...w.waiting.filter((x) => here(x.scope, place) && x.due === w.today).map((x) => ({ text: x.text, note: `${x.title} · ${x.who ? `waits for ${x.who}` : personName(x.ownerId)}`, href: x.href, id: x.id })), ...w.work.filter((x) => here(x.scope, place) && x.status !== "done" && x.due === w.today).map((x) => ({ text: x.title, note: `${statusLabel(x.status)} · ${personName(x.ownerId)}`, href: `/projects-tasks?record=${x.id}`, id: `work ${x.id}` }))].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
  const late = w.waiting.filter((x) => here(x.scope, place) && !!x.due && x.due < w.today).length;
  return say("answer", `${list.length ? `${count(list.length, "thing is", "things are")} due today` : "Nothing is due today"} in ${where(w, place.scope)}.${late ? ` ${count(late, "thing is", "things are")} overdue. Ask “What is overdue?” to see ${late === 1 ? "it" : "them"}.` : ""}`, short(list.map(({ id: _id, ...p }) => p), size));
}

/** `me` is the person who asks. The same question in the same world always gets the same answer. */
export function replyTo(w: World, input: { id: string; text: string; tool: Tool; model: string; place: Place; me: string }): Reply {
  const { place, tool, id, me } = input;
  const size = (MODELS.find((m) => m.id === input.model) ?? MODELS[0]).size;
  const text = input.text.trim().replace(POLITE, "");
  if (tool !== "work") return drafting(w, id, tool, text, place);
  const scope = place.scope === "all" ? "company" : place.scope;
  if (REMIND.test(text) || (NEW_TASK.test(text) && /^(create|add|make|open|write|an?|new|task|to-?do)\b/i.test(text))) {
    const day = dayIn(text.replace(REMIND.test(text) ? REMIND : NEW_TASK, ""), w.today);
    const who = personIn(day.rest, me);
    const title = who.rest.replace(/^(to|that)\s+/i, "").replace(/[\s.,?!]+$/, "");
    return say("waiting", title ? "I can add this task. Correct it if needed, and confirm." : "What should the task say? Write it here, and confirm.", { proposal: { ...base(id, scope, title.charAt(0).toUpperCase() + title.slice(1)), kind: "task", ownerId: who.id || (REMIND.test(text) ? me : ""), due: day.date } });
  }
  if (CHANGE.test(text)) { const r = changeReply(w, id, text, place, me); if (r) return r; }
  if (OUTSIDE.test(text)) {
    const { list } = waitingFor(w, text, place);
    const words = topic(text);
    const points = [...list.filter((x) => (place.record && x.records.includes(place.record)) || fits(words, x)).map((x) => ({ text: x.text, note: x.title, href: x.href })), ...screensFor(w, text)];
    return say("answer", "I cannot do that. A person does it on the page of the record, where the checks are. Nothing was sent or changed.", short(points, Math.min(size, 4)));
  }
  const edition = editionReply(w, text, place);
  if (edition) return edition;
  if (/\bdue today\b/i.test(text)) return todayReply(w, place, size);
  if (/\bfigures?\b/i.test(text)) return figureReply(w, text, place, size);
  if (HOW.test(text)) { const r = workflow(text, size); if (r) return r; }
  if (FIND.test(text)) { const points = screensFor(w, text); if (points.length) return say("answer", "You find it here.", short(points, Math.min(size, 4))); }
  if (WAITS.test(text)) return waitingReply(w, text, place, size);
  const found = facts(w, text, place);
  if (found.length) return factReply(w, found, size);
  const near = topic(text).length ? waitingFor(w, text, { ...place, record: "" }).list : [];
  if (near.length) return waitingReply(w, text, { ...place, record: "" }, size, "I have no confirmed fact about that. ");
  const points = screensFor(w, text);
  if (points.length) return say("answer", "I have no fact about that, but these pages may help.", short(points, Math.min(size, 4)));
  return say("answer", `Nothing in the portal answers that${place.scope === "all" ? ". Choose an episode at the top for facts about one event" : ""}. I do not guess. You can ask a person in Chat, or write “Create a task to …”.`, { points: [{ text: "Chat", note: "Ask a colleague", href: "/chat" }] });
}

/* ---------- Confirming ---------- */

export const taskId = (p: Pick<Proposal, "id">) => `as-${p.id}`;
/** Asked again at the moment of confirming, because the records may have moved since. Empty when it can go ahead. */
export function problemOf(p: Proposal, w: Pick<World, "work" | "scopes" | "ideas" | "today">): string {
  if (p.state === "applied") return "This is already done.";
  if (!p.title.trim()) return "Enter a title.";
  if (!w.scopes.some((s) => s.id === p.scope)) return "This episode is no longer open.";
  if (p.kind === "task") {
    const same = w.work.find((x) => x.status !== "done" && x.scope === p.scope && x.title.trim().toLowerCase() === p.title.trim().toLowerCase());
    return same ? "There is already an open task with this title." : "";
  }
  if (p.kind === "change") {
    const item = w.work.find((x) => x.id === p.itemId);
    if (!item) return "The task no longer exists.";
    if (!mayChange(item)) return NOT_YOURS;
    return String(item[p.field] ?? "") === p.from ? "" : `Somebody changed it in the meantime. ${FIELD_LABEL[p.field]} is now ${valueText(p.field, String(item[p.field] ?? ""), w.today)}.`;
  }
  return p.kind === "idea" && !w.ideas ? "Your role may not add ideas here." : "";
}
/** An answer disappears with its source: when a record is withdrawn, old conversations stop quoting it too. */
export const sourceGone = (r: Reply, knowledge: Knowledge[], audience: Audience) => r.sources.some((s) => { const k = knowledge.find((x) => x.id === s.id); return !k || !mayRead(k, audience); });

export const EMPTY_ASSISTANT: Assistant = { threads: {}, drafts: {} };
export const threadKey = (roleId: string, episodeId: string, step = false) => `${roleId}|${step ? "dna:" : ""}${episodeId}`;
export const withTurn = (s: Assistant, key: string, turn: Turn): Assistant => ({ threads: { ...s.threads, [key]: [...(s.threads[key] ?? []), turn] }, drafts: { ...s.drafts, [key]: "" } });
export const withProposal = (s: Assistant, key: string, p: Proposal): Assistant => ({ ...s, threads: { ...s.threads, [key]: (s.threads[key] ?? []).map((t) => (t.reply.proposal?.id === p.id ? { ...t, reply: { ...t.reply, proposal: p } } : t)) } });
