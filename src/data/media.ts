/**
 * Media Library and Asset Library. One record for each file, with all its versions.
 * Shelves, tasks, pages, guides and shared links only point at that record.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import { CHANNELS, type Use } from "./artists";
import type { Act } from "./cases";
import { isSignedIn } from "./me";
import { codeOf, nextId, tag } from "./numbering";
import { addDays, formatDate, personName, safeLink, type Scope } from "./work";

export const KINDS = [{ id: "image", label: "Image" }, { id: "video", label: "Video" }, { id: "audio", label: "Audio" }, { id: "document", label: "Document" }, { id: "design", label: "Design" }] as const;
export type Kind = (typeof KINDS)[number]["id"];
export const kindLabel = (k: Kind) => KINDS.find((x) => x.id === k)!.label;
export type Folder = { id: string; name: string; parentId: string };
/** `time` is in seconds, for sound and video. */
export type Note = { id: string; text: string; time: number | null; resolved: boolean } & Act;
/** The review and the notes belong to one version, so a new file starts without them. */
export type Version = { n: number; link: string; filename: string; preview: string; change: string; use: Use; reviewerId: string; review: null | ({ answer: "approved" | "changes"; note: string } & Act); notes: Note[] } & Act;
export type Asset = {
  id: string; name: string; kind: Kind; folderId: string; scope: Scope; ownerId: string; credit: string; description: string; tags: string[]; versions: Version[]; /** Approvals of an artist that somebody linked by hand. */ approvalIds?: string[];
  /** The original is gone, or nobody may use it any more. The record and its history stay. */
  blocked: null | ({ kind: "missing" | "withdrawn"; reason: string } & Act); log: ({ text: string } & Act)[];
};
/** `pin` is the exact version. Without it the newest approved version is used. */
export type Ref = { assetId: string; pin: number | null };
export type ShelfItem = Ref & { id: string; scope: Scope; collection: string; channel: string; note: string; /** Only after somebody moved it. */ order?: number };
export type TaskFile = Ref & { id: string; scope: Scope; workId: string };
export type Share = { id: string; code: string; scope: Scope; title: string; audience: string; channel: string; refs: Ref[]; download: boolean; until: string | null; revoked: null | Act; log: ({ text: string } & Act)[] } & Act;
export type SentFile = { id: string; name: string; kind: Kind; link: string; /** A small picture of it. */ preview?: string; replaces: string; state: "waiting" | "accepted" | "declined"; note: string; assetId: string };
export type Receipt = { code: string; credit: string; at: string; files: SentFile[] };
export type Intake = { id: string; code: string; scope: Scope; title: string; wanted: string; party: string; kinds: Kind[]; channels: string[]; until: string | null; due: string | null; ownerId: string; closed: boolean; receipts: Receipt[] } & Act;
export type Filter = { query: string; kind: string; folderId: string; state: string; scope: string; /** Newer than the first saved searches, so they may be missing. */ ownerId?: string; channel?: string; credit?: string; sort?: string };
export type SavedSearch = { id: string; personId: string; name: string; filter: Filter };
export type Media = { folders: Folder[]; assets: Asset[]; shelf: ShelfItem[]; taskFiles: TaskFile[]; shares: Share[]; intakes: Intake[]; favourites: { id?: string; personId: string; assetId: string }[]; searches: SavedSearch[] };
export const EMPTY_MEDIA: Media = { folders: [], assets: [], shelf: [], taskFiles: [], shares: [], intakes: [], favourites: [], searches: [] };
export type R = Media | string;

