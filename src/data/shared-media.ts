/**
 * The library between the portal and its database: folders, files, shelves, files of a task, shared links, requests for files, and what each person keeps for themselves.
 * shared-growth.ts puts them together with everything else. The bytes of a file are somewhere else: a record only has its address.
 */
import { act, FIXED, link, list, LONG, maybe, maybeDay, NAME, name, oneOf, orNull, realLink, same, shape, text, time, who, whole, without, yes, type Check } from "./checks";
import type { Act } from "./cases";
import { CHANNELS, KINDS, widerUse, type Asset, type Intake, type Share, type Version } from "./media";
import { isSharedId } from "./numbering";
import type { Helpers } from "./shared-money";

/** Where each kind is kept, in the order in which they are saved. */
export const MEDIA_LISTS = {
  mediafolder: ["media", "folders"], mediafile: ["media", "assets"], shelfitem: ["media", "shelf"], taskfile: ["media", "taskFiles"], mediashare: ["media", "shares"], mediaintake: ["media", "intakes"],
  favourite: ["media", "favourites"], mediasearch: ["media", "searches"],
} as const;
export type MediaKind = keyof typeof MEDIA_LISTS;
export const MEDIA_KINDS = Object.keys(MEDIA_LISTS) as MediaKind[];
export const isMediaKind = (kind: string): kind is MediaKind => Object.hasOwn(MEDIA_LISTS, kind);
type Any = Record<string, unknown>;

export const mediaId = (kind: MediaKind, r: Any) => String(r.id ?? `sample-${kind}-${r.personId}-${r.assetId}`);
export type MediaNeed = [MediaKind, string];
/** A file may stay in a sample folder. Then others see it without a folder, so the folder is no need. */
export function mediaNeeds(kind: MediaKind, r: Any): MediaNeed[] {
  const file = (id: unknown): MediaNeed => ["mediafile", String(id)];
  switch (kind) {
    case "mediafolder": return r.parentId ? [["mediafolder", String(r.parentId)]] : [];
    case "mediafile": return isSharedId(r.folderId) ? [["mediafolder", r.folderId]] : [];
    case "mediashare": return (r as unknown as Share).refs.map((x) => file(x.assetId));
    case "mediaintake": return (r as unknown as Intake).receipts.flatMap((x) => x.files.filter((f) => f.assetId).map((f) => file(f.assetId)));
    case "mediasearch": return [];
    default: return [file(r.assetId)];
  }
}

/* ---------- What the portal's server accepts ---------- */

const id = isSharedId as Check, inner = text(80), scope: Check = (x) => name(x) && text(80)(x), n: Check = (x) => whole(x) && x !== 0;
const kind = oneOf(KINDS.map((k) => k.id)), channel = oneOf(CHANNELS), removed = maybe(shape(act)), log = list(shape({ text: LONG, ...act }), 10_000);
const some = (check: Check, max: number): Check => (x) => list(check, max)(x) && (x as unknown[]).length > 0;
const use = shape({ channels: list(channel, 20), territory: text(), from: maybeDay, until: maybeDay });
const ref = { assetId: id, pin: orNull(n) };
const version = shape({
  n, link: realLink, filename: text(), preview: link, change: LONG, use, reviewerId: who, review: orNull(shape({ answer: oneOf(["approved", "changes"]), note: LONG, ...act })),
  notes: list(shape({ id: inner, text: LONG, time: orNull((x) => typeof x === "number" && x >= 0 && x < 1e6), resolved: yes, ...act }), 2000), ...act,
});
const sent = shape({ id: inner, name, kind, link: realLink, preview: maybe(link), replaces: inner, state: oneOf(["waiting", "accepted", "declined"]), note: LONG, assetId: (x) => x === "" || isSharedId(x) });
const filter = shape({ query: text(), kind: inner, folderId: inner, state: inner, scope: inner, ownerId: maybe(who), channel: maybe(text(80)), credit: maybe(text()), sort: maybe(inner) });
export const MEDIA_CHECKS: Record<MediaKind, Check> = {
  mediafolder: shape({ id, name, parentId: (x) => x === "" || isSharedId(x) }),
  mediafile: shape({
    id, name, kind, folderId: inner, scope, ownerId: who, credit: text(), description: LONG, tags: list(text(200), 200), versions: some(version, 500), approvalIds: maybe(list(text(80), 500)),
    blocked: orNull(shape({ kind: oneOf(["missing", "withdrawn"]), reason: LONG, ...act })), log,
  }),
  shelfitem: shape({ id, scope, ...ref, collection: name, channel: (x) => x === "" || channel(x), note: LONG, order: maybe(whole), removed }),
  taskfile: shape({ id, scope, workId: (x) => name(x) && text(200)(x), ...ref, removed }),
  mediashare: shape({ id, code: inner, scope, title: name, audience: name, channel, refs: some(shape(ref), 500), download: yes, until: maybeDay, revoked: orNull(shape(act)), log, ...act }),
  mediaintake: shape({
    id, code: inner, scope, title: name, wanted: LONG, party: name, kinds: some(kind, 10), channels: some(channel, 20), until: maybeDay, due: maybeDay, ownerId: who, closed: yes, ...act,
    receipts: list(shape({ code: inner, credit: name, at: time, files: some(sent, 200) }), 1000),
  }),
  favourite: shape({ id, personId: who, assetId: id, removed }),
  mediasearch: shape({ id, personId: who, name, filter, removed }),
};

