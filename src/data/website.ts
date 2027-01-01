/**
 * The public website: shared pages, one page for each event, articles, past seasons and recordings.
 * Visitors only ever see a release, which is a frozen copy. Staff change the draft. Every change returns a new state, or a sentence that says why nothing changed.
 */
import { announcement } from "./artists";
import type { Act } from "./cases";
import { momentOf } from "./hiring";
import { same as equal } from "./checks";
import { isSignedIn } from "./me";
import { same, secretIn, swap, type Names } from "./marketing";
import { problemWith, versionOf, type Media, type Ref } from "./media";
import { isSharedId, nextId } from "./numbering";
import type { Press } from "./press";
import { lastRelease, showDay, type Production } from "./production";
import type { Knowledge } from "./settings";
import type { Episode } from "./setup";
import { isUuid } from "./shared-work";
import { addDays, formatDate, safeLink, type Scope } from "./work";

/* ---------- Records ---------- */

export type PageContent = { kicker: string; title: string; text: string; picture: Ref | null; alt: string; film: Ref | null; /** Only the site settings use it: Home, Events, Relive, About us, Blog. */ menu: string[] };
/** Times are local to the event. An empty start means that the time is not public yet. */
export type SetTime = { id: string; artist: string; stage: string; start: string; end: string };
export type Faq = { id: string; q: string; a: string };
export type EventContent = {
  name: string; slug: string; season: number; kind: "event" | "past" | "concept"; /** Missing while everything goes as planned. */ news?: News; summary: string;
  start: string | null; end: string | null; /** For old events when only the month is known. */ when: string; doors: string; zone: string;
  city: string; venue: string; tickets: string; access: string; picture: Ref | null; alt: string; film: Ref | null;
  sets: SetTime[]; /** The released timetable that the sets come from. Zero when they were typed in. */ from: number; faq: Faq[];
};
/** What visitors have to know first. */
export type News = "sold-out" | "postponed" | "cancelled";
export const NEWS: { id: News; label: string }[] = [{ id: "sold-out", label: "Sold out" }, { id: "postponed", label: "Postponed" }, { id: "cancelled", label: "Cancelled" }];
export const newsLabel = (c: EventContent) => (c.kind === "event" ? NEWS.find((n) => n.id === c.news)?.label ?? "" : "");
/** Tickets, dates and times only count while the event goes on as planned. */
export const isOff = (c: EventContent) => c.kind === "event" && (c.news === "postponed" || c.news === "cancelled");
export type PostContent = { slug: string; title: string; text: string; summary: string; picture: Ref | null; alt: string; issue: number; /** The name visitors see under the title. */ author?: string };
export type Release<C> = { n: number; content: C; note: string; /** The older release that was put back. */ restored: number | null } & Act;
export type Doc<C> = { id: string; /** Empty for an event that the portal does not run. */ scope: Scope; ownerId: string; draft: C; releases: Release<C>[]; live: number | null; log: ({ text: string } & Act)[] };
/** `plannedAt` is a plan for the team. Visitors never see it, and nothing goes out by itself. */
export type Post = Doc<PostContent> & { pressId: string; plannedAt?: string | null };
export type Season = { n: number; title: string } & /** Missing in a sample. */ Partial<Act>;
export type Recording = { id: string; eventId: string; artist: string; link: string; ownerId: string; verified: null | Act; /** Only until the database knows. */ removed?: Act };
export type Website = { pages: Doc<PageContent>[]; events: Doc<EventContent>[]; posts: Post[]; seasons: Season[]; recordings: Recording[] };
export type List = "pages" | "events" | "posts";
export type Content = PageContent | EventContent | PostContent;
export type AnyDoc = Doc<Content>;
export type R = Website | string;
/** Everything outside the website that decides what may be shown. */
export type Around = { media: Media; names: Names; press: Press; today: string };

