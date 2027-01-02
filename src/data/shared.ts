/** The shared workspace: calendar dates, pages and staff chat. Sample records and rules. */
import type { PreviewSize } from "./embed";
import { makeLink } from "./page-share";
import { CURRENT_PERSON_ID, PEOPLE, type Scope } from "./work";

/* ---------- Calendar ---------- */

export type CalendarDate = { id: string; kind: "hold" | "milestone"; title: string; scope: Scope; date: string; /** Who added it. Missing on samples and until the database has it. */ creatorId?: string };

/* ---------- Pages ---------- */

export const BLOCKS = [
  { id: "text", label: "Text", hint: "Plain paragraph" },
  { id: "heading", label: "Heading", hint: "Section title" },
  { id: "bullet", label: "List", hint: "Bulleted item" },
  { id: "todo", label: "Checklist", hint: "Item to tick off" },
  { id: "table", label: "Table", hint: "Rows and columns" },
  { id: "image", label: "Image", hint: "Picture from an https address" },
  { id: "link", label: "Link or design", hint: "Figma, Drive, PDF or web page" },
  { id: "divider", label: "Divider", hint: "Line between sections" },
] as const;
export type BlockType = (typeof BLOCKS)[number]["id"];
/** Every block keeps its id when it moves. `text` is the caption of an image or link. */
export type Block = { id: string; type: BlockType; text: string; done?: boolean; url?: string; rows?: string[][]; /** A file from the library. Without a pin the newest approved version shows. */ assetId?: string; pin?: number | null; /** How a linked design is shown. Missing means medium. */ preview?: PreviewSize };
export type Page = { id: string; title: string; scope: Scope; module: string; blocks: Block[]; updatedAt: string; /** Who made it. Missing on samples and until the database has it. */ creatorId?: string };

export const newBlock = (type: BlockType = "text", text = ""): Block => ({
  id: crypto.randomUUID(), type, text, ...(type === "table" ? { rows: [["", ""], ["", ""]] } : {}),
});
export const isWritten = (type: BlockType) => type === "text" || type === "heading" || type === "bullet" || type === "todo";
/** A list goes on after Enter; everything else continues as text. */
export const nextType = (type: BlockType): BlockType => (type === "bullet" || type === "todo" ? type : "text");
export const blockMenu = (typed: string) => {
  const query = typed.slice(1).trim().toLowerCase();
  return typed.startsWith("/") ? BLOCKS.filter((b) => `${b.label} ${b.hint}`.toLowerCase().includes(query)) : [];
};
export function moveBlock(blocks: Block[], id: string, step: -1 | 1): Block[] {
  const from = blocks.findIndex((b) => b.id === id);
  const to = from + step;
  return from < 0 || to < 0 || to >= blocks.length ? blocks : blocks.with(from, blocks[to]).with(to, blocks[from]);
}
export const pageText = (p: Page) => [p.title, ...p.blocks.map((b) => [b.text, ...(b.rows ?? []).flat()].join(" "))].join(" ");
export const findPages = (pages: Page[], f: { episodeId: string; module: string; query: string }) => {
  const words = f.query.toLowerCase().split(/\s+/).filter(Boolean);
  return pages.filter((p) =>
    (f.episodeId === "all" || p.scope === (f.episodeId === "global" ? "company" : f.episodeId)) && (!f.module || p.module === f.module) &&
    words.every((w) => pageText(p).toLowerCase().includes(w)));
};

export const PAGE_TEMPLATES: { id: string; name: string; blocks: [BlockType, string][] }[] = [
  { id: "blank", name: "Blank page", blocks: [["text", ""]] },
  { id: "handover", name: "Handover", blocks: [["heading", "Where we are"], ["text", ""], ["heading", "Still to do"], ["todo", ""], ["heading", "Who to ask"], ["bullet", ""]] },
  { id: "meeting", name: "Meeting notes", blocks: [["heading", "Decisions"], ["bullet", ""], ["heading", "Next steps"], ["todo", ""]] },
  { id: "design", name: "Design notes", blocks: [["heading", "The design"], ["link", ""], ["heading", "What it must say"], ["bullet", ""], ["heading", "Still open"], ["todo", ""]] },
];

/* ---------- Comments on pages ---------- */

/** `blockId` ties a thread to one part of the page, or null for the whole page. `quote` is what that part said then. Replies keep only `parentId`. */
export type PageComment = { id: string; pageId: string; blockId: string | null; quote: string; authorId: string; text: string; at: string; parentId: string | null; resolved: { by: string; at: string } | null };
export type Thread = { root: PageComment; replies: PageComment[]; /** What it is about, as the page says it now. */ about: string; gone: boolean };

