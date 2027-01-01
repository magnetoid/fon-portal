/**
 * Creative & Content: what an episode needs, which ideas were chosen, the work that follows, guides and lessons.
 * Titles, owners and dates of the work live in Projects & Tasks. Files live in the Media Library.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import type { Act } from "./cases";
import { ADDRESS } from "./files";
import { isSignedIn } from "./me";
import { assetById, latest, previewOf, problemWith, versionOf, type Media, type Ref } from "./media";
import { codeOf, isSharedId, nextId } from "./numbering";
import { safe } from "./production";
import { kindLabel, STATE, type Placement } from "./marketing";
import type { Block, Page } from "./shared";
import { isSamplePage } from "./shared-pages";
import { FIGMA_TEMPLATES } from "./setup";
import { createItem, formatDate, safeLink, type Scope, type WorkItem } from "./work";

/** What gets chosen for an episode. Saved ideas and decisions use these ids. */
export const CHOICES = [
  { id: "name", title: "Name", hint: "What the episode is called while we work on it" }, { id: "story", title: "Story", hint: "What happens and why people come" },
  { id: "place", title: "Physical setting", hint: "How the place looks and feels" }, { id: "look", title: "Illustrated look", hint: "The visual direction everything follows" },
  { id: "mix", title: "Kept pieces", hint: "What we keep from the options and put together" },
  { id: "world", title: "World and cast", hint: "Characters, objects and their roles" }, { id: "guide", title: "Opening guide pages", hint: "The first words and pictures of the guide" },
  { id: "layout", title: "Master layout", hint: "The poster that proves the look works" }, { id: "stories", title: "Stories", hint: "How the campaign works in vertical frames" },
  { id: "hero", title: "Hero announcement", hint: "The first post" }, { id: "artist", title: "Artist reveal", hint: "One card for each artist" },
  { id: "motion", title: "Motion", hint: "How things move" }, { id: "kit", title: "Component kit", hint: "Signs, labels, borders and other parts" },
] as const;
export type StepId = (typeof CHOICES)[number]["id"];
/** A part of a step: something to choose, or something the records of the portal already show. */
export type PartId = StepId | "outputs" | "brief" | "return" | "release";
/** The order of the creative work, the same as in the prototype. */
export const STEPS: { title: string; parts: PartId[] }[] = [
  { title: "Choose what to make", parts: ["outputs"] }, { title: "Find the episode name", parts: ["name"] },
  { title: "Build the written formula", parts: ["story", "place"] }, { title: "Compare illustrated options", parts: ["look"] },
  { title: "Combine the kept pieces", parts: ["mix"] }, { title: "Write the opening guide pages", parts: ["guide"] },
  { title: "Develop the world and cast", parts: ["world"] }, { title: "Prove the master layout", parts: ["layout"] },
  { title: "Adapt the campaign for stories", parts: ["stories"] }, { title: "Develop the hero announcement", parts: ["hero"] },
  { title: "Design the artist reveal", parts: ["artist"] }, { title: "Choose motion behaviours", parts: ["motion"] },
  { title: "Prepare the component kit", parts: ["kit"] }, { title: "Prepare an editable Figma brief", parts: ["brief"] },
  { title: "Review the illustrator’s return", parts: ["return"] }, { title: "Release the guide and assets", parts: ["release"] },
];
export const choiceOf = (id: string) => CHOICES.find((x) => x.id === id);
export const stepOf = (id: string) => STEPS.find((x) => x.parts.includes(id as PartId)) ?? STEPS[0];
export const stepTitle = (id: string) => choiceOf(id)?.title ?? stepOf(id).title;
export const LEVELS = [{ id: "brand", label: "Brand rule" }, { id: "season", label: "Season material" }, { id: "episode", label: "Choice for this episode" }, { id: "fact", label: "Confirmed fact of the event" }] as const;
export type Level = (typeof LEVELS)[number]["id"];
export type Idea = { id: string; scope: Scope; stepId: StepId; title: string; text: string; link: string; assetId: string } & Act;
/** The words are copied, so a later edit of the idea does not change what was accepted. */
export type Decision = { scope: Scope; stepId: StepId; n: number; ideaId: string; title: string; text: string; level: Level; reason: string } & Act;
export type Remark = { id: string; scope: Scope; stepId: PartId; text: string } & Act;
export type Question = { id: string; scope: Scope; text: string; ownerId: string; due: string | null; answer: null | ({ text: string } & Act) } & Act;
export type Output = { id: string; scope: Scope; title: string; templateId: string; quantity: number; channel: string; size: string; format: string; follows: StepId[] };
/** Shares its id with the task. `basis` says which decisions the work was made for. */
export type Piece = { id: string; scope: Scope; outputId: string; objective: string; audience: string; copy: string; design: string; basis: Partial<Record<StepId, number>>; result: Ref | null; /** What the brief builds on: exact files, and lessons that were confirmed. */ refs?: Ref[]; lessons?: string[] };
export type GuideFile = { assetId: string; name: string; n: number; filename: string; link: string; preview: string };
export type Guide = { id: string; pageId: string; scope: Scope; n: number; title: string; blocks: Block[]; files: GuideFile[]; print: string; note: string } & Act;
/** An address that opens one issued version for somebody without an account. */
export type GuideLink = { id: string; code: string; scope: Scope; guideId: string; audience: string; /** With the original files, or only to read. */ download: boolean; until: string | null; revoked: null | Act; log: ({ text: string } & Act)[] } & Act;
export type Lesson = { id: string; scope: Scope; title: string; assetId: string; pin: number; channel: string; market: string; audience: string; objective: string; from: string | null; to: string | null; seen: number | null; results: number | null; hypothesis: string; lesson: string; verified: null | ({ againstId: string } & Act) } & Act;
export type Creative = { ideas: Idea[]; decisions: Decision[]; remarks: Remark[]; questions: Question[]; outputs: Output[]; pieces: Piece[]; guides: Guide[]; lessons: Lesson[]; /** Missing in what a browser saved before there were links. */ links?: GuideLink[] };
export const EMPTY_CREATIVE: Creative = { ideas: [], decisions: [], remarks: [], questions: [], outputs: [], pieces: [], guides: [], lessons: [] };
export type R = Creative | string;
const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
/** What others see has to lead to files that others have. */
export const SAMPLE_FILE = "This file is only a sample in this browser. Add the real one to the Media Library first.";
const onlyHere = (recordId: string, assetId: string) => isSignedIn() && isSharedId(recordId) && !!assetId && !isSharedId(assetId);
const FULL_LINK = "Paste a full link that starts with https://";