export const EMPTY_WEBSITE: Website = { pages: [], events: [], posts: [], seasons: [], recordings: [] };
export const PAGES = [["home", "Home", "The first page: title, text and picture"], ["about", "About us", "Who we are"], ["relive", "Relive", "Title and introduction. The list comes from checked recordings in Archive"], ["site", "Site settings", "Name, menu and the text at the bottom of every page"]] as const;
export const MENU = ["Home", "Events", "Relive", "About us", "Blog"];
export const emptyPage = (): PageContent => ({ kicker: "", title: "", text: "", picture: null, alt: "", film: null, menu: [] });
export const emptyEvent = (season: number): EventContent => ({ name: "", slug: "", season, kind: "event", summary: "", start: null, end: null, when: "", doors: "", zone: "Europe/Lisbon", city: "", venue: "", tickets: "", access: "", picture: null, alt: "", film: null, sets: [], from: 0, faq: [] });
export const slugOf = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const docs = (s: Website, list: List) => s[list] as AnyDoc[];
export const docOf = (s: Website, list: List, id: string) => docs(s, list).find((d) => d.id === id);
export const nameOf = (list: List, d: AnyDoc) => (list === "pages" ? PAGES.find(([id]) => id === d.id)![1] : list === "events" ? (d.draft as EventContent).name : (d.draft as PostContent).title);

/* ---------- What visitors see ---------- */

/** The only way from a record to a public page. Drafts never pass. */
export const published = <C>(d: Doc<C> | undefined): C | null => d?.releases.find((r) => r.n === d.live)?.content ?? null;
export type Stage = EventContent["kind"];
/** An event is over the day after its last day, also when nobody changed the page. A cancelled one never took place, and a postponed one still will. */
export const stageOf = (c: EventContent, today: string): Stage => { const last = c.end || c.start; if (c.kind !== "event" || !last || !today || last >= today) return c.kind; return c.news === "cancelled" ? "concept" : c.news === "postponed" ? "event" : "past"; };
export type Listed = { id: string; scope: Scope; n: number; c: EventContent; stage: Stage };
export function listed(s: Website, today: string): Listed[] {
  return s.events.flatMap((d) => { const c = published(d); return c ? [{ id: d.id, scope: d.scope, n: d.live!, c, stage: stageOf(c, today) }] : []; })
    .sort((a, b) => (a.c.start ?? "9").localeCompare(b.c.start ?? "9"));
}
export const bySlug = (s: Website, slug: string, today: string) => listed(s, today).find((e) => e.c.slug === slug);
export const articles = (s: Website) => s.posts.flatMap((d) => { const c = published(d); return c ? [{ id: d.id, c, at: d.releases[0].at }] : []; }).sort((a, b) => b.at.localeCompare(a.at));
/** Checked recordings of past events that have a public page. */
export const playlist = (s: Website, today: string) => s.recordings.flatMap((r) => { const e = r.verified && listed(s, today).find((x) => x.id === r.eventId && x.stage === "past"); return e ? [{ ...r, event: e.c.name }] : []; });

export const longDate = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const dateLine = (c: EventContent) => (c.kind === "event" && c.news === "postponed" ? "Postponed, new date to be announced" : !c.start ? c.when || "Date to be announced" : c.end && c.end !== c.start ? `${longDate(c.start)} to ${longDate(c.end)}` : longDate(c.start));
export const placeLine = (c: EventContent) => [c.venue, c.city].filter(Boolean).join(", ") || "Place to be announced";
/** Days, hours and minutes to a real future start, or nothing. `now` is 0 while it is not known. */
export function countdown(c: EventContent, now: number): { days: number; hours: number; minutes: number } | null {
  if (c.kind !== "event" || isOff(c) || !c.start || !now) return null;
  const left = Math.floor((momentOf(`${c.start}T${c.doors || "00:00"}`, c.zone) - now) / 60_000);
  return left > 0 ? { days: Math.floor(left / 1440), hours: Math.floor(left / 60) % 24, minutes: left % 60 } : null;
}
/** The timetable by day. Sets after midnight belong to the night before. */
export function timetableOf(c: EventContent) {
  const timed = c.sets.filter((x) => x.start).toSorted((a, b) => a.start.localeCompare(b.start) || a.stage.localeCompare(b.stage));
  return [...new Set(timed.map((x) => showDay(x.start)))].map((day) => ({ day, sets: timed.filter((x) => showDay(x.start) === day) }));
}
export const lineup = (c: EventContent) => [...new Set(c.sets.map((x) => x.artist))];

