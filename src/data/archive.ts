/**
 * Episodes that are over, and ideas that never opened. The two are never mixed: one happened, the other was only a plan.
 * An archived episode keeps its records, but nothing in it counts as current work, and a new episode takes only its way of working.
 */
import type { Act, Case } from "./cases";
import { isClosed, openPoints, type Finance } from "./finance";
import type { Sources } from "./obligations";
import { newEpisode, type Episode } from "./setup";
import { emptyPlan, STREAMS } from "./plan";
import { formatDate, safeLink, type WorkItem } from "./work";
import { published, type Website } from "./website";

export const KINDS = [{ id: "held", label: "It took place" }, { id: "never", label: "It never opened" }] as const;
export type Kind = (typeof KINDS)[number]["id"];
/** `records` is an entry written down later from older material, with nothing else about it in the portal. */
export type Archived = { kind: Kind; note: string; link: string; openTasks: number; from: "portal" | "records" } & Act;

export type Around = { episodes: Episode[]; finance: Finance; sources: Sources; cases: Case[]; work: WorkItem[]; website: Website; today: string };
export const openTasks = (work: WorkItem[], id: string) => work.filter((i) => i.type === "task" && i.scope === id && i.status !== "done").length;

export type Block = { text: string; href: string };
/** What has to be finished first. Money and people outside never disappear into the archive. */
export function archiveBlocks(e: Episode, kind: Kind, a: Around): Block[] {
  const setup = "/setup?view=scope";
  const cases = a.cases.filter((c) => c.scope === e.id && !c.outcome).length;
  const closed = isClosed(a.finance, e.id);
  const money = closed ? 0 : openPoints(a.finance, a.sources, e.id, a.today).length;
  const page = a.website.events.some((d) => d.scope === e.id && published(d));
  const closing = `/closing?episode=${e.id}`;
  return [
    ...(a.episodes.some((x) => x.id !== e.id && x.status === "active") ? [] : [{ text: "This is the only open episode. Create the next one first.", href: "/setup?view=new" }]),
    ...(kind === "held" && !e.date ? [{ text: "Enter the date when it took place.", href: setup }] : []),
    ...(kind === "held" && e.date && e.date >= a.today ? [{ text: `The event is on ${formatDate(e.date)}. Archive it afterwards.`, href: setup }] : []),
    ...(kind === "held" && !closed ? [{ text: "Close the episode in Finance, so its figures are frozen.", href: closing }] : []),
    ...(kind === "never" && money ? [{ text: `${money} open ${money === 1 ? "point" : "points"} in Finance. Settle ${money === 1 ? "it" : "them"}, or close the episode there.${e.date && e.date > a.today ? " To close it early, take the event date out first." : ""}`, href: closing }] : []),
    ...(cases ? [{ text: `${cases} ${cases === 1 ? "case is" : "cases are"} still going on. Finish or stop ${cases === 1 ? "it" : "them"}, because people outside still see ${cases === 1 ? "it" : "them"}.`, href: "/cases" }] : []),
    ...(kind === "never" && page ? [{ text: "It still has a public page. Take the page off the website.", href: "/website-cms" }] : []),
  ];
}

export type ArchiveInput = { kind: Kind; note: string; link: string; seen: number };
const linkOf = (text: string) => (text.trim() ? safeLink(text) : "");
/** `seen` is the number of open tasks the person was told about. They stay in the record and leave the daily lists. */
export function archiveEpisode(a: Around, id: string, input: ArchiveInput, act: Act): Episode | string {
  const e = a.episodes.find((x) => x.id === id);
  if (e?.status !== "active") return "This episode is already in the archive.";
  const [block] = archiveBlocks(e, input.kind, a);
  if (block) return block.text;
  if (!input.note.trim()) return input.kind === "held" ? "Write what is worth remembering." : "Write why it did not open.";
  const link = linkOf(input.link);
  if (link === null) return "Paste a full link that starts with https://.";
  const open = openTasks(a.work, id);
  if (open !== input.seen) return `There are now ${open} open tasks. Read this again.`;
  return { ...e, status: "archived", archived: { kind: input.kind, note: input.note.trim(), link, openTasks: open, from: "portal", ...act }, log: [...(e.log ?? []), { ...act, text: input.kind === "held" ? "Archived as a past event" : "Archived as never opened" }] };
}
export function bringBack(e: Episode, why: string, act: Act): Episode | string {
  if (e.archived?.from !== "portal") return "Only an episode that was worked on here can be opened again.";
  if (!why.trim()) return "Write why it opens again.";
  const { archived: _, ...rest } = e;
  return { ...rest, status: "active", log: [...(e.log ?? []), { ...act, text: `Opened again: ${why.trim()}` }] };
}