/* ---------- Ideas and decisions ---------- */

export const ideasFor = (s: Creative, scope: Scope, stepId: string) => s.ideas.filter((x) => x.scope === scope && x.stepId === stepId);
export const decisionFor = (s: Creative, scope: Scope, stepId: string) => s.decisions.reduce<Decision | undefined>((last, x) => (x.scope === scope && x.stepId === stepId && x.n > (last?.n ?? 0) ? x : last), undefined);
export const workingName = (s: Creative, scope: Scope) => decisionFor(s, scope, "name")?.title ?? "";
/** How far the pieces and guides of an episode are. */
export function progressOf(s: Creative, scope: Scope) {
  const pieces = s.pieces.filter((p) => p.scope === scope);
  return {
    needed: s.outputs.filter((o) => o.scope === scope).reduce((n, o) => n + o.quantity, 0),
    designs: pieces.filter((p) => p.design).length, results: pieces.filter((p) => p.result).length, issued: s.guides.filter((g) => g.scope === scope).length,
  };
}
export function partDone(s: Creative, scope: Scope, id: PartId): boolean {
  const n = progressOf(s, scope);
  if (id === "outputs") return n.needed > 0;
  if (id === "brief") return n.needed > 0 && n.designs >= n.needed;
  if (id === "return") return n.needed > 0 && n.results >= n.needed;
  if (id === "release") return n.issued > 0;
  return !!decisionFor(s, scope, id);
}
/** The first part of a step that is still open, or its first part. */
export const openPart = (s: Creative, scope: Scope, parts: PartId[]) => parts.find((id) => !partDone(s, scope, id)) ?? parts[0];
export const nextStep = (s: Creative, scope: Scope): PartId => openPart(s, scope, STEPS.flatMap((x) => x.parts));
export function saveIdea(s: Creative, input: Omit<Idea, keyof Act>, act: Act): R {
  if (!input.title.trim()) return "Enter a title.";
  const link = input.link.trim() ? safeLink(input.link) : "";
  if (link === null) return FULL_LINK;
  const old = s.ideas.find((x) => x.id === input.id), id = input.id || nextId("i", s.ideas);
  if (onlyHere(id, input.assetId)) return SAMPLE_FILE;
  return { ...s, ideas: swap(s.ideas, { ...input, title: input.title.trim(), text: input.text.trim(), link, id, by: old?.by ?? act.by, at: old?.at ?? act.at }) };
}
/** The other ideas stay, so the team can come back to them. */
export function choose(s: Creative, ideaId: string, level: Level, reason: string, act: Act): R {
  const x = s.ideas.find((y) => y.id === ideaId)!;
  const last = decisionFor(s, x.scope, x.stepId);
  if (last && last.ideaId === x.id && last.title === x.title && last.text === x.text && last.level === level) return "This idea is already chosen.";
  if (last && !reason.trim()) return "Say why the choice changes. Finished work will be checked against it.";
  return { ...s, decisions: [...s.decisions, { scope: x.scope, stepId: x.stepId, n: (last?.n ?? 0) + 1, ideaId: x.id, title: x.title, text: x.text, level, reason: reason.trim(), ...act }] };
}
export function addRemark(s: Creative, scope: Scope, stepId: PartId, text: string, act: Act): R {
  return text.trim() ? { ...s, remarks: [...s.remarks, { id: nextId("r", s.remarks), scope, stepId, text: text.trim(), ...act }] } : "Write something first.";
}
export function ask(s: Creative, input: Pick<Question, "scope" | "text" | "ownerId" | "due">, act: Act): R {
  if (!input.text.trim()) return "Write the question.";
  if (!input.ownerId) return "Choose who finds the answer.";
  return { ...s, questions: [...s.questions, { ...input, text: input.text.trim(), id: nextId("q", s.questions), answer: null, ...act }] };
}
export function answer(s: Creative, id: string, text: string, act: Act): R {
  return text.trim() ? { ...s, questions: s.questions.map((x) => (x.id === id ? { ...x, answer: { text: text.trim(), ...act } } : x)) } : "Write the answer.";
}