/**
 * An answer can hold a fact of the page, like {tickets} or {set:s1}. It is read from the same version, so it cannot be older than the page.
 * Returns the words for visitors, or the name of the first fact that the page does not have.
 */
export function readAnswer(text: string, c: EventContent): { text: string; missing: string } {
  let missing = "";
  const off = isOff(c);
  const out = text.replace(/\{(date|place|doors|tickets|lineup|set:[^{}]+)\}/g, (whole, key: string) => {
    const set = key.startsWith("set:") ? c.sets.find((x) => x.id === key.slice(4)) : undefined;
    const value = key === "date" ? (c.start || off ? dateLine(c) : c.when) : key === "place" ? (c.venue || c.city ? placeLine(c) : "") : key === "lineup" ? lineup(c).join(", ")
      : key === "doors" ? (off ? "not set now" : c.doors)
      : key === "tickets" ? (off || c.kind !== "event" ? "not on sale now" : c.news === "sold-out" ? "sold out" : c.tickets)
      : set ? (off || !set.start ? "not announced yet" : `${set.start.slice(11)}${set.stage ? `, ${set.stage}` : ""}`) : "";
    if (!value) missing ||= key.startsWith("set:") ? "a set that is no longer in the timetable" : key;
    return value || whole;
  });
  return { text: out, missing };
}

/** What the assistant may tell visitors. It reads the same release as the page, so the two can never say different things. */
export function factsOf(e: Listed): Knowledge[] {
  const { c, n } = e;
  const fact = (key: string, title: string, text: string): Knowledge => ({ id: `page-${e.id}-${key}`, scope: e.scope || "company", access: "public", rights: "cleared", owner: "", source: `Public page of ${c.name}`, reviewBy: null, title, text, version: n, released: { title, text, version: n } });
  const over = e.stage !== "event";
  if (isOff(c)) {
    const text = c.news === "cancelled" ? `${c.name} is cancelled.` : `${c.name} is postponed. The new date is not announced yet.`;
    return [fact("date", "Date, time, place, doors, lineup, artists and who is playing", text), fact("tickets", "Buy tickets", `${text} There are no tickets on sale.`), ...c.faq.map((f) => fact(`faq-${f.id}`, f.q, readAnswer(f.a, c).text))];
  }
  return [
    ...c.sets.map((x) => fact(`set-${x.id}`, `Set time of ${x.artist}`, x.start ? `${x.artist} plays at ${x.start.slice(11)}${x.stage ? `, ${x.stage}` : ""}, on the night of ${longDate(showDay(x.start))}.` : `${x.artist} plays at ${c.name}. The set time is not public yet.`)),
    fact("date", "Date, time and place", `${c.name}: ${dateLine(c)}. ${placeLine(c)}.${c.doors ? ` Doors open at ${c.doors}.` : ""}`),
    fact("tickets", "Buy tickets", e.stage === "concept" ? `${c.name} did not open.` : over ? `${c.name} is over.` : c.news === "sold-out" ? `${c.name} is sold out.` : c.tickets ? `Buy tickets for ${c.name} here: ${c.tickets}` : `There are no tickets for ${c.name} on sale yet.`),
    ...(c.sets.length ? [fact("lineup", "Lineup, artists and who is playing", `${lineup(c).join(", ")}.`)] : over ? [] : [fact("lineup", "Lineup, artists and who is playing", `The lineup of ${c.name} is not announced yet.`)]),
    ...(c.access ? [fact("access", "Access and entrance", c.access)] : []),
    ...c.faq.map((f) => fact(`faq-${f.id}`, f.q, readAnswer(f.a, c).text)),
  ];
}
/** Facts of every event that the portal runs, for staff who try the assistant. */
export const siteFacts = (s: Website, today: string) => listed(s, today).filter((e) => e.scope).flatMap(factsOf);

/* ---------- Checks before a release ---------- */