export type RecordInput = Pick<Episode, "name" | "code" | "formatId" | "venue" | "city" | "date"> & { kind: Kind; note: string; link: string };
/** An older event or idea, written down from what is known. It takes its ID for good, like every other episode. */
export function saveRecord(all: Episode[], id: string, input: RecordInput, today: string, act: Act): Episode | string {
  const old = all.find((e) => e.id === id);
  if (old && old.archived?.from !== "records") return "This episode was worked on here. Its details do not change in the archive.";
  if (!input.name.trim()) return "Enter the name.";
  const code = input.code.trim().toUpperCase();
  if (!/^S\d{1,2}\/E\d{2}$/.test(code)) return "Enter an ID such as S1/E02.";
  if (all.some((e) => e.id !== id && e.status !== "draft" && e.code === code)) return `${code} already belongs to another episode.`;
  if (input.kind === "held" && !input.date) return "Enter the date when it took place.";
  if (input.kind === "held" && input.date! >= today) return "A past event has a date before today.";
  if (!input.note.trim()) return input.kind === "held" ? "Write what is known and where it comes from." : "Write why it did not open.";
  const link = linkOf(input.link);
  if (link === null) return "Paste a full link that starts with https://.";
  return { ...newEpisode(id), status: "archived", name: input.name.trim(), code, formatId: input.formatId, venue: input.venue.trim(), city: input.city.trim(), date: input.date,
    archived: { kind: input.kind, note: input.note.trim(), link, openTasks: 0, from: "records", ...act }, log: [...(old?.log ?? []), { ...act, text: old ? "Changed" : "Written down from older records" }] };
}

/** Newest first. An idea without a date comes after the dated ones. */
export const archiveOf = (all: Episode[], kind: Kind) => all.filter((e) => e.status === "archived" && e.archived?.kind === kind).toSorted((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || b.code.localeCompare(a.code));

/* ---------- A new episode from an old one ---------- */

export const PARTS = [
  { id: "work", label: "The chosen work", note: "Only the list. No tasks, owners or deadlines.", on: true },
  { id: "holders", label: "Who holds each function", note: "Check it with the new venue and partner.", on: false },
  { id: "rights", label: "Shares and payment days for income", note: "Without prices and amounts. Nothing is agreed yet.", on: false },
] as const;
export type Part = (typeof PARTS)[number]["id"];
/** A draft with the format and the chosen parts. Name, ID, date, place, owner, partners, money and tasks are never copied. */
export function copySetup(from: Episode, id: string, parts: Part[]): Episode {
  const blank = newEpisode(id);
  const plan = emptyPlan(id, "", "");
  return {
    ...blank, formatId: from.formatId, timeZone: from.timeZone, copiedFrom: `${from.name}, ${from.code}`,
    ...(parts.includes("work") ? { scope: [...from.scope] } : {}),
    ...(parts.includes("holders") ? { dealId: from.dealId, holders: { ...from.holders } } : {}),
    plan: parts.includes("rights") ? { ...plan, streams: Object.fromEntries(STREAMS.map(({ id: s }) => [s, { ...plan.streams[s], holder: from.plan.streams[s].holder, share: from.plan.streams[s].share, payDay: from.plan.streams[s].payDay }])) as typeof plan.streams } : plan,
  };
}