/* ---------- What we make ---------- */

export const templateName = (id: string) => FIGMA_TEMPLATES.find((x) => x.id === id)?.name ?? "No template";
export const pieceId = (outputId: string, n: number) => `cr-${outputId}-${n}`;
export function saveOutput(s: Creative, input: Omit<Output, "quantity"> & { quantity: number | null }): R {
  if (!input.title.trim()) return "Enter what you need.";
  if (!Number.isInteger(input.quantity) || input.quantity! < 1 || input.quantity! > 50) return "Enter how many, from 1 to 50.";
  const made = s.pieces.filter((p) => p.outputId === input.id).length;
  if (input.quantity! < made) return `${made} are already in Projects & Tasks.`;
  return { ...s, outputs: swap(s.outputs, { ...input, quantity: input.quantity!, title: input.title.trim(), id: input.id || nextId("o", s.outputs) }) };
}
const basisNow = (s: Creative, scope: Scope, follows: StepId[]) => Object.fromEntries(follows.map((id) => [id, decisionFor(s, scope, id)?.n ?? 0]));
/** One task for each piece. Asking again finds the same tasks, because their ids come from the output. */
export function makePieces(s: Creative, work: WorkItem[], outputId: string): { state: Creative; items: WorkItem[] } {
  const o = s.outputs.find((x) => x.id === outputId)!;
  const ids = Array.from({ length: o.quantity }, (_, i) => pieceId(o.id, i + 1));
  const name = workingName(s, o.scope);
  return {
    state: { ...s, pieces: [...s.pieces, ...ids.filter((id) => !s.pieces.some((p) => p.id === id)).map((id): Piece => ({ id, scope: o.scope, outputId: o.id, objective: "", audience: "", copy: "", design: "", basis: basisNow(s, o.scope, o.follows), result: null }))] },
    items: ids.flatMap((id, i) => (work.some((w) => w.id === id) ? [] : [createItem(id, { type: "task", title: o.quantity > 1 ? `${o.title} ${i + 1}` : o.title, scope: o.scope, department: "Creative", brief: [name && `For ${name}.`, o.channel, o.size, o.format].filter(Boolean).join(" ") })])),
  };
}
export const outputOf = (s: Creative, p: Piece) => s.outputs.find((o) => o.id === p.outputId)!;
/** Choices that changed after the work was made or last checked. */
export const outdated = (s: Creative, p: Piece): StepId[] => (Object.keys(p.basis) as StepId[]).filter((id) => (decisionFor(s, p.scope, id)?.n ?? 0) > (p.basis[id] ?? 0));
export const stillFine = (s: Creative, id: string): Creative => ({ ...s, pieces: s.pieces.map((p) => (p.id === id ? { ...p, basis: basisNow(s, p.scope, Object.keys(p.basis) as StepId[]) } : p)) });
export function savePiece(s: Creative, input: Pick<Piece, "id" | "objective" | "audience" | "copy" | "design" | "refs" | "lessons">): R {
  const design = input.design.trim() ? safeLink(input.design) : "";
  if (design === null) return FULL_LINK;
  if (input.lessons?.some((id) => !lessonsFor(s).some((x) => x.id === id))) return "One of the lessons is not confirmed any more.";
  const own = s.pieces.find((p) => p.id === input.id)?.outputId ?? "";
  if (input.refs?.some((r) => onlyHere(own, r.assetId))) return SAMPLE_FILE;
  if (input.lessons?.some((id) => onlyHere(own, id))) return "This lesson is only a sample in this browser.";
  return { ...s, pieces: s.pieces.map((p) => (p.id === input.id ? { ...p, ...input, design } : p)) };
}
/** Only a lesson that somebody confirmed may guide new work. */
export const lessonsFor = (s: Creative) => s.lessons.filter((x) => x.verified);
/** The result is one exact version. A newer file has to be handed in again. */
export function handIn(s: Creative, m: Media, id: string, assetId: string): R {
  const a = assetById(m, assetId);
  const p = s.pieces.find((x) => x.id === id)!;
  if (!a) return "Choose a file.";
  if (onlyHere(p.outputId, assetId)) return SAMPLE_FILE;
  if (a.scope !== "company" && a.scope !== p.scope) return `${a.name} belongs to another episode.`;
  if (a.blocked) return "The file is not available now.";
  return { ...s, pieces: s.pieces.map((x) => (x.id === id ? { ...x, result: { assetId, pin: latest(a).n } } : x)) };
}
/** Empty when the piece can be used in public. */
export function notReady(s: Creative, m: Media, p: Piece, today: string): string {
  if (!p.result) return "No file yet.";
  const old = outdated(s, p);
  if (old.length) return `${old.map(stepTitle).join(", ")} changed since this was made.`;
  return problemWith(m, p.result, outputOf(s, p).channel, today);
}