/** Names an artist who is not public anywhere yet. An artist who is announced for one event may still be a secret at another. */
export function hidden(text: string, scope: Scope, { names, today }: Pick<Around, "names" | "today">): string {
  const own = secretIn(text, scope, names, today);
  if (own) return own;
  const open = names.bookings.filter((b) => typeof announcement(b, names.cases, today) !== "string");
  return [...new Set(names.bookings.map((b) => b.scope))].filter((x) => x !== scope).map((x) => secretIn(text, x, { ...names, bookings: names.bookings.filter((b) => !open.some((o) => same(o.artist, b.artist))) }, today)).find(Boolean) ?? "";
}
const words = (value: unknown): string => (typeof value === "string" ? value : Array.isArray(value) ? value.map(words).join(" ") : value && typeof value === "object" ? Object.values(value).map(words).join(" ") : "");
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Everything that stops these words and pictures from being public today. */
export function problemOf(s: Website, list: List, d: AnyDoc, content: Content, a: Around): string {
  const pictures: [string, Ref | null, string][] = [["The picture", content.picture, "image"], ...("film" in content ? [["The film", content.film, "video"] as [string, Ref | null, string]] : [])];
  if (list === "pages") { const c = content as PageContent; if (!c.title.trim()) return "Enter a title."; if (d.id === "site" && (c.menu.length !== MENU.length || c.menu.some((x) => !x.trim()))) return "Every page in the menu needs a name."; }
  if (list !== "pages") {
    const c = content as EventContent | PostContent;
    if (!SLUG.test(c.slug)) return "The address may have small letters, numbers and single hyphens.";
    if (docs(s, list).some((x) => x.id !== d.id && [x.draft, published(x)].some((y) => (y as EventContent | null)?.slug === c.slug))) return `Another page already has the address ${c.slug}.`;
  }
  if (list === "events") {
    const c = content as EventContent;
    if (!c.name.trim()) return "Enter the public name.";
    const season = s.seasons.find((x) => x.n === c.season);
    if (!season) return "Choose a season.";
    if (isReal(d) && !isUuid(season.by)) return `Season ${c.season} is only a sample. Give it its title in Archive first.`;
    if (!c.summary.trim()) return "Write a short summary.";
    if (c.end && (!c.start || c.end < c.start)) return "The last day is before the first day.";
    if (c.doors && !c.start) return "Enter the date before the time when the doors open.";
    if (!c.start && c.sets.some((x) => x.start)) return "Enter the date before the set times.";
    if (c.tickets && !safeLink(c.tickets)) return "Paste a full ticket link that starts with https://";
    if (c.sets.some((x) => !x.artist.trim() || (x.end && x.end <= x.start))) return "Every set needs an artist, and an end after its start.";
    if (c.faq.some((f) => !f.q.trim() || !f.a.trim())) return "Every question needs an answer.";
    const unknown = c.faq.map((f) => ({ f, missing: readAnswer(f.a, c).missing })).find((x) => x.missing);
    if (unknown) return `The answer to “${unknown.f.q}” needs a fact that this page does not have: ${unknown.missing}.`;
  }
  if (list === "posts") {
    const release = a.press.releases.find((r) => r.id === (d as Post).pressId);
    if (!release) return "The text is no longer in the PR workspace.";
    if (release.correction) return `${release.correction}. Issue a corrected version in the PR workspace first.`;
    if (release.embargo && a.today && release.embargo > a.today) return `Not before ${formatDate(release.embargo)} ${release.embargo.slice(0, 4)}.`;
  }
  for (const [label, ref] of pictures) {
    if (!ref) continue;
    const file = a.media.assets.find((x) => x.id === ref.assetId);
    if (file && file.scope !== "company" && file.scope !== d.scope) return `${label} belongs to another event.`;
    const bad = problemWith(a.media, ref, "Website", a.today);
    if (bad) return `${label}: ${bad}`;
  }
  if (content.picture && !content.alt.trim()) return "Describe the picture for people who cannot see it.";
  return hidden(words(content), d.scope, a);
}

/* ---------- Drafts and releases ---------- */