const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
/** Inside one record. */
const nextNumber = (list: { id: string }[]) => Math.max(0, ...list.map((x) => Number(x.id.slice(1)))) + 1;
const receiptCode = (n: number) => (isSignedIn() ? codeOf("RC", nextId("c", [])) : `RC-${String(n).padStart(3, "0")}`);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const FULL_LINK = "Paste a full link that starts with https://";
export const assetById = (m: Media, id: string) => m.assets.find((a) => a.id === id);
export const latest = (a: Asset) => a.versions.at(-1)!;
export const approved = (a: Asset) => a.versions.findLast((v) => v.review?.answer === "approved");
export const versionOf = (m: Media, r: Ref): Version | undefined => { const a = assetById(m, r.assetId); return a && (r.pin ? a.versions.find((v) => v.n === r.pin) : approved(a)); };
const log = (a: Asset, text: string, act: Act): Asset => ({ ...a, log: [...a.log, { text, ...act }] });
const withAsset = (m: Media, a: Asset): Media => ({ ...m, assets: swap(m.assets, a) });
export const isImage = (link: string) => /\.(png|jpe?g|webp|gif|avif)$/i.test(link.split(/[?#]/)[0]);
/** A picture to show, or nothing. */
export const previewOf = (v: Version | undefined) => (v ? v.preview || (isImage(v.link) ? v.link : "") : "");
export const isPlayable = (v: Version) => /\.(mp4|webm|mp3|m4a|wav)$/i.test(v.link.split(/[?#]/)[0]);

/* ---------- State and permission ---------- */

export type State = "missing" | "withdrawn" | "draft" | "waiting" | "changes" | "expired" | "approved";
export const STATE: Record<State, [label: string, colour: string]> = { missing: ["Original not available", "blocked"], withdrawn: ["Withdrawn", "blocked"], draft: ["Draft", ""], waiting: ["Waiting for review", "review"], changes: ["Changes asked", "blocked"], expired: ["Permission ended", "blocked"], approved: ["Approved", "done"] };
export function stateOf(a: Asset, today: string): State {
  if (a.blocked) return a.blocked.kind;
  const v = latest(a);
  if (v.review?.answer === "changes") return "changes";
  if (!v.review) return v.reviewerId ? "waiting" : "draft";
  return v.use.until && today && v.use.until < today ? "expired" : "approved";
}
/** Why a file may not be used there on that day. Empty when it may. */
export function problemWith(m: Media, r: Ref, channel: string, day: string): string {
  const a = assetById(m, r.assetId);
  if (!a) return "This file is not in the library.";
  if (a.blocked) return a.blocked.kind === "missing" ? `The original is not available: ${a.blocked.reason}` : `Withdrawn: ${a.blocked.reason}`;
  const v = versionOf(m, r);
  if (!v) return "No version is approved yet.";
  if (v.review?.answer !== "approved") return `Version ${v.n} is not approved.`;
  if (channel && !v.use.channels.includes(channel)) return `Not permitted for ${channel}.`;
  if (day && v.use.from && day < v.use.from) return `Permitted only from ${formatDate(v.use.from)}.`;
  return day && v.use.until && day > v.use.until ? `The permission ended on ${formatDate(v.use.until)}.` : "";
}
/** A newer approved version than the one that is kept. */
export const newer = (m: Media, r: Ref) => { const a = assetById(m, r.assetId); const v = a && approved(a); return r.pin && v && v.n > r.pin ? v.n : 0; };

/* ---------- The library ---------- */

export const emptyUse = (): Use => ({ channels: [], territory: "Worldwide", from: null, until: null });
const linkOwner = (m: Media, link: string, except = "") => m.assets.find((a) => a.id !== except && a.versions.some((v) => v.link === link));
export type AssetInput = Pick<Asset, "name" | "kind" | "folderId" | "scope" | "ownerId" | "credit" | "description" | "tags">;
export type FileInput = Pick<Version, "link" | "filename" | "change" | "use" | "reviewerId"> & { preview?: string };
export const emptyFile = (): FileInput => ({ link: "", filename: "", change: "", use: emptyUse(), reviewerId: "" });
function checkFile(f: FileInput): string {
  if (!safeLink(f.link)) return FULL_LINK;
  return f.use.from && f.use.until && f.use.until < f.use.from ? "The permission cannot end before it starts." : "";
}
const nameIn = (link: string) => { const last = new URL(link).pathname.split("/").at(-1) || "file"; try { return decodeURIComponent(last); } catch { return last; } };
const version = (n: number, f: FileInput, act: Act): Version => ({ n, link: safeLink(f.link)!, filename: f.filename.trim() || nameIn(f.link.trim()), preview: f.preview ?? "", change: f.change.trim(), use: f.use, reviewerId: f.reviewerId, review: null, notes: [], ...act });
export function addAsset(m: Media, input: AssetInput, file: FileInput, act: Act): R {
  if (!input.name.trim()) return "Enter a name.";
  if (!input.scope) return "Choose the episode.";
  const bad = checkFile(file);
  if (bad) return bad;
  const twin = linkOwner(m, safeLink(file.link)!);
  if (twin) return `This file is already in the library as ${twin.name}.`;
  return { ...m, assets: [...m.assets, { ...input, name: input.name.trim(), id: nextId("a", m.assets), versions: [version(1, file, act)], blocked: null, log: [{ text: "Added to the library", ...act }] }] };
}
/** Name, folder and words can change at any time. Everything that points here keeps working. */
export function editAsset(m: Media, id: string, input: AssetInput, act: Act): R {
  const a = assetById(m, id)!;
  const name = input.name.trim();
  if (!name) return "Enter a name.";
  const next = { ...a, ...input, name };
  return withAsset(m, a.name === name ? next : log(next, `Renamed from ${a.name}`, act));
}
export function addVersion(m: Media, id: string, file: FileInput, act: Act): R {
  const a = assetById(m, id)!;
  const bad = checkFile(file);
  if (bad) return bad;
  const link = safeLink(file.link)!;
  if (a.versions.some((v) => v.link === link)) return "This is the same file as an earlier version.";
  const twin = linkOwner(m, link, id);
  if (twin) return `This file is already in the library as ${twin.name}.`;
  if (a.blocked?.kind === "withdrawn") return "This file was withdrawn. Allow it again first.";
  const n = latest(a).n + 1;
  return withAsset(m, log({ ...a, blocked: null, versions: [...a.versions, version(n, file, act)] }, `Version ${n} added`, act));
}
const withVersion = (m: Media, id: string, n: number, change: (v: Version) => Version): Media => { const a = assetById(m, id)!; return withAsset(m, { ...a, versions: a.versions.map((v) => (v.n === n ? change(v) : v)) }); };
export function askReview(m: Media, id: string, reviewerId: string): R {
  const v = latest(assetById(m, id)!);
  if (v.review) return "This version was already reviewed.";
  return reviewerId ? withVersion(m, id, v.n, (x) => ({ ...x, reviewerId })) : "Choose who reviews it.";
}
/** The answer covers one version and the use that is written on it. */
export function review(m: Media, id: string, n: number, answer: "approved" | "changes", note: string, act: Act): R {
  const a = assetById(m, id)!;
  const v = latest(a);
  if (v.n !== n) return `Version ${v.n} is newer. Review that one.`;
  if (a.blocked) return "The file is not available now.";
  if (v.review) return "This version was already reviewed.";
  if (answer === "changes" && !note.trim()) return "Say what has to change.";
  if (answer === "approved" && !v.use.channels.length) return "Say first where it may be used.";
  if (answer === "approved" && v.notes.some((x) => !x.resolved)) return "Some notes are still open. Resolve them, or ask for changes.";
  const next = withVersion(m, id, n, (x) => ({ ...x, review: { answer, note: note.trim(), ...act } }));
  return withAsset(next, log(assetById(next, id)!, answer === "approved" ? `Version ${n} approved` : `Changes asked for version ${n}`, act));
}
/** More places, more countries or more days than before. */
export const widerUse = (a: Use, b: Use) => b.channels.some((c) => !a.channels.includes(c)) || b.territory.trim() !== a.territory || (!!a.until && (!b.until || b.until > a.until)) || (!!a.from && (!b.from || b.from < a.from));
/** A wider use is a new question, so an earlier approval ends. */
export function setUse(m: Media, id: string, use: Use, act: Act): R {
  const a = assetById(m, id)!;
  const v = latest(a);
  if (use.from && use.until && use.until < use.from) return "The permission cannot end before it starts.";
  const again = widerUse(v.use, { ...use, territory: use.territory.trim() || "Worldwide" }) && v.review?.answer === "approved";
  const next = withVersion(m, id, v.n, (x) => ({ ...x, use: { ...use, territory: use.territory.trim() || "Worldwide" }, review: again ? null : x.review, reviewerId: again ? x.review!.by : x.reviewerId }));
  return withAsset(next, log(assetById(next, id)!, again ? "Wider use, so it needs a new review" : "Permitted use changed", act));
}
export function addNote(m: Media, id: string, n: number, text: string, time: number | null, act: Act): R {
  if (!text.trim()) return "Write the note.";
  return withVersion(m, id, n, (v) => ({ ...v, notes: [...v.notes, { id: `n${nextNumber(v.notes)}`, text: text.trim(), time, resolved: false, ...act }].sort((a, b) => (a.time ?? -1) - (b.time ?? -1)) }));
}
export const resolveNote = (m: Media, id: string, n: number, noteId: string): Media => withVersion(m, id, n, (v) => ({ ...v, notes: v.notes.map((x) => (x.id === noteId ? { ...x, resolved: !x.resolved } : x)) }));
export function block(m: Media, id: string, kind: "missing" | "withdrawn", reason: string, act: Act): R {
  if (!reason.trim()) return "Say why.";
  return withAsset(m, log({ ...assetById(m, id)!, blocked: { kind, reason: reason.trim(), ...act } }, kind === "missing" ? "Original not available" : "Withdrawn from use", act));
}
/** The same version from a new address. It has to be looked at again, because nobody has seen that file. */
export function relink(m: Media, id: string, text: string, reviewerId: string, act: Act, preview = ""): R {
  const a = assetById(m, id)!;
  const link = safeLink(text);
  if (!link) return FULL_LINK;
  if (!reviewerId) return "Choose who checks that it is the same file.";
  const twin = linkOwner(m, link, id);
  if (twin) return `This file is already in the library as ${twin.name}.`;
  const next = withVersion(m, id, latest(a).n, (v) => ({ ...v, link, filename: nameIn(link), preview, review: null, reviewerId }));
  return withAsset(next, log({ ...assetById(next, id)!, blocked: null }, `New address for version ${latest(a).n}`, act));
}
export const allowAgain = (m: Media, id: string, act: Act): Media => withAsset(m, log({ ...assetById(m, id)!, blocked: null }, "May be used again", act));

/** Seconds as 1:05, and back. */
export const timeText = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export function readTime(text: string): number | null | undefined {
  if (!text.trim()) return null;
  const x = /^(\d{1,3}):([0-5]\d)$/.exec(text.trim());
  return x ? Number(x[1]) * 60 + Number(x[2]) : undefined;
}

/* ---------- Folders, favourites and searches ---------- */

export function saveFolder(m: Media, input: Folder): R {
  const name = input.name.trim();
  if (!name) return "Enter the name of the folder.";
  if (m.folders.some((f) => f.id !== input.id && f.parentId === input.parentId && same(f.name, name))) return `${name} already exists here.`;
  if (input.id && inside(m, input.id).includes(input.parentId)) return "A folder cannot be inside itself.";
  return { ...m, folders: swap(m.folders, { ...input, name, id: input.id || nextId("f", m.folders) }) };
}
/** The folder and everything below it. */
export function inside(m: Media, id: string): string[] { return [id, ...m.folders.filter((f) => f.parentId === id).flatMap((f) => inside(m, f.id))]; }
export const folderPath = (m: Media, id: string): string => { const f = m.folders.find((x) => x.id === id); return f ? [f.parentId && folderPath(m, f.parentId), f.name].filter(Boolean).join(" / ") : "No folder"; };
export const isFavourite = (m: Media, personId: string, assetId: string) => m.favourites.some((f) => f.personId === personId && f.assetId === assetId);
export const toggleFavourite = (m: Media, personId: string, assetId: string): Media => ({ ...m, favourites: isFavourite(m, personId, assetId) ? m.favourites.filter((f) => f.personId !== personId || f.assetId !== assetId) : [...m.favourites, { ...tag("v", m.favourites), personId, assetId }] });
export const NO_FILTER: Filter = { query: "", kind: "", folderId: "", state: "", scope: "" };
export function findAssets(m: Media, assets: Asset[], f: Filter, today: string): Asset[] {
  const words = f.query.toLowerCase().split(/\s+/).filter(Boolean);
  const folders = f.folderId ? inside(m, f.folderId) : [];
  return assets.filter((a) => {
    const text = [a.name, a.credit, a.description, ...a.tags, ...a.versions.map((v) => v.filename), folderPath(m, a.folderId)].join(" ").toLowerCase();
    const until = latest(a).use.until;
    return words.every((w) => text.includes(w)) && (!f.kind || a.kind === f.kind) && (!f.folderId || folders.includes(a.folderId)) && (!f.scope || a.scope === f.scope)
      && (!f.ownerId || a.ownerId === f.ownerId) && (!f.credit || a.credit === f.credit) && (!f.channel || !problemWith(m, { assetId: a.id, pin: null }, f.channel, today))
      && (!f.state || (f.state === "ending" ? stateOf(a, today) === "approved" && !!until && until <= addDays(today, 30) : stateOf(a, today) === f.state));
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export function saveSearch(m: Media, personId: string, name: string, filter: Filter): R {
  if (!name.trim()) return "Enter a name.";
  if (m.searches.some((x) => x.personId === personId && same(x.name, name))) return `${name.trim()} already exists.`;
  return { ...m, searches: [...m.searches, { id: nextId("s", m.searches), personId, name: name.trim(), filter }] };
}
export const removeSearch = (m: Media, id: string): Media => ({ ...m, searches: m.searches.filter((x) => x.id !== id) });

/* ---------- The shelf of an episode ---------- */

/** Creative & Content shows these two collections on its own screens. */
export const REFERENCE = "References";
export const MOODBOARD = "Moodboard";
export const COLLECTIONS = ["Episode identity", REFERENCE, MOODBOARD, "Guide", "Sponsors", "Artist publicity", "Delivery files"];
export const shelfOf = (m: Media, scope: Scope) => m.shelf.filter((x) => x.scope === scope);
const placement = (x: Pick<ShelfItem, "scope" | "assetId" | "collection" | "channel">) => [x.scope, x.assetId, x.collection.trim().toLowerCase(), x.channel].join("|");
export function putOnShelf(m: Media, input: Omit<ShelfItem, "id"> & { id?: string }): R {
  const a = assetById(m, input.assetId);
  if (!a) return "Choose a file.";
  if (!input.collection.trim()) return "Choose the collection.";
  if (a.scope !== "company" && a.scope !== input.scope) return `${a.name} belongs to another episode. Share it with the company first.`;
  if (m.shelf.some((x) => x.id !== input.id && placement(x) === placement(input))) return `${a.name} is already there for the same use.`;
  if (input.pin && !a.versions.some((v) => v.n === input.pin)) return "This version does not exist.";
  return { ...m, shelf: swap(m.shelf, { ...input, collection: input.collection.trim(), note: input.note.trim(), id: input.id || nextId("i", m.shelf) }) };
}
/** Takes away the place on the shelf. The file and other shelves stay. */
export const takeOffShelf = (m: Media, id: string): Media => ({ ...m, shelf: m.shelf.filter((x) => x.id !== id) });
export function moveOnShelf(m: Media, id: string, step: -1 | 1): Media {
  const item = m.shelf.find((x) => x.id === id)!;
  const group = m.shelf.filter((x) => x.scope === item.scope && x.collection === item.collection);
  const other = group[group.indexOf(item) + step];
  if (!other) return m;
  // Records have no order of their own in the database, so every place of this group is written down.
  const place = new Map(group.map((x) => (x === item ? other : x === other ? item : x)).map((x, i) => [x.id, i]));
  const put = (x: ShelfItem) => { const order = place.get(x.id); return order === undefined || order === x.order ? x : { ...x, order }; };
  return { ...m, shelf: m.shelf.map((x) => put(x === item ? other : x === other ? item : x)) };
}
export function renameCollection(m: Media, scope: Scope, from: string, to: string): R {
  const name = to.trim();
  if (!name) return "Enter a name.";
  if (!same(from, name) && shelfOf(m, scope).some((x) => same(x.collection, name))) return `${name} already exists.`;
  return { ...m, shelf: m.shelf.map((x) => (x.scope === scope && x.collection === from ? { ...x, collection: name } : x)) };
}

/* ---------- Files of a task ---------- */

export const filesOfTask = (m: Media, workId: string) => m.taskFiles.filter((x) => x.workId === workId);
export function addToTask(m: Media, input: Omit<TaskFile, "id">): R {
  const a = assetById(m, input.assetId);
  if (!a) return "Choose a file.";
  if (!input.workId) return "Choose the task.";
  if (a.scope !== "company" && a.scope !== input.scope) return `${a.name} belongs to another episode.`;
  if (m.taskFiles.some((x) => x.workId === input.workId && x.assetId === input.assetId)) return `${a.name} is already on this task.`;
  return { ...m, taskFiles: [...m.taskFiles, { ...input, id: nextId("u", m.taskFiles) }] };
}
export const pinTaskFile = (m: Media, id: string, pin: number | null): Media => ({ ...m, taskFiles: m.taskFiles.map((x) => (x.id === id ? { ...x, pin } : x)) });
export const removeTaskFile = (m: Media, id: string): Media => ({ ...m, taskFiles: m.taskFiles.filter((x) => x.id !== id) });

/* ---------- Links for people outside ---------- */

export type ShareInput = Pick<Share, "scope" | "title" | "audience" | "channel" | "refs" | "download" | "until">;
export function saveShare(m: Media, id: string, input: ShareInput, today: string, act: Act): R {
  const old = m.shares.find((x) => x.id === id);
  if (old?.revoked) return "This link was switched off. Make a new one.";
  if (!input.title.trim() || !input.audience.trim()) return "Enter a title and who it is for.";
  if (!input.channel) return "Choose what they need the files for.";
  if (!input.refs.length) return "Choose at least one file.";
  if (input.until && input.until < today) return "Pick a day that has not passed.";
  for (const r of input.refs) {
    const a = assetById(m, r.assetId);
    if (!a) return "One of the files is not in the library any more. Take it out first.";
    if (a.scope !== "company" && a.scope !== input.scope) return `${a.name} belongs to another episode.`;
    const bad = problemWith(m, r, input.channel, today);
    if (bad) return `${a.name}: ${bad}`;
  }
  const next = { ...input, title: input.title.trim(), audience: input.audience.trim() };
  const fresh = nextId("l", m.shares);
  return { ...m, shares: old ? swap(m.shares, { ...old, ...next, log: [...old.log, { text: "Files or terms changed", ...act }] }) : [...m.shares, { ...next, id: fresh, code: codeOf("SH", fresh), revoked: null, log: [{ text: "Link made", ...act }], ...act }] };
}
export const revokeShare = (m: Media, id: string, act: Act): Media => ({ ...m, shares: m.shares.map((x) => (x.id === id && !x.revoked ? { ...x, revoked: act, log: [...x.log, { text: "Switched off", ...act }] } : x)) });
export const shareState = (x: Pick<Share, "revoked" | "until">, today: string) => (x.revoked ? "off" : x.until && today > x.until ? "ended" : "open");
/** Exactly what the recipient gets. Nothing else of the library is named here. Without a download they get the small picture, never the address of the original. */
export function shareView(m: Media, x: Share, today: string) {
  if (shareState(x, today) !== "open") return { open: false as const, title: "", files: [] };
  return { open: true as const, title: x.title, until: x.until, files: x.refs.filter((r) => !problemWith(m, r, x.channel, today)).map((r) => { const a = assetById(m, r.assetId)!; const v = versionOf(m, r)!; return { id: a.id, name: a.name, kind: a.kind, n: v.n, filename: v.filename, credit: a.credit, preview: x.download ? previewOf(v) : v.preview, link: x.download ? v.link : "" }; }) };
}
export const heldBack = (m: Media, x: Share, today: string) => x.refs.map((r) => ({ name: assetById(m, r.assetId)?.name ?? "File", why: problemWith(m, r, x.channel, today) })).filter((y) => y.why);

/* ---------- Files from contributors ---------- */

export type IntakeInput = Pick<Intake, "scope" | "title" | "wanted" | "party" | "kinds" | "channels" | "until" | "due" | "ownerId">;
export function saveIntake(m: Media, id: string, input: IntakeInput, act: Act): R {
  if (!input.title.trim() || !input.party.trim()) return "Enter a title and who sends the files.";
  if (!input.kinds.length) return "Choose what kinds of files you accept.";
  if (!input.channels.length) return "Choose where FoN will use them.";
  if (!input.ownerId) return "Choose who looks at the files.";
  const old = m.intakes.find((x) => x.id === id);
  if (old?.receipts.length && (input.channels.some((c) => !old.channels.includes(c)) || input.until !== old.until)) return "Files already came in with this permission. Make a new request for another use.";
  const fresh = nextId("r", m.intakes);
  const next = { ...input, title: input.title.trim(), party: input.party.trim(), wanted: input.wanted.trim() };
  return { ...m, intakes: old ? swap(m.intakes, { ...old, ...next }) : [...m.intakes, { ...next, id: fresh, code: codeOf("IN", fresh), closed: false, receipts: [], ...act }] };
}
export const closeIntake = (m: Media, id: string, closed: boolean): Media => ({ ...m, intakes: m.intakes.map((x) => (x.id === id ? { ...x, closed } : x)) });
export type SentInput = { credit: string; declared: boolean; files: Pick<SentFile, "name" | "kind" | "link" | "replaces" | "preview">[] };
export const filesOf = (x: Intake) => x.receipts.flatMap((r) => r.files);
/** One receipt for everything that came together. It names every file. */
export function submitFiles(m: Media, id: string, input: SentInput, at: string): R {
  const x = m.intakes.find((y) => y.id === id)!;
  if (x.closed) return "This request is closed.";
  if (!input.credit.trim()) return "Enter the name for the credit.";
  if (!input.declared) return "Confirm that you may give these files for the uses above.";
  if (!input.files.length) return "Add at least one file.";
  const links = new Set(filesOf(x).map((f) => f.link));
  for (const f of input.files) {
    const link = safeLink(f.link);
    if (!f.name.trim()) return "Every file needs a name.";
    if (!link) return `${f.name}: paste a full link that starts with https://`;
    if (!x.kinds.includes(f.kind)) return `${f.name}: this request does not accept ${kindLabel(f.kind).toLowerCase()} files.`;
    if (links.has(link)) return `${f.name}: this file already came in. Nothing was added twice.`;
    links.add(link);
  }
  const n = m.intakes.reduce((k, y) => k + y.receipts.length, 0) + 1;
  const first = filesOf(x).length + 1;
  const files = input.files.map((f, i): SentFile => ({ id: `x${first + i}`, name: f.name.trim(), kind: f.kind, link: safeLink(f.link)!, ...(f.preview ? { preview: f.preview } : {}), replaces: f.replaces, state: "waiting", note: "", assetId: "" }));
  return { ...m, intakes: swap(m.intakes, { ...x, receipts: [...x.receipts, { code: receiptCode(n), credit: input.credit.trim(), at, files }] }) };
}
/** An accepted file becomes a record in the library. A replacement becomes a new version of the first one. */
export function acceptFile(m: Media, id: string, fileId: string, folderId: string, reviewerId: string, act: Act): R {
  const x = m.intakes.find((y) => y.id === id)!;
  const f = filesOf(x).find((y) => y.id === fileId)!;
  if (f.state !== "waiting") return "This file was already answered.";
  if (!reviewerId) return "Choose who reviews it.";
  const file: FileInput = { link: f.link, preview: f.preview, filename: "", change: f.replaces ? "Replacement from the contributor" : "", use: { ...emptyUse(), channels: x.channels, until: x.until }, reviewerId };
  const old = filesOf(x).find((y) => y.id === f.replaces)?.assetId;
  const next = old ? addVersion(m, old, file, act) : addAsset(m, { name: f.name, kind: f.kind, folderId, scope: x.scope, ownerId: x.ownerId, credit: x.receipts.find((r) => r.files.includes(f))!.credit, description: "", tags: [] }, file, act);
  return typeof next === "string" ? next : answerFile(next, id, fileId, { state: "accepted", assetId: old || next.assets.at(-1)!.id });
}
export function declineFile(m: Media, id: string, fileId: string, note: string): R {
  const f = filesOf(m.intakes.find((y) => y.id === id)!).find((y) => y.id === fileId)!;
  if (f.state !== "waiting") return "This file was already answered.";
  return note.trim() ? answerFile(m, id, fileId, { state: "declined", note: note.trim() }) : "Say what is wrong, so they can correct it.";
}
const answerFile = (m: Media, id: string, fileId: string, change: Partial<SentFile>): Media => ({ ...m, intakes: m.intakes.map((x) => (x.id === id ? { ...x, receipts: x.receipts.map((r) => ({ ...r, files: r.files.map((f) => (f.id === fileId ? { ...f, ...change } : f)) })) } : x)) });
/** Only their own request, files and answers. */
export const intakeView = (x: Intake) => ({ code: x.code, title: x.title, wanted: x.wanted, party: x.party, kinds: x.kinds, channels: x.channels, until: x.until, due: x.due, contact: personName(x.ownerId), closed: x.closed, receipts: x.receipts.map((r) => ({ code: r.code, at: r.at, credit: r.credit, files: r.files.map((f) => ({ id: f.id, name: f.name, kind: f.kind, state: f.state, note: f.note, replaced: filesOf(x).some((y) => y.replaces === f.id) })) })) });

/* ---------- What waits for somebody ---------- */

export type MediaStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; href: string; right: "edit" | "approve" };
export function mediaSteps(m: Media, today: string, personId: string): MediaStep[] {
  const at = (a: Asset) => ({ title: a.name, scope: a.scope, href: `/media-library?asset=${a.id}` });
  return [
    ...m.assets.flatMap((a): MediaStep[] => {
      const v = latest(a);
      switch (stateOf(a, today)) {
        case "waiting": return [{ id: `review ${a.id}`, text: "Review a file", ownerId: v.reviewerId, right: "approve", ...at(a) }];
        case "changes": return [{ id: `change ${a.id}`, text: "Change a file", ownerId: a.ownerId, right: "edit", ...at(a) }];
        case "missing": return [{ id: `missing ${a.id}`, text: "Find the original", ownerId: a.ownerId, right: "edit", ...at(a) }];
        default: return [];
      }
    }),
    ...m.intakes.flatMap((x): MediaStep[] => { const n = filesOf(x).filter((f) => f.state === "waiting").length; return n ? [{ id: `intake ${x.id}`, text: "Look at files that came in", title: `${n} from ${x.party}`, scope: x.scope, ownerId: x.ownerId, href: "/contributions", right: "edit" }] : []; }),
  ].filter((x) => !personId || x.ownerId === personId);
}
export { CHANNELS };
