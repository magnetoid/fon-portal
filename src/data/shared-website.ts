/**
 * The website between the portal and its database: shared pages, event pages, articles, seasons and recordings.
 * shared-growth.ts puts them together with everything else. Visitors get only releases, through public-site.ts. Files are in the library, and a page only says which version it shows.
 */
import { act, FIXED, list, localTime, LONG, maybe, maybeDay, name, oneOf, orNull, realLink, same, shape, text, who, whole, without, zone, type Check } from "./checks";
import { isSharedId } from "./numbering";
import type { Helpers } from "./shared-money";
import type { Doc, EventContent, Post, Recording } from "./website";

/** Where each kind is kept, in the order in which they are saved. */
export const WEB_LISTS = { season: ["website", "seasons"], sitepage: ["website", "pages"], siteevent: ["website", "events"], sitepost: ["website", "posts"], recording: ["website", "recordings"] } as const;
export type WebKind = keyof typeof WEB_LISTS;
export const WEB_KINDS = Object.keys(WEB_LISTS) as WebKind[];
export const isWebKind = (kind: string): kind is WebKind => Object.hasOwn(WEB_LISTS, kind);
type Any = Record<string, unknown>;

/** A season is the only one with its number, and each shared page is there once. */
export const webId = (kind: WebKind, r: Any) => (kind === "season" ? `n-${r.n}` : String(r.id));
export type WebNeed = [WebKind | "story" | "mediafile", string];
export function webNeeds(kind: WebKind, r: Any): WebNeed[] {
  if (kind === "season") return [];
  if (kind === "recording") return [["siteevent", String(r.eventId)]];
  const { draft } = r as unknown as Doc<EventContent>;
  return [...(kind === "sitepost" ? [["story", String(r.pressId)] as WebNeed] : []), ...[draft.picture, draft.film].flatMap((x): WebNeed[] => (x ? [["mediafile", x.assetId]] : []))];
}
/** Whether somebody made it while signed in. A shared page is a sample until somebody writes its first draft. */
export const webMade = (kind: WebKind, r: Any, isPerson: (x: unknown) => boolean): boolean => (kind === "season" ? isPerson(r.by) : kind === "sitepage" ? isPerson((r.log as { by: string }[])[0]?.by) : isSharedId(r.id));

/* ---------- What the portal's server accepts ---------- */

const id = isSharedId as Check, inner = text(80), n: Check = (x) => whole(x) && x !== 0, clock: Check = (x) => x === "" || (typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x));
const file = orNull(shape({ assetId: id, pin: orNull(n) }));
const pictures = { picture: file, alt: LONG, film: file };
const page = shape({ kicker: text(), title: text(), text: LONG, ...pictures, menu: list(text(80), 10) });
const event = shape({
  name, slug: text(200), season: whole, kind: oneOf(["event", "past", "concept"]), news: maybe(oneOf(["sold-out", "postponed", "cancelled"])), summary: LONG, start: maybeDay, end: maybeDay, when: text(200), doors: clock, zone,
  city: text(), venue: text(), tickets: text(2000), access: LONG, ...pictures, from: whole,
  sets: list(shape({ id: inner, artist: text(), stage: text(), start: localTime, end: localTime }), 1000), faq: list(shape({ id: inner, q: LONG, a: LONG }), 200),
});
const post = shape({ slug: text(200), title: name, text: LONG, summary: LONG, picture: file, alt: LONG, issue: n, author: maybe(text()) });
const doc = (content: Check, own: Check) => ({
  id: own, scope: text(80), ownerId: who, draft: content, live: orNull(n), log: list(shape({ text: LONG, ...act }), 10_000),
  releases: list(shape({ n, content, note: LONG, restored: orNull(n), ...act }), 1000),
});
export const WEB_CHECKS: Record<WebKind, Check> = {
  season: shape({ id: text(20), n, title: name, ...act }),
  sitepage: shape(doc(page, oneOf(["home", "about", "relive", "site"]))),
  siteevent: shape(doc(event, id)),
  sitepost: shape({ ...doc(post, id), pressId: id, plannedAt: maybe(maybeDay) }),
  recording: shape({ id, eventId: id, artist: name, link: realLink, ownerId: who, verified: orNull(shape(act)), removed: maybe(shape(act)) }),
};

/* ---------- What may change ---------- */

/** As whyGrowthNotSaved. Rights, addresses, artists who are not public yet and what has to be true between two records are checked by the database. */
export function webRules(kind: WebKind, before: unknown, after: unknown, { need, kept, numbered, mine, renewed }: Helpers) {
  if (kind === "season") { const old = before as Any | null, x = after as Any & { by: string }; need(!old || old.n === x.n, FIXED); if (!old || !same(old, x)) mine(x); return; }
  if (kind === "recording") {
    const old = before as Recording | null, x = after as Recording, film = (r: Recording) => [r.eventId, r.artist, r.link];
    renewed(old?.verified, x.verified);
    need(!x.verified || !old?.verified || !same(old.verified, x.verified) || same(film(old), film(x)), "Another film, artist or event has to be checked again.");
    return;
  }
  const old = before as Doc<EventContent> | null, x = after as Doc<EventContent>, was = old?.releases.length ?? 0;
  need(!old || (old.scope === x.scope && (old as unknown as Post).pressId === (x as unknown as Post).pressId), FIXED);
  numbered(x.releases); kept(old?.releases, x.releases); kept(old?.log, x.log);
  // Public is the newest release, or nothing. An older one comes back only as a new one.
  need(x.live === null || (x.live === x.releases.length && (x.live === old?.live || x.live > was)), FIXED);
  need(kind !== "sitepage" || x.live !== null || !old?.live, "The website always needs this page.");
  need(x.releases.every((r) => r.restored === null || (r.restored < r.n && same(without(x.releases[r.restored - 1].content, "picture", "film"), without(r.content, "picture", "film")))), FIXED);
  // People may already use this address.
  if (kind !== "sitepage" && x.releases.length) need([x.draft, ...x.releases.map((r) => r.content)].every((c) => c.slug === x.releases[0].content.slug), "People may already use this address, so it cannot change.");
}