/** Shared with others, or on the way there. Everything else is a sample in this browser. */
export const isReal = (d: { id: string }) => isSignedIn() && isSharedId(d.id);
/** Somebody who is signed in writes the first draft of a shared page: the sample versions are not its history. */
function begun(d: AnyDoc, act: Act): AnyDoc {
  if (!isSignedIn() || !PAGES.some(([id]) => id === d.id) || isUuid(d.log[0]?.by)) return d;
  return { ...d, ownerId: act.by, releases: [], live: null, log: [] };
}
const isForOthers = (d: { id: string }) => isReal(d) || (isSignedIn() && PAGES.some(([id]) => id === d.id));
/** The sample picture that a page started with stays behind when the page becomes a real one. */
export function withoutSamples<C extends Content>(d: { id: string; draft?: Content }, c: C): C {
  const first = (r: Ref | null | undefined, was: Ref | null | undefined) => isForOthers(d) && !!r && !isSharedId(r.assetId) && (!d.draft || r.assetId === was?.assetId);
  return { ...c, ...(first(c.picture, d.draft?.picture) ? { picture: null, alt: "" } : {}), ...("film" in c && first(c.film, d.draft && "film" in d.draft ? d.draft.film : null) ? { film: null } : {}) };
}
/** A page that others see shows only files that others have. */
const onlyHere = (d: { id: string }, c: Content) => isForOthers(d) && [c.picture, "film" in c ? c.film : null].some((r) => r && !isSharedId(r.assetId));
export const SAMPLE_PICTURE = "This picture or film is only a sample in this browser. Choose one that is really in the Media Library, or remove it.";

const put = (s: Website, list: List, d: AnyDoc, act: Act, text: string): Website => ({ ...s, [list]: swap(docs(s, list), { ...d, log: [...d.log, { text, ...act }] }) });
/** The files a page shows are fixed at the release, so a newer version of a file never changes a public page by itself. */
const fixed = <C extends Content>(content: C, m: Media): C => {
  const fix = (r: Ref | null) => r && { assetId: r.assetId, pin: versionOf(m, r)?.n ?? r.pin };
  return { ...content, picture: fix(content.picture), ...("film" in content ? { film: fix(content.film) } : {}) };
};
export const isChanged = (d: AnyDoc, m: Media) => !equal(fixed(d.draft, m), published(d));
export const LABELS: Record<string, string> = { kicker: "Line above the title", title: "Title", text: "Text", picture: "Picture", alt: "Picture description", film: "Film", menu: "Menu", name: "Name", slug: "Address", season: "Season", kind: "Kind", news: "Sold out, postponed or cancelled", summary: "Summary", start: "First day", end: "Last day", when: "Month", doors: "Doors", zone: "Time zone", city: "City", venue: "Venue", tickets: "Ticket link", access: "Access", sets: "Lineup and times", faq: "Questions", issue: "Version of the text", author: "Author" };
export function changesOf(d: AnyDoc, m: Media): string[] {
  const now = published(d) as Record<string, unknown> | null;
  const next = fixed(d.draft, m) as unknown as Record<string, unknown>;
  return now ? Object.keys(LABELS).filter((k) => (k in next || k in now) && !equal(now[k], next[k])).map((k) => LABELS[k]) : [];
}
const trimmed = <T>(value: T): T => (typeof value === "string" ? value.trim() : Array.isArray(value) ? value.map(trimmed) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trimmed(v)])) : value) as T;
/** A draft may be unfinished. Only an address that people may already know cannot change. */
export function saveDraft(s: Website, list: List, id: string, content: Content, act: Act): R {
  const d = docOf(s, list, id)!;
  const next = withoutSamples(d, trimmed(content));
  if (onlyHere(d, next)) return SAMPLE_PICTURE;
  if (list === "events" && !(next as EventContent).name) return "Enter the public name.";
  if ("slug" in next && d.releases.length && next.slug !== (d.draft as EventContent).slug) return "People may already use this address, so it cannot change.";
  return equal(next, d.draft) ? s : put(s, list, { ...begun(d, act), draft: next }, act, "Changed the draft");
}
/** A sample page is not in the way of the real one. */
export const hasPage = (s: Website, scope: Scope) => !!scope && s.events.some((d) => d.scope === scope && (!isSignedIn() || isReal(d)));
export function addEvent(s: Website, scope: Scope, content: EventContent, ownerId: string, act: Act): R {
  const c = trimmed({ ...content, slug: content.slug.trim() || slugOf(content.name) });
  if (!c.name) return "Enter the public name.";
  if (hasPage(s, scope)) return "This event already has a page.";
  const id = nextId("e", s.events);
  if (onlyHere({ id }, c)) return SAMPLE_PICTURE;
  return put(s, "events", { id, scope, ownerId, draft: c, releases: [], live: null, log: [] }, act, "Set up the page");
}
export function publish(s: Website, list: List, id: string, note: string, a: Around, act: Act): R {
  const d = docOf(s, list, id)!;
  const content = fixed(d.draft, a.media);
  if (d.live && !isChanged(d, a.media)) return `Nothing changed since version ${d.live}.`;
  const bad = problemOf(s, list, d, content, a);
  if (bad) return bad;
  if (d.releases.length && !note.trim()) return "Write what changed.";
  const n = d.releases.length + 1;
  return put(s, list, { ...d, draft: content, live: n, releases: [...d.releases, { n, content, note: note.trim() || "First version", restored: null, ...act }] }, act, `Published version ${n}`);
}
/** Puts an old release back as a new one, so the history stays whole. The draft keeps what people are working on. */
export function restore(s: Website, list: List, id: string, old: number, a: Around, act: Act): R {
  const d = docOf(s, list, id)!;
  const from = d.releases.find((r) => r.n === old);
  if (!from) return "There is no such version.";
  if (d.live === old) return `Version ${old} is public now.`;
  const bad = problemOf(s, list, d, from.content, a);
  if (bad) return `Version ${old} cannot come back. ${bad}`;
  const n = d.releases.length + 1;
  return put(s, list, { ...d, live: n, releases: [...d.releases, { n, content: from.content, note: `Version ${old} again`, restored: old, ...act }] }, act, `Put version ${old} back as version ${n}`);
}
export function takeOffline(s: Website, list: List, id: string, reason: string, act: Act): R {
  const d = docOf(s, list, id)!;
  if (list === "pages") return "The website always needs this page.";
  if (!d.live) return "This page is not public.";
  return reason.trim() ? put(s, list, { ...d, live: null }, act, `Taken offline: ${reason.trim()}`) : "Write why.";
}
export const setOwner = (s: Website, list: List, id: string, ownerId: string): Website => ({ ...s, [list]: docs(s, list).map((d) => (d.id === id ? { ...d, ownerId } : d)) });