/* ---------- What may change ---------- */

/** As whyGrowthNotSaved. Rights, and what has to be true between two records, are checked by the database. */
export function mediaRules(kind: MediaKind, before: unknown, after: unknown, h: Helpers) {
  const { need, kept, once, only, mine, made, stamp } = h, x = after as Any;
  if (kind === "mediafolder") only("name");
  else if (kind === "shelfitem") only("collection", "channel", "note", "pin", "order", "removed");
  else if (kind === "taskfile") only("pin", "removed");
  else if (kind === "favourite" || kind === "mediasearch") { only("removed"); mine({ by: String(x.personId) }); }
  else if (kind === "mediafile") fileRules(before as Asset | null, after as Asset, h);
  else if (kind === "mediashare") {
    const old = before as Share | null, y = after as Share;
    only("title", "audience", "channel", "refs", "download", "until", "revoked", "log", "scope"); made(); kept(old?.log, y.log); stamp(old?.revoked, y.revoked);
    need(!old?.revoked || same(old, y), "This link was switched off. Make a new one.");
  } else {
    const old = before as Intake | null, y = after as Intake;
    need(!old || old.scope === y.scope, FIXED); made();
    kept(old?.receipts, y.receipts, (a, b) => same(without(a, "files"), without(b, "files")) && a.files.length === b.files.length && a.files.every((f, i) => {
      const g = b.files[i];
      once(f.state === "waiting" ? null : [f.state, f.note, f.assetId], [g.state, g.note, g.assetId]);
      return same(without(f, "state", "note", "assetId"), without(g, "state", "note", "assetId"));
    }), (r) => need(r.files.every((f) => f.state === "waiting" && !f.assetId && !f.note), FIXED));
    need(y.receipts.every((r) => r.files.every((f) => (f.state === "accepted") === !!f.assetId)), FIXED);
    need(!old?.receipts.length || (y.channels.every((c) => old.channels.includes(c)) && y.until === old.until), "Files already came in with this permission. Make a new request for another use.");
  }
}

/** One version keeps its file, its notes and its review. A wider use, or another address for a lost original, needs a new review. */
function fileRules(old: Asset | null, x: Asset, { need, kept, numbered, renewed }: Helpers) {
  numbered(x.versions); kept(old?.log, x.log); renewed(old?.blocked, x.blocked);
  /** Reviews and notes may come before the first save, in the name of whoever is signed in. */
  const fresh = (v: Version) => { renewed(null, v.review); v.notes.forEach((b) => renewed(null as Act | null, b)); };
  kept(old?.versions, x.versions, (v, w) => {
    const last = v === old!.versions.at(-1), moved = !same([v.link, v.filename, v.preview], [w.link, w.filename, w.preview]);
    need(!moved || (last && old!.blocked?.kind === "missing" && !w.review), FIXED);
    need(last || same(v.use, w.use), FIXED);
    if (v.review && !w.review) need(moved || widerUse(v.use, w.use), FIXED); else renewed(v.review, w.review);
    need(!v.review || !w.review || same(v.review, w.review), "This version was already reviewed.");
    need(w.review?.answer !== "approved" || same(v.use, w.use) || (!!v.review && !widerUse(v.use, w.use)), "A wider use needs a new review.");
    notes(v, w);
    return same(without(v, "link", "filename", "preview", "use", "reviewerId", "review", "notes"), without(w, "link", "filename", "preview", "use", "reviewerId", "review", "notes"));
  }, fresh);
  function notes(v: Version, w: Version) {
    need(v.notes.every((a) => { const b = w.notes.find((y) => y.id === a.id); return !!b && same(without(a, "resolved"), without(b, "resolved")); }), FIXED);
    w.notes.filter((b) => !v.notes.some((a) => a.id === b.id)).forEach((b) => renewed(null as Act | null, b));
    need(new Set(w.notes.map((b) => b.id)).size === w.notes.length, NAME);
  }
}