export const blockLabel = (b: Block) => {
  const text = [b.text, ...(b.rows ?? []).flat()].join(" ").replace(/\s+/g, " ").trim() || BLOCKS.find((x) => x.id === b.type)!.label;
  return text.length > 70 ? `${text.slice(0, 69).trimEnd()}…` : text;
};
/** A comment for a part of the page, or a reply when `parentId` is given. A reply opens a resolved thread again. */
export function addPageComment(all: PageComment[], page: Page, input: { blockId: string | null; parentId: string | null; text: string }, id: string, by: string, at: string): PageComment[] | string {
  const text = input.text.trim();
  if (!text) return "Write something first.";
  if (input.parentId) {
    const root = all.find((c) => c.id === input.parentId && !c.parentId && c.pageId === page.id);
    if (!root) return "This comment is not here any more.";
    return [...all.map((c) => (c === root ? { ...c, resolved: null } : c)), { id, pageId: page.id, blockId: null, quote: "", authorId: by, text, at, parentId: root.id, resolved: null }];
  }
  const block = page.blocks.find((b) => b.id === input.blockId);
  if (input.blockId && !block) return "This part of the page was deleted.";
  return [...all, { id, pageId: page.id, blockId: block?.id ?? null, quote: block ? blockLabel(block) : "", authorId: by, text, at, parentId: null, resolved: null }];
}
export const resolvePageComment = (all: PageComment[], id: string, done: boolean, by: string, at: string) => all.map((c) => (c.id === id && !c.parentId ? { ...c, resolved: done ? { by, at } : null } : c));
/** In the order of the page: the whole page first, then part by part, then what was about a deleted part. */
export function threadsOf(all: PageComment[], page: Page): Thread[] {
  const place = (c: PageComment) => { const i = page.blocks.findIndex((b) => b.id === c.blockId); return !c.blockId ? -1 : i < 0 ? page.blocks.length : i; };
  return all.filter((c) => c.pageId === page.id && !c.parentId).toSorted((a, b) => place(a) - place(b) || a.at.localeCompare(b.at)).map((root) => {
    const block = page.blocks.find((b) => b.id === root.blockId);
    return { root, replies: all.filter((c) => c.parentId === root.id).toSorted((a, b) => a.at.localeCompare(b.at)), about: block ? blockLabel(block) : root.quote || "The whole page", gone: !!root.blockId && !block };
  });
}
/** Comments of others that name this person, or that answer a thread this person wrote in. */
export const commentsFor = (all: PageComment[], personId: string) => {
  const mine = new Set(all.filter((c) => c.authorId === personId).map((c) => c.parentId ?? c.id));
  return all.filter((c) => c.authorId !== personId && (mentions(c.text, personId) || (!!c.parentId && mine.has(c.parentId))));
};

/* ---------- Chat ---------- */

export type Room = { id: string; kind: "channel" | "dm"; name: string; scope: Scope; personId?: string; /** Only in a private channel: who is in it, and who made it. */ members?: string[]; madeBy?: string };
export type ChatMessage = { id: string; roomId: string; authorId: string; text: string; at: string; parentId: string | null; reactions: Record<string, string[]>; workId?: string; assetIds?: string[]; /** Still on its way to the database. */ unsent?: true };
export const REACTIONS = ["👍", "❤️", "✅", "👀"];

export const roomName = (r: Room) => (r.kind === "channel" ? `# ${r.name}` : PEOPLE.find((p) => p.id === r.personId)?.name ?? (r.name || "Former colleague"));
export const channelName = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
/** Whoever made it takes others out. When they are gone, everybody in it may. */
export const mayTakeOut = (r: Room) => r.madeBy === CURRENT_PERSON_ID || !r.members?.includes(r.madeBy ?? "");
/** Channels of the picked episode and the company, and every direct message. */
export const roomsFor = (rooms: Room[], episodeId: string) =>
  rooms.filter((r) => r.kind === "dm" || episodeId === "all" || r.scope === "company" || r.scope === episodeId);
export const unreadIn = (messages: ChatMessage[], read: Record<string, string>, roomId: string) =>
  messages.filter((m) => m.roomId === roomId && m.authorId !== CURRENT_PERSON_ID && m.at > (read[roomId] ?? "")).length;
export function toggleReaction(m: ChatMessage, emoji: string, personId: string): ChatMessage {
  const people = m.reactions[emoji] ?? [];
  const next = people.includes(personId) ? people.filter((p) => p !== personId) : [...people, personId];
  const { [emoji]: _old, ...others } = m.reactions;
  return { ...m, reactions: next.length ? { ...m.reactions, [emoji]: next } : others };
}