/* ---------- What the page takes from the rest of the portal ---------- */

export const fromEpisode = (e: Episode, season: number): EventContent => ({ ...emptyEvent(season), name: e.name, slug: slugOf(e.name), start: e.date, zone: e.timeZone, city: e.city, venue: e.venue });
/** The released timetable, without artists who are not public yet. */
export function publicSets(p: Production, scope: Scope, a: Pick<Around, "names" | "today">): { n: number; sets: SetTime[]; doors: string; held: string[] } {
  const last = lastRelease(p, scope);
  const held: string[] = [];
  const sets = (last?.items ?? []).filter((x) => x.kind === "set").flatMap((x): SetTime[] => {
    const b = a.names.bookings.find((y) => y.id === x.bookingId);
    const why = b ? announcement(b, a.names.cases, a.today) : "The booking is gone.";
    if (typeof why === "string") { held.push(`${x.title}: ${why}`); return []; }
    return [{ id: x.id, artist: x.title, stage: x.stage, start: x.start, end: x.end }];
  });
  return { n: last?.n ?? 0, sets, doors: last?.items.find((x) => x.kind === "doors")?.start.slice(11) ?? "", held };
}
export function takeSets(s: Website, id: string, p: Production, a: Pick<Around, "names" | "today">, act: Act): R {
  const d = s.events.find((x) => x.id === id)!;
  const next = publicSets(p, d.scope, a);
  if (!next.n) return "No timetable is released for this event yet.";
  return put(s, "events", { ...d, draft: { ...d.draft, sets: next.sets, doors: d.draft.start ? next.doors : d.draft.doors, from: next.n } }, act, `Took timetable version ${next.n}`);
}
/** Date, place and time zone from Setup into the draft. The name stays, because the public one may differ on purpose. */
export function takeDetails(s: Website, id: string, e: Episode, act: Act): R {
  const d = s.events.find((x) => x.id === id)!, c = d.draft;
  const days = c.start && c.end ? Math.round((Date.parse(c.end) - Date.parse(c.start)) / 86_400_000) : 0;
  const moved = !!e.date && e.date !== c.start;
  const next: EventContent = { ...c, venue: e.venue || c.venue, city: e.city || c.city, zone: e.timeZone || c.zone, ...(moved ? { start: e.date, end: c.end ? addDays(e.date!, days) : c.end, news: c.news === "postponed" ? undefined : c.news } : {}) };
  return equal(next, c) ? "The draft already has the details from Setup." : put(s, "events", { ...d, draft: next }, act, "Took the details from Setup");
}
/** Where the public page and the portal say different things. */
export function drift(d: Doc<EventContent>, e: Episode | undefined, p: Production, a: Pick<Around, "names" | "today">): string[] {
  const c = published(d);
  if (!c || !e || c.kind !== "event") return [];
  const sets = publicSets(p, d.scope, a);
  const differs = (label: string, ours: string | null, theirs: string) => (ours && ours !== theirs ? [`${label}: ${ours} in Setup, ${theirs || "nothing"} on the page`] : []);
  return [
    ...(e.date && e.date !== c.start ? [`Date: ${longDate(e.date)} in Setup, ${dateLine(c)} on the page`] : []),
    ...differs("Venue", e.venue, c.venue), ...differs("City", e.city, c.city),
    ...(sets.n && !equal(sets.sets, c.sets) ? [`Lineup and times: timetable version ${sets.n} is not on the page`] : []),
  ];
}

