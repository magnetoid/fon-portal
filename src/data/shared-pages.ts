/** Pages, their comments and calendar dates between the portal and its database: what is sent, and how it becomes a record again. */
import { CHANNELS } from "./media";
import { isSharedId } from "./numbering";
import type { PageLink } from "./page-share";
import { PREVIEW_SIZES } from "./embed";
import { isShared as isSharedEvent } from "./events";
import { MODULE_NAMES } from "./settings";
import type { Episode } from "./setup";
import { BLOCKS, SAMPLE_SHARED, type CalendarDate, type Page, type PageComment, type Shared } from "./shared";
import { isDay, isRecord, isText, isUuid } from "./shared-work";

type Records = { page: Page; date: CalendarDate; comment: PageComment; link: PageLink };
type Kind = keyof Records;
/** One record of any kind. The same record always gives the same entry, so a change is a new entry. */
export type PageEntry = { [K in Kind]: { id: string; kind: K; record: Records[K] } }[Kind];
export type SavedEntry = PageEntry & { version: number };
export type EntryInput = { kind: Kind; version: number; record: Record<string, unknown> };

export const pageEntryId = (kind: Kind, id: string) => `${kind}:${id}`;
const known = new WeakMap<object, PageEntry>();
function entry<K extends Kind>(kind: K, record: Records[K]): PageEntry {
  const next = known.get(record) ?? ({ id: pageEntryId(kind, record.id), kind, record } as unknown as PageEntry);
  known.set(record, next);
  return next;
}
export const toPageEntry = (s: SavedEntry) => entry(s.kind, s.record as never);
type Lists = Pick<Shared, "pages" | "dates" | "comments" | "links">;
export const pageEntries = (s: Lists): PageEntry[] => [...s.pages.map((p) => entry("page", p)), ...s.dates.map((d) => entry("date", d)), ...(s.comments ?? []).map((c) => entry("comment", c)), ...(s.links ?? []).map((x) => entry("link", x))];
export const toLists = (all: PageEntry[]): Required<Lists> => ({
  pages: all.flatMap((e) => (e.kind === "page" ? [e.record] : [])), dates: all.flatMap((e) => (e.kind === "date" ? [e.record] : [])), comments: all.flatMap((e) => (e.kind === "comment" ? [e.record] : [])),
  links: all.flatMap((e) => (e.kind === "link" ? [e.record] : [])),
});

const SAMPLES = new Set(pageEntries(SAMPLE_SHARED).map((e) => e.id));
export const isSamplePage = (id: string) => SAMPLES.has(pageEntryId("page", id));
/** Everything except the samples, comments on them, and what belongs to drafts and sample events. */
export function isSharedPageEntry(e: PageEntry, all: Lists, episodes: Episode[]): boolean {
  if (SAMPLES.has(e.id)) return false;
  if (e.kind === "link" && !isSharedId(e.record.id)) return false;
  if (e.kind === "comment" || e.kind === "link") { const page = all.pages.find((p) => p.id === e.record.pageId); return !!page && isSharedPageEntry(entry("page", page), all, episodes); }
  const { scope } = e.record;
  return scope === "company" || episodes.some((x) => x.id === scope && isSharedEvent(x));
}

/** The database fills in who and when. */
export function toEntryInput(e: PageEntry, version: number): EntryInput {
  if (e.kind === "page") { const { id, title, scope, module, blocks } = e.record; return { kind: e.kind, version, record: { id, title, scope, module, blocks } }; }
  if (e.kind === "date") { const { id, kind, title, scope, date } = e.record; return { kind: e.kind, version, record: { id, kind, title, scope, date } }; }
  if (e.kind === "link") { const { id, pageId, audience, channel, download, until, copy, revoked } = e.record; return { kind: e.kind, version, record: { id, pageId, audience, channel, download, until, n: copy.n, title: copy.title, blocks: copy.blocks, off: !!revoked } }; }
  const { id, pageId, blockId, quote, text, parentId, resolved } = e.record;
  return { kind: e.kind, version, record: { id, pageId, blockId, quote, text, parentId, resolved: !!resolved } };
}

/* ---------- What the portal's server accepts ---------- */

const only = (d: Record<string, unknown>, keys: string) => Object.keys(d).every((k) => keys.split(" ").includes(k));
export const isRecordId = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9-]{1,200}$/.test(x);
const isTitle = (x: unknown) => isText(x, 500) && !!x.trim();
const maybe = (x: unknown, check: (x: unknown) => boolean) => x === undefined || check(x);
/** An address may be half typed. The screens open only what is a full https address. */
export const isBlock = (b: unknown): boolean => isRecord(b) && only(b, "id type text done url rows assetId pin preview") && isRecordId(b.id) && BLOCKS.some((x) => x.id === b.type) && isText(b.text, 50_000)
  && maybe(b.done, (x) => typeof x === "boolean") && maybe(b.url, (x) => isText(x, 5000)) && maybe(b.assetId, (x) => isText(x, 200)) && maybe(b.pin, (x) => x === null || Number.isInteger(x))
  && maybe(b.preview, (x) => PREVIEW_SIZES.some((p) => p.id && p.id === x))
  && maybe(b.rows, (x) => Array.isArray(x) && x.length > 0 && x.length <= 500 && x.every((r) => Array.isArray(r) && r.length > 0 && r.length <= 50 && r.every((c) => isText(c, 5000))));
const CHECKS: Record<Kind, (r: Record<string, unknown>) => boolean> = {
  page: (r) => only(r, "id title scope module blocks") && isRecordId(r.id) && isTitle(r.title) && isText(r.scope, 80) && (r.module === "" || MODULE_NAMES.includes(r.module as never)) && Array.isArray(r.blocks) && r.blocks.length <= 2000 && r.blocks.every(isBlock),
  date: (r) => only(r, "id kind title scope date") && isRecordId(r.id) && (r.kind === "hold" || r.kind === "milestone") && isTitle(r.title) && isText(r.scope, 80) && r.date !== null && isDay(r.date),
  comment: (r) => only(r, "id pageId blockId quote text parentId resolved") && isUuid(r.id) && isRecordId(r.pageId) && (r.blockId === null || isRecordId(r.blockId)) && isText(r.quote, 200) && isText(r.text, 10_000) && !!r.text.trim() && (r.parentId === null || isUuid(r.parentId)) && typeof r.resolved === "boolean",
  link: (r) => only(r, "id pageId audience channel download until n title blocks off") && isSharedId(r.id) && isRecordId(r.pageId) && isTitle(r.audience) && (r.channel === "" || CHANNELS.includes(r.channel as never)) && typeof r.download === "boolean" && typeof r.off === "boolean"
    && isDay(r.until) && Number.isInteger(r.n) && (r.n as number) > 0 && isTitle(r.title) && Array.isArray(r.blocks) && r.blocks.length <= 2000 && r.blocks.every((b) => isBlock(b) && !Object.hasOwn(b as object, "preview")),
};
export const isEntryInput = (x: unknown): x is EntryInput => isRecord(x) && typeof x.kind === "string" && Object.hasOwn(CHECKS, x.kind) && Number.isInteger(x.version) && (x.version as number) >= 0 && isRecord(x.record) && CHECKS[x.kind as Kind](x.record);