/** Longer names first, so that "Ana Vale" is not read as "Ana". */
const mentionOf = () => new RegExp(`@(${PEOPLE.map((p) => p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}\\p{N}])`, "giu");
/** The text cut into plain parts and mentions of people. */
export function withMentions(text: string): { text: string; personId?: string }[] {
  const parts: { text: string; personId?: string }[] = [];
  let end = 0;
  for (const m of text.matchAll(mentionOf())) {
    if (m.index > end) parts.push({ text: text.slice(end, m.index) });
    parts.push({ text: m[0], personId: PEOPLE.find((p) => p.name.toLowerCase() === m[1].toLowerCase())!.id });
    end = m.index + m[0].length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts;
}
export const mentions = (text: string, personId: string) => withMentions(text).some((p) => p.personId === personId);
/** People who fit an unfinished mention at the end of the text, and where that mention starts. */
export function openMention(text: string, members?: string[]) {
  const m = /(?:^|\s)@([\p{L} ]{0,20})$/u.exec(text);
  if (!m) return { start: -1, people: [] };
  return { start: text.length - m[1].length - 1, people: PEOPLE.filter((p) => p.id !== CURRENT_PERSON_ID && (!members || members.includes(p.id)) && p.name.toLowerCase().startsWith(m[1].toLowerCase())) };
}

/* ---------- Sample ---------- */

const message = (id: string, roomId: string, authorId: string, at: string, text: string, parentId: string | null = null): ChatMessage => ({ id, roomId, authorId, at, text, parentId, reactions: {} });
const block = (id: string, type: BlockType, text: string, done = false): Block => ({ id, type, text, ...(type === "todo" ? { done } : {}) });
export type Shared = { dates: CalendarDate[]; pages: Page[]; rooms: Room[]; messages: ChatMessage[]; read: Record<string, string>; drafts: Record<string, string>; /** Missing in what a browser saved before comments existed. */ comments?: PageComment[]; links?: import("./page-share").PageLink[] };
const SAMPLE: Shared = {
  dates: [{ id: "d1", kind: "milestone", title: "Announcement goes live", scope: "s2-demo", date: "2026-12-29" }],
  pages: [
    { id: "p-handover", title: "Show day handover", scope: "s2-demo", module: "Production", updatedAt: "2026-12-22T15:00:00.000Z", blocks: [
      block("b1", "heading", "Before doors"), block("b2", "todo", "Walk the site with the venue", true), block("b3", "todo", "Check radios and spare batteries"),
      block("b4", "heading", "Who to ask"), block("b5", "bullet", "Stage times: Production lead"), block("b6", "bullet", "Guest list: People lead"),
    ] },
    { id: "p-start", title: "How we work", scope: "company", module: "People", updatedAt: "2026-12-20T09:00:00.000Z", blocks: [
      block("b1", "text", "Every task has one owner and one date. Write questions on the task, so the answer stays with the work."),
    ] },
    { id: "p-guide", title: "Opening guide", scope: "s2-e03", module: "Creative & Content", updatedAt: "2026-12-21T09:00:00.000Z", blocks: [
      block("b1", "heading", "The lost machine"), block("b2", "text", "Bring something small that no longer works. We will find a use for it."),
      { ...block("b3", "image", "The street where the night begins"), assetId: "a2", pin: null },
    ] },
  ],
  rooms: [
    { id: "production", kind: "channel", name: "production", scope: "company" },
    { id: "creative", kind: "channel", name: "creative", scope: "company" },
    { id: "dm-marketing-lead", kind: "dm", name: "Marketing lead", scope: "company", personId: "marketing-lead" },
  ],
  messages: [
    message("m1", "production", "production-lead", "2026-12-22T10:12:00.000Z", "The venue sent new load-in times. I will update the page today."),
    message("m2", "creative", "marketing-lead", "2026-12-23T08:40:00.000Z", "@Creative lead is the announcement artwork final?"),
    message("m3", "creative", "digital-team", "2026-12-23T08:55:00.000Z", "We need it by noon for the website.", "m2"),
  ],
  read: { production: "2026-12-22T11:00:00.000Z" },
  drafts: {},
  comments: [
    { id: "pc1", pageId: "p-handover", blockId: "b3", quote: "Check radios and spare batteries", authorId: "production-lead", text: "@Creative lead how many radios does the photo team need?", at: "2026-12-23T09:10:00.000Z", parentId: null, resolved: null },
    { id: "pc2", pageId: "p-guide", blockId: "b2", quote: "Bring something small that no longer works. We will find a use for it.", authorId: "marketing-lead", text: "Can we say how small? People will ask.", at: "2026-12-22T11:30:00.000Z", parentId: null, resolved: null },
  ],
};
const printed = makeLink([], SAMPLE.pages.find((p) => p.id === "p-guide")!, { audience: "Lisbon print shop", channel: "Print", download: false, until: "2027-03-12" }, "2026-12-22", { by: "marketing-lead", at: "2026-12-22T12:00:00.000Z" });
export const SAMPLE_SHARED: Shared = { ...SAMPLE, links: typeof printed === "string" ? [] : printed };