/* ---------- Articles ---------- */

const issueOf = (press: Press, id: string) => press.releases.find((r) => r.id === id)?.issues.at(-1);
/** Issued blog texts that are not on the website yet. */
export const freeTexts = (s: Website, press: Press) => press.releases.filter((r) => r.kind === "blog" && r.issues.length && !s.posts.some((p) => p.pressId === r.id));
export function addPost(s: Website, press: Press, pressId: string, act: Act): R {
  const r = freeTexts(s, press).find((x) => x.id === pressId);
  if (!r) return "Choose an issued blog text.";
  const last = r.issues.at(-1)!;
  return put(s, "posts", { id: nextId("p", s.posts), pressId, scope: r.scope, ownerId: r.ownerId, draft: { slug: slugOf(last.title), title: last.title, text: last.text, summary: "", picture: null, alt: "", issue: last.n }, releases: [], live: null, log: [] } as Post, act, "Added to the website");
}
/** The words are written, checked and approved in the PR workspace. Here they are only taken over. */
export function takeText(s: Website, press: Press, id: string, act: Act): R {
  const d = s.posts.find((x) => x.id === id)!;
  const last = issueOf(press, d.pressId);
  if (!last || last.n === d.draft.issue) return "This is already the newest text.";
  return put(s, "posts", { ...d, draft: { ...d.draft, title: last.title, text: last.text, issue: last.n } }, act, `Took version ${last.n} of the text`);
}
export const newerText = (d: Post, press: Press) => { const last = issueOf(press, d.pressId); return last && last.n > d.draft.issue ? last.n : 0; };

/* ---------- Seasons and recordings ---------- */