/* ---------- Guides ---------- */

const refOf = (b: Block): Ref => ({ assetId: b.assetId!, pin: b.pin ?? null });
/** A short number that changes with any change of the content. It finds mistakes, and proves nothing about who made it. */
export function fingerprint(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const c of text) { const x = c.codePointAt(0)!; a = Math.imul(a ^ x, 2654435761); b = Math.imul(b ^ x, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [b, a].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
export const guidesOf = (s: Creative, pageId: string) => s.guides.filter((g) => g.pageId === pageId).toSorted((a, b) => a.n - b.n);
/** The page as it is now, with the exact versions of its files. Later changes of the page or a file do not reach it. */
export function issueGuide(s: Creative, m: Media, page: Page, note: string, today: string, act: Act): R {
  const used = page.blocks.filter((b) => b.assetId);
  if (!used.length && !page.blocks.some((b) => b.text.trim())) return "The page is empty.";
  for (const b of used) { const bad = problemWith(m, refOf(b), "", today); if (bad) return `${assetById(m, b.assetId!)?.name ?? "A file"}: ${bad}`; }
  const files = [...new Map(used.map((b) => { const v = versionOf(m, refOf(b))!; return [`${b.assetId} ${v.n}`, { assetId: b.assetId!, name: assetById(m, b.assetId!)!.name, n: v.n, filename: v.filename, link: v.link, preview: previewOf(v) }] as const; })).values()];
  const blocks = page.blocks.map((b) => (b.assetId ? { ...b, pin: versionOf(m, refOf(b))!.n } : { ...b }));
  const print = fingerprint(JSON.stringify([page.title, blocks, files.map((f) => [f.assetId, f.n, f.link])]));
  const before = guidesOf(s, page.id), n = before.length + 1;
  if (isSignedIn() && !isSamplePage(page.id) && files.some((f) => !isSharedId(f.assetId))) return SAMPLE_FILE;
  if (before.at(-1)?.print === print) return `Nothing changed since version ${before.length}.`;
  return { ...s, guides: [...s.guides, { // Two people who issue it in the same moment cannot both have this version.
    id: isSignedIn() ? `g-${page.id}-${n}` : nextId("g", s.guides), pageId: page.id, scope: page.scope, n, title: page.title || "Untitled page", blocks: structuredClone(blocks), files, print, note: note.trim(), ...act }] };
}
export function guideFile(g: Pick<Guide, "title" | "n" | "at" | "blocks" | "print" | "files">, episode: string): string {
  const line = (b: Block) => {
    const f = b.assetId ? g.files.find((x) => x.assetId === b.assetId && x.n === b.pin) : undefined;
    const link = f?.link ?? safeLink(b.url ?? "");
    const picture = f ? f.preview : b.type === "image" ? link : "";
    if (b.type === "heading") return `<h2>${safe(b.text)}</h2>`;
    if (b.type === "divider") return "<hr>";
    if (b.type === "table") return `<table>${(b.rows ?? []).map((r) => `<tr>${r.map((c) => `<td>${safe(c)}</td>`).join("")}</tr>`).join("")}</table>`;
    if (b.type === "image" || b.type === "link") return `<figure>${picture ? `<img src="${safe(picture)}" alt="${safe(b.text || f?.name || "")}">` : ""}<figcaption>${link ? `<a href="${safe(link)}">${safe(b.text || f?.name || link)}</a>` : safe(b.text)}</figcaption></figure>`;
    return `<p>${b.type === "bullet" ? "• " : b.type === "todo" ? "☐ " : ""}${safe(b.text)}</p>`;
  };
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(g.title)}, version ${g.n}</title><style>body{font:16px/1.55 sans-serif;max-width:760px;margin:32px auto;padding:0 18px}img{max-width:100%}td,th{padding:6px 8px;border:1px solid #999;text-align:left}table{border-collapse:collapse}figure{margin:18px 0}</style><h1>${safe(g.title)}</h1><p>${safe(episode)} · version ${g.n} · ${safe(formatDate(g.at.slice(0, 10)))} ${g.at.slice(0, 4)}</p>${g.blocks.map(line).join("")}${g.files.length ? `<h2>Files</h2><table><tr><th>File</th><th>Version</th><th>File name</th></tr>${g.files.map((f) => `<tr><td>${f.link ? `<a href="${safe(f.link)}">${safe(f.name)}</a>` : safe(f.name)}</td><td>${f.n}</td><td>${safe(f.filename)}</td></tr>`).join("")}</table>` : ""}<p><small>Check number ${g.print}</small></p></html>`;
}

/* ---------- A guide for people outside ---------- */

export type GuideLinkInput = Pick<GuideLink, "audience" | "download" | "until">;
export const linksOf = (s: Creative, guideId: string) => (s.links ?? []).filter((x) => x.guideId === guideId);
export function saveGuideLink(s: Creative, guide: Guide, id: string, input: GuideLinkInput, today: string, act: Act): R {
  const all = s.links ?? [], old = all.find((x) => x.id === id);
  if (old?.revoked) return "This link was switched off. Make a new one.";
  if (!input.audience.trim()) return "Enter who it is for.";
  if (input.until && input.until < today) return "Pick a day that has not passed.";
  const next = { ...input, audience: input.audience.trim() }, fresh = nextId("u", all);
  return { ...s, links: old ? swap(all, { ...old, ...next, log: [...old.log, { text: "Terms changed", ...act }] })
    : [...all, { ...next, id: fresh, code: codeOf("GL", fresh), scope: guide.scope, guideId: guide.id, revoked: null, log: [{ text: "Link made", ...act }], ...act }] };
}
export const endGuideLink = (s: Creative, id: string, act: Act): Creative => ({ ...s, links: (s.links ?? []).map((x) => (x.id === id && !x.revoked ? { ...x, revoked: act, log: [...x.log, { text: "Switched off", ...act }] } : x)) });
/** What somebody outside reads. Who issued it, what was new in it and the page behind it stay inside. */
export type GuideView = Pick<Guide, "title" | "n" | "at" | "blocks" | "print"> & { episode: string; download: boolean; until: string | null; /** A later version came out. Its text is not shown, because this link is for this version. */ newer: null | { n: number; at: string }; files: (GuideFile & { /** Why it cannot be opened now. */ why: string })[] };
export function guideView(g: Guide, x: Pick<GuideLink, "download" | "until">, episode: string, newer: GuideView["newer"], why: (f: GuideFile) => string): GuideView {
  const { title, n, at, print } = g;
  return {
    title, n, at, print, episode, download: x.download, until: x.until, newer,
    // An uploaded file that is not in the list of the guide has no address outside.
    blocks: g.blocks.map((b) => { const { url, ...rest } = b; return url && !ADDRESS.test(url) ? b : rest; }),
    files: g.files.map((f) => { const bad = why(f); return { ...f, why: bad, link: bad || !x.download ? "" : f.link, preview: bad || (!x.download && f.preview === f.link) ? "" : f.preview }; }),
  };
}

/* ---------- Where a file is used ---------- */

export type UseOf = { title: string; note: string; href: string; ref: Ref; /** Something that already went out keeps its version. */ out: boolean; scope: Scope };
export function usesOf(assetId: string, m: Media, s: Creative, pages: Page[], work: WorkItem[], placements: Placement[] = []): UseOf[] {
  const mine = (r: Ref) => r.assetId === assetId;
  return [
    ...m.shelf.filter(mine).map((x) => ({ title: x.collection, note: "Asset Library", href: "/asset-library", ref: x, out: false, scope: x.scope })),
    ...m.taskFiles.filter(mine).map((x) => ({ title: work.find((w) => w.id === x.workId)?.title ?? "Task", note: "Task", href: `/projects-tasks?record=${encodeURIComponent(x.workId)}`, ref: x, out: false, scope: x.scope })),
    ...s.pieces.filter((p) => p.result && mine(p.result)).map((p) => ({ title: work.find((w) => w.id === p.id)?.title ?? "Creative work", note: "Result of creative work", href: `/creative-production?piece=${p.id}`, ref: p.result!, out: false, scope: p.scope })),
    ...s.pieces.flatMap((p) => (p.refs ?? []).filter(mine).map((r) => ({ title: work.find((w) => w.id === p.id)?.title ?? "Creative work", note: "Reference in a brief", href: `/creative-production?piece=${p.id}`, ref: r, out: false, scope: p.scope }))),
    ...pages.flatMap((p) => p.blocks.filter((b) => b.assetId === assetId).map((b) => ({ title: p.title, note: "Page", href: `/pages?page=${encodeURIComponent(p.id)}`, ref: refOf(b), out: false, scope: p.scope }))),
    ...s.guides.flatMap((g) => g.files.filter((f) => f.assetId === assetId).map((f) => ({ title: `${g.title}, version ${g.n}`, note: "Issued guide", href: "/guides", ref: { assetId, pin: f.n }, out: true, scope: g.scope }))),
    ...m.shares.flatMap((x) => x.refs.filter(mine).map((r) => ({ title: x.title, note: `Shared link ${x.code}`, href: "/shared-files", ref: r, out: !!x.revoked, scope: x.scope }))),
    ...s.lessons.filter((x) => x.assetId === assetId).map((x) => ({ title: x.title, note: "Creative learning", href: "/creative-learning", ref: { assetId, pin: x.pin }, out: true, scope: x.scope })),
    ...placements.filter((p) => p.ref && mine(p.ref)).map((p) => ({ title: p.title, note: `${kindLabel(p.kind)} · ${STATE[p.state][0]}`, href: p.kind === "post" ? `/posts?post=${p.id}` : p.kind === "ad" ? `/ads?episode=${p.scope}&ad=${p.id}` : `/promoters?episode=${p.scope}`, ref: p.ref!, out: !!p.tags, scope: p.scope })),
  ];
}

/* ---------- Lessons ---------- */

export type LessonInput = Omit<Lesson, "verified" | "pin" | keyof Act>;
export function saveLesson(s: Creative, m: Media, input: LessonInput, act: Act): R {
  const old = s.lessons.find((x) => x.id === input.id);
  if (old?.verified) return "This lesson was confirmed. Add a new one instead.";
  if (!input.title.trim() || !input.hypothesis.trim()) return "Enter a title and what you expected.";
  const a = assetById(m, input.assetId);
  if (!a) return "Choose the file that ran.";
  if (!input.channel || !input.market.trim() || !input.audience.trim() || !input.objective.trim()) return "Enter the channel, market, audience and goal. Without them nothing can be compared.";
  if (!input.from || !input.to || input.to < input.from) return "Enter the first and the last day.";
  if (!Number.isInteger(input.seen) || input.seen! < 1) return "Enter how many people saw it.";
  if (!Number.isInteger(input.results) || input.results! < 0 || input.results! > input.seen!) return "The results cannot be more than the people who saw it.";
  const id = input.id || nextId("l", s.lessons);
  if (onlyHere(id, a.id)) return SAMPLE_FILE;
  const pin = old && old.assetId === a.id ? old.pin : latest(a).n;
  return { ...s, lessons: swap(s.lessons, { ...input, title: input.title.trim(), pin, id, verified: null, by: old?.by ?? act.by, at: old?.at ?? act.at }) };
}
const days = (x: Lesson) => (Date.parse(x.to!) - Date.parse(x.from!)) / 864e5 + 1;
/** Compares only like with like. `sure` needs a difference that chance alone rarely gives. */
export function compareLessons(a: Lesson, b: Lesson): { sure: boolean; text: string } {
  const eq = (k: "channel" | "market" | "audience" | "objective") => a[k].trim().toLowerCase() === b[k].trim().toLowerCase();
  const other = ([["channel", "channel"], ["market", "market"], ["audience", "audience"], ["objective", "goal"]] as const).filter(([k]) => !eq(k)).map(([, label]) => label);
  if (days(a) !== days(b)) other.push("length" as never);
  if (other.length) return { sure: false, text: `Cannot be compared: different ${other.join(", ")}.` };
  const [x, y] = [a.results! / a.seen!, b.results! / b.seen!];
  const p = (a.results! + b.results!) / (a.seen! + b.seen!);
  const spread = Math.sqrt(p * (1 - p) * (1 / a.seen! + 1 / b.seen!));
  if (Math.min(a.results!, b.results!) < 10) return { sure: false, text: "Not enough results yet. Each one needs at least 10." };
  if (!spread || Math.abs(x - y) / spread < 1.96) return { sure: false, text: "The difference is too small to be sure." };
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  return { sure: true, text: `${x > y ? a.title : b.title} did better: ${pct(Math.max(x, y))} against ${pct(Math.min(x, y))}.` };
}
export function verifyLesson(s: Creative, id: string, againstId: string, lesson: string, act: Act): R {
  const a = s.lessons.find((x) => x.id === id)!;
  const b = s.lessons.find((x) => x.id === againstId);
  if (a.verified) return "This lesson was already confirmed.";
  if (!b || a === b) return "Choose what to compare it with.";
  if (onlyHere(a.id, b.id)) return "That result is only a sample in this browser.";
  const r = compareLessons(a, b);
  if (!r.sure) return r.text;
  if (!lesson.trim()) return "Write what we learned.";
  return { ...s, lessons: swap(s.lessons, { ...a, lesson: lesson.trim(), verified: { againstId, ...act } }) };
}

/* ---------- What waits for somebody ---------- */

export type CreativeStep = { id: string; text: string; title: string; scope: Scope; ownerId: string | null; href: string; fn: "Creative direction" | "Creative production" };
export function creativeSteps(s: Creative, work: WorkItem[], personId: string): CreativeStep[] {
  return [
    ...s.questions.filter((q) => !q.answer).map((q): CreativeStep => ({ id: `question ${q.id}`, text: "Answer a creative question", title: q.text, scope: q.scope, ownerId: q.ownerId, href: `/creative-direction?episode=${q.scope}`, fn: "Creative direction" })),
    ...s.pieces.filter((p) => outdated(s, p).length).map((p): CreativeStep => { const w = work.find((x) => x.id === p.id); return { id: `check ${p.id}`, text: "Check work after a change", title: `${w?.title ?? "Creative work"}: ${outdated(s, p).map(stepTitle).join(", ")}`, scope: p.scope, ownerId: w?.ownerId ?? null, href: `/creative-production?piece=${p.id}`, fn: "Creative production" }; }),
  ].filter((x) => !personId || x.ownerId === personId);
}