export function saveSeason(s: Website, n: number | null, title: string, act?: Act): R {
  if (!n || !Number.isInteger(n) || n < 1) return "Enter the number of the season.";
  if (!title.trim()) return "Enter a title.";
  const rest = s.seasons.filter((x) => x.n !== n);
  return { ...s, seasons: [...rest, { n, title: title.trim(), ...(isSignedIn() ? act : {}) }].sort((a, b) => b.n - a.n) };
}
export const planPost = (s: Website, id: string, plannedAt: string | null): Website => ({ ...s, posts: s.posts.map((d) => (d.id === id ? { ...d, plannedAt } : d)) });
export function addRecording(s: Website, input: Pick<Recording, "eventId" | "artist" | "link" | "ownerId">, today: string): R { return saveRecording(s, "", input, today); }
/** Another film, artist or event has to be checked again. Another person who checks it changes nothing else. */
export function saveRecording(s: Website, id: string, input: Pick<Recording, "eventId" | "artist" | "link" | "ownerId">, today: string): R {
  const d = s.events.find((x) => x.id === input.eventId);
  const link = safeLink(input.link);
  if (!d) return "Choose the event.";
  if (stageOf(d.draft, today) !== "past") return "Only a past event has recordings.";
  if (!input.artist.trim()) return "Enter who plays.";
  if (!link) return "Paste a full link that starts with https://";
  if (s.recordings.some((r) => r.id !== id && r.link === link)) return "This recording is already in the list.";
  const old = s.recordings.find((r) => r.id === id);
  const next = { eventId: input.eventId, artist: input.artist.trim(), link, ownerId: input.ownerId };
  const same2 = !!old && old.eventId === next.eventId && old.artist === next.artist && old.link === next.link;
  return { ...s, recordings: swap(s.recordings, { ...next, id: id || nextId("r", s.recordings), verified: same2 ? old.verified : null }) };
}
export const checkRecording = (s: Website, id: string, act: Act): Website => ({ ...s, recordings: s.recordings.map((r) => (r.id === id ? { ...r, verified: act } : r)) });
export const removeRecording = (s: Website, id: string): Website => ({ ...s, recordings: s.recordings.filter((r) => r.id !== id) });

/** Public content only, for whoever moves it to another system. */
export const catalogue = (s: Website, today: string) => JSON.stringify({ seasons: s.seasons, pages: Object.fromEntries(s.pages.map((d) => [d.id, published(d)])), events: listed(s, today).map(({ c, n, stage }) => ({ version: n, stage, ...c, faq: c.faq.map((f) => ({ ...f, a: readAnswer(f.a, c).text })) })), articles: articles(s).map(({ c, at }) => ({ published: at, ...c })), recordings: playlist(s, today).map(({ artist, link, event }) => ({ artist, link, event })) }, null, 2);

/* ---------- Next steps ---------- */

export type WebsiteStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; href: string; right: "edit" | "approve" };
export function websiteSteps(s: Website, a: Around, p: Production, episodes: Episode[]): WebsiteStep[] {
  if (!a.today) return [];
  const step = (list: List, d: AnyDoc, text: string, title: string): WebsiteStep => ({ id: `web ${list} ${d.id}`, text, title: `${nameOf(list, d)}: ${title}`, scope: d.scope || "company", ownerId: d.ownerId, href: `/website-cms?view=${list === "events" && stageOf(d.draft as EventContent, a.today) !== "event" ? "archive" : list}&open=${d.id}`, right: "edit" });
  return [
    ...(["pages", "events", "posts"] as const).flatMap((list) => docs(s, list).flatMap((d) => {
      const live = published(d);
      if (!live) return [];
      const bad = problemOf(s, list, d, live, a);
      if (bad) return [step(list, d, "A public page needs you now", bad)];
      const old = list === "events" ? drift(d as Doc<EventContent>, episodes.find((e) => e.id === d.scope), p, a) : [];
      if (old.length) return [step(list, d, "A public page is out of date", old[0])];
      return list === "posts" && newerText(d as Post, a.press) ? [step(list, d, "A public page is out of date", "the PR workspace has a newer text")] : [];
    })),
    ...s.posts.filter((d) => d.plannedAt && d.plannedAt <= a.today && !d.releases.length).map((d): WebsiteStep => ({ ...step("posts", d, "Publish a planned article", `planned for ${formatDate(d.plannedAt!)}`), id: `web plan ${d.id}`, right: "approve" })),
    ...s.recordings.filter((r) => !r.verified).map((r): WebsiteStep => ({ id: `web recording ${r.id}`, text: "Check a recording", title: r.artist, scope: "company", ownerId: r.ownerId, href: "/website-cms?view=archive", right: "approve" })),
  ];
}
