/**
 * Marketing: the journey map, campaigns, and every place where a campaign appears.
 * A post, an ad, a promoter link and a poster are all placements, so the calendar, the results and the credit read one record.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import { announcement, type Booking } from "./artists";
import type { Act, Case } from "./cases";
import { momentOf } from "./hiring";
import { assetById, problemWith, versionOf, type Media, type Ref } from "./media";
import type { Account } from "./marketing-more";
import { isSignedIn } from "./me";
import { nextId } from "./numbering";
import { isUuid } from "./shared-work";
import { formatDate, safeLink, type Scope } from "./work";

export type Stage = { id: string; scope: Scope; name: string; goal: string; friction: string; proof: "guess" | "checked"; feeling: number | null; ownerId: string; /** Where it stands on the map, once somebody moved it. */ order?: number };
export type Touchpoint = { id: string; stageId: string; title: string; channel: string; ownerId: string; link: string; /** What visitors told us or data showed here, and the tasks that should make it better. */ friction?: string; proof?: "guess" | "checked"; evidence?: string; workIds?: string[]; journeyId?: string; order?: number };
/** `tag` is made once from the name and never changes, so old links keep their meaning. */
export type Campaign = { id: string; scope: Scope; name: string; tag: string; market: string; objective: string; hypothesis: string; audience: string; ownerId: string; from: string | null; to: string | null; ceiling: number | null; fee: number | null; currency: string };
/** Addresses that belong to one event. A link may only lead to a page of its own event. */
export type EventPage = { id: string; scope: Scope; url: string };
export const KINDS = [{ id: "post", label: "Post", medium: "social" }, { id: "ad", label: "Ad", medium: "paid" }, { id: "partner", label: "Promoter or creator link", medium: "partner" }, { id: "print", label: "Poster or QR code", medium: "print" }] as const;
export type Kind = (typeof KINDS)[number]["id"];
export const kindLabel = (k: Kind) => KINDS.find((x) => x.id === k)!.label;
export const CHANNELS = ["Instagram", "TikTok", "Facebook", "YouTube", "Google", "Website", "Email", "Print", "Other"];
/** What the permission of the file has to include. */
export const useFor = (p: Pick<Placement, "kind" | "channel">) => (p.kind === "ad" ? "Paid ads" : p.kind === "print" || p.channel === "Print" ? "Print" : ["Website", "Email"].includes(p.channel) ? "Website" : "Social media");
export type Tags = { link: string; source: string; medium: string; campaign: string; content: string };
export type PlacementState = "draft" | "scheduled" | "paused" | "unsure" | "failed" | "live";
export const STATE: Record<PlacementState, [label: string, colour: string]> = { draft: ["Draft", ""], scheduled: ["Scheduled", "in-progress"], paused: ["Paused", ""], unsure: ["Check if it is out", "blocked"], failed: ["Not published", "blocked"], live: ["Out", "done"] };
export type Placement = {
  id: string; scope: Scope; campaignId: string; kind: Kind; title: string; channel: string; account: string; ref: Ref | null; caption: string; alt: string; landing: string;
  /** For promoter links. */
  promoterId: string; code: string;
  /** Local time of the event, such as 2027-01-20T18:00. */
  when: string | null; zone: string; tags: Tags | null; state: PlacementState; result: null | ({ link: string; outAt: string } & Act); adIds: string[]; variantOf: string; log: ({ text: string } & Act)[];
};
/** Null means the report did not say. Zero means the report said zero. */
export type AdDay = { scope: Scope; placementId: string; /** The ad number, or the placement when the report covers all of it. */ ref: string; day: string; spend: number | null; seen: number | null; clicks: number | null; results: number | null; currency: string };
export type Import = { id: string; scope: Scope; source: string; what: "ads" | "touches" | "tiers"; rows: number; lastDay: string } & Act;
export type Decision = { id: string; scope: Scope; placementId: string; choice: string; reason: string; next: string; ownerId: string; due: string | null; figures: string } & Act;
/** One known step of a buyer before an order. `at` is a day, or a day with a time. */
export type Touch = { id: string; scope: Scope; order: string; placementId: string; at: string; via: "link" | "code"; fixes: ({ from: string; to: string; reason: string } & Act)[] };
export type ModelId = "first" | "last" | "even";
export type Model = { scope: Scope; n: number; id: ModelId; days: number } & Act;
export type PromoDeal = { n: number; agreement: string; revision: string; rate: number; from: string; to: string | null; rules?: RateRule[] } & Act;
/** Another rate for one code, one ticket type, or one type sold with one code. Empty means any. */
export type RateRule = { code: string; tierId: string; rate: number };
export type Promoter = { id: string; scope: Scope; name: string; kind: string; email: string; deals: PromoDeal[]; approved: ({ currency: string; amount: number } & Act)[] };
export type Ruling = { /** Only when it is shared. */ id?: string; scope: Scope; order: string; promoterId: string; reason: string } & Act;
export type Tier = { id: string; scope: Scope; name: string; type: string; allocation: number; from: string | null; to: string | null };
export type Count = { tierId: string; paid: number; free: number; held: number; voided: number; refunded: number };
export type Snapshot = { id?: string; scope: Scope; source: string; counts: Count[] } & Act;
export type Marketing = { stages: Stage[]; touchpoints: Touchpoint[]; campaigns: Campaign[]; pages: EventPage[]; placements: Placement[]; ads: AdDay[]; imports: Import[]; decisions: Decision[]; touches: Touch[]; models: Model[]; promoters: Promoter[]; rulings: Ruling[]; tiers: Tier[]; snapshots: Snapshot[]; /** Newer than the first saved marketing, so it may be missing. */ accounts?: Account[] };
export const EMPTY_MARKETING: Marketing = { stages: [], touchpoints: [], campaigns: [], pages: [], placements: [], ads: [], imports: [], decisions: [], touches: [], models: [], promoters: [], rulings: [], tiers: [], snapshots: [] };
export type R = Marketing | string;

export const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
/** For the parts of one record. */
export const nextPart = (letter: string, list: { id: string }[]) => `${letter}${Math.max(0, ...list.map((x) => Number(x.id.slice(letter.length)))) + 1}`;
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const FULL_LINK = "Paste a full link that starts with https://";

/* ---------- Journey map ---------- */

export const USUAL_STAGES = ["Discover", "Consider", "Book", "Arrive", "Attend", "Return"];
export const FEELINGS = [{ id: "5", label: "Very good" }, { id: "4", label: "Good" }, { id: "3", label: "Neutral" }, { id: "2", label: "Bad" }, { id: "1", label: "Very bad" }];
export const stagesOf = (s: Marketing, scope: Scope) => s.stages.filter((x) => x.scope === scope);
export const emptyStage = (scope: Scope): Stage => ({ id: "", scope, name: "", goal: "", friction: "", proof: "guess", feeling: null, ownerId: "" });
export function startMap(s: Marketing, scope: Scope): R {
  if (stagesOf(s, scope).length) return "The map already has stages.";
  return USUAL_STAGES.reduce((x, name) => ({ ...x, stages: [...x.stages, { ...emptyStage(scope), id: nextId("g", x.stages), name }] }), s);
}
export function saveStage(s: Marketing, input: Stage): R {
  if (!input.name.trim()) return "Enter a name.";
  if (stagesOf(s, input.scope).some((x) => x.id !== input.id && same(x.name, input.name))) return `${input.name.trim()} is already on the map.`;
  return { ...s, stages: swap(s.stages, { ...input, name: input.name.trim(), id: input.id || nextId("g", s.stages) }) };
}
export function removeStage(s: Marketing, id: string): R {
  return s.touchpoints.some((t) => t.stageId === id) ? "Move or remove its touchpoints first." : { ...s, stages: s.stages.filter((x) => x.id !== id) };
}
const shift = <T extends { id: string; order?: number }>(list: T[], id: string, step: 1 | -1, mine: (x: T) => boolean): T[] => {
  const own = list.filter(mine);
  const other = own[own.findIndex((x) => x.id === id) + step];
  const me = list.find((x) => x.id === id)!;
  if (!other) return list;
  const next = list.map((x) => (x === me ? other : x === other ? me : x));
  // Others get these records one by one, so each one has to know its place.
  let place = 0;
  return isSignedIn() ? next.map((x) => (mine(x) && x.order !== place++ ? { ...x, order: place - 1 } : x)) : next;
};
export const moveStage = (s: Marketing, id: string, step: 1 | -1): Marketing => { const me = s.stages.find((x) => x.id === id)!; return { ...s, stages: shift(s.stages, id, step, (x) => x.scope === me.scope) }; };
export const moveTouchpoint = (s: Marketing, id: string, step: 1 | -1): Marketing => { const me = s.touchpoints.find((x) => x.id === id)!; return { ...s, touchpoints: shift(s.touchpoints, id, step, (x) => x.stageId === me.stageId) }; };
export function saveTouchpoint(s: Marketing, input: Touchpoint): R {
  if (!input.title.trim()) return "Enter what the visitor does here.";
  const link = input.link.trim() ? safeLink(input.link) : "";
  if (link === null) return FULL_LINK;
  if (input.friction?.trim() && input.proof === "checked" && !input.evidence?.trim()) return "Write what shows it, or call it our guess.";
  return { ...s, touchpoints: swap(s.touchpoints, { ...input, title: input.title.trim(), link, id: input.id || nextId("t", s.touchpoints) }) };
}
export const linkWork = (s: Marketing, id: string, workId: string): Marketing => ({ ...s, touchpoints: s.touchpoints.map((x) => (x.id === id ? { ...x, workIds: [...(x.workIds ?? []), workId] } : x)) });
export const removeTouchpoint = (s: Marketing, id: string): Marketing => ({ ...s, touchpoints: s.touchpoints.filter((x) => x.id !== id) });

/* ---------- Campaigns and event pages ---------- */

const slug = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const emptyCampaign = (scope: Scope, ownerId: string): Campaign => ({ id: "", scope, name: "", tag: "", market: "", objective: "", hypothesis: "", audience: "", ownerId, from: null, to: null, ceiling: null, fee: null, currency: "EUR" });
export function saveCampaign(s: Marketing, input: Campaign): R {
  if (!input.name.trim()) return "Enter a name.";
  if (!input.objective.trim()) return "Write what the campaign should achieve.";
  if (!input.ownerId) return "Choose who is responsible.";
  if (input.from && input.to && input.to < input.from) return "The last day is before the first day.";
  if ([input.ceiling, input.fee].some((n) => n !== null && !(n >= 0))) return "Amounts cannot be below zero.";
  const id = input.id || nextId("c", s.campaigns);
  const old = s.campaigns.find((c) => c.id === id);
  return { ...s, campaigns: swap(s.campaigns, { ...input, id, name: input.name.trim(), tag: old?.tag ?? `${slug(input.name) || "campaign"}-${id}` }) };
}
export const campaignOf = (s: Marketing, id: string) => s.campaigns.find((c) => c.id === id);
export const placementOf = (s: Marketing, id: string) => s.placements.find((p) => p.id === id);
const address = (url: string) => { const u = new URL(url); return `${u.hostname.replace(/^www\./, "")}${u.pathname}`.replace(/\/$/, "").toLowerCase(); };
const under = (link: string, page: string) => address(link) === address(page) || address(link).startsWith(`${address(page)}/`);
export function savePage(s: Marketing, scope: Scope, url: string): R {
  const link = safeLink(url);
  if (!link) return FULL_LINK;
  if (s.pages.some((p) => under(link, p.url) || under(p.url, link))) return "This address already belongs to an event.";
  return { ...s, pages: [...s.pages, { id: nextId("w", s.pages), scope, url: link }] };
}
export function removePage(s: Marketing, id: string): R {
  const page = s.pages.find((p) => p.id === id)!;
  return s.placements.some((p) => p.tags && p.scope === page.scope && under(p.landing, page.url)) ? "Issued links lead to this page." : { ...s, pages: s.pages.filter((p) => p.id !== id) };
}
export function landingProblem(s: Marketing, scope: Scope, url: string): string {
  const link = safeLink(url);
  if (!link) return FULL_LINK;
  const page = s.pages.find((p) => under(link, p.url));
  if (!page) return "This address is not a page of the event. Add it under Event pages first.";
  return page.scope === scope ? "" : "This page belongs to another event.";
}

/* ---------- Placements ---------- */

export const emptyPlacement = (scope: Scope, zone: string, kind: Kind, campaignId = ""): Placement => ({ id: "", scope, campaignId, kind, title: "", channel: kind === "print" ? "Print" : "Instagram", account: "", ref: null, caption: "", alt: "", landing: "", promoterId: "", code: "", when: null, zone, tags: null, state: "draft", result: null, adIds: [], variantOf: "", log: [] });
const put = (s: Marketing, p: Placement, act: Act, text: string): Marketing => ({ ...s, placements: swap(s.placements, { ...p, log: [...p.log, { text, ...act }] }) });
/** After the link is issued, only the title and the ad numbers may change. Everything else needs a new variant. */
export function savePlacement(s: Marketing, input: Placement, act: Act): R {
  if (!input.title.trim()) return "Enter a title.";
  const old = s.placements.find((p) => p.id === input.id);
  const adIds = [...new Set(input.adIds.map((x) => x.trim()).filter(Boolean))];
  if (old?.tags) return put(s, { ...old, title: input.title.trim(), adIds }, act, old.title === input.title.trim() ? "Changed the ad numbers" : `Renamed from ${old.title}`);
  const campaign = campaignOf(s, input.campaignId);
  if (!campaign || campaign.scope !== input.scope) return "Choose a campaign of this event.";
  if (input.kind === "partner" && s.promoters.find((x) => x.id === input.promoterId)?.scope !== input.scope) return "Choose the promoter.";
  const code = input.kind === "partner" ? input.code.trim().toUpperCase() : "";
  if (code && s.placements.some((p) => p.id !== input.id && p.scope === input.scope && p.code === code)) return `The code ${code} is already used.`;
  const landing = input.landing.trim() ? safeLink(input.landing) : "";
  if (landing === null) return FULL_LINK;
  return put(s, { ...input, id: input.id || nextId("p", s.placements), title: input.title.trim(), account: input.account.trim(), caption: input.caption.trim(), alt: input.alt.trim(), promoterId: input.kind === "partner" ? input.promoterId : "", landing, code, adIds, state: old?.state ?? "draft", tags: null, result: null, log: old?.log ?? [] }, act, old ? "Changed" : "Added");
}
/** The same work in a new revision. The first one keeps its link, its version and its results. */
export function newVariant(s: Marketing, m: Media, id: string, act: Act): R {
  const p = placementOf(s, id)!;
  const ref = p.ref && { ...p.ref, pin: assetById(m, p.ref.assetId)?.versions.findLast((v) => v.review?.answer === "approved")?.n ?? p.ref.pin };
  return put(s, { ...p, id: nextId("p", s.placements), ref, code: "", when: null, tags: null, state: "draft", result: null, adIds: [], variantOf: id, log: [] }, act, `New variant of ${id}`);
}
export type Names = { bookings: Booking[]; cases: Case[] };
/** An artist who may not be named in public yet, or an empty string. */
export function secretIn(text: string, scope: Scope, names: Names, day: string): string {
  for (const b of names.bookings) {
    if (b.scope !== scope || !b.artist.trim() || !text.toLowerCase().includes(b.artist.trim().toLowerCase())) continue;
    const why = announcement(b, names.cases, day);
    if (typeof why === "string") return `${b.artist} may not be named yet. ${why}`;
  }
  return "";
}
/** Everything that stops a placement on the day it should go out. */
export function placementProblem(s: Marketing, m: Media, p: Placement, names: Names, today: string): string {
  const day = p.when?.slice(0, 10) ?? today;
  const page = landingProblem(s, p.scope, p.landing);
  if (page) return page;
  if (["post", "ad"].includes(p.kind)) {
    if (!p.account.trim()) return "Enter the account.";
    if (!p.ref) return "Choose a file.";
  }
  if (p.ref) {
    const a = assetById(m, p.ref.assetId);
    if (a && a.scope !== "company" && a.scope !== p.scope) return `${a.name} belongs to another event.`;
    const bad = problemWith(m, p.ref, useFor(p), day);
    if (bad) return bad;
    if (["post", "ad"].includes(p.kind) && !p.alt.trim() && a?.kind !== "video") return "Describe the picture for people who cannot see it.";
  }
  return secretIn(`${p.title} ${p.caption}`, p.scope, names, day);
}
export function makeTags(s: Marketing, m: Media, p: Placement): Tags {
  const tags = { source: slug(p.kind === "partner" ? s.promoters.find((x) => x.id === p.promoterId)?.name ?? p.channel : p.channel), medium: KINDS.find((k) => k.id === p.kind)!.medium, campaign: campaignOf(s, p.campaignId)!.tag, content: `${p.id}${p.ref ? `-v${versionOf(m, p.ref)?.n ?? 0}` : ""}` };
  const url = new URL(p.landing);
  for (const [k, v] of Object.entries(tags)) url.searchParams.set(`utm_${k}`, v);
  url.searchParams.set("fon", p.id);
  return { link: url.href, ...tags };
}
const HALF_HOUR = 30 * 60_000;
/** Other posts of the same account within half an hour, in every event. */
export const clashes = (s: Marketing, p: Placement) => (p.when ? s.placements.filter((x) => x.id !== p.id && x.kind === "post" && x.when && ["scheduled", "live"].includes(x.state) && same(x.channel, p.channel) && same(x.account, p.account) && Math.abs(momentOf(x.when, x.zone) - momentOf(p.when!, p.zone)) < HALF_HOUR) : []);
/** Fixes the exact file version and makes the link once. */
const issue = (s: Marketing, m: Media, p: Placement): Placement => { const fixed = p.ref ? { ...p, ref: { ...p.ref, pin: versionOf(m, p.ref)!.n } } : p; return { ...fixed, tags: p.tags ?? makeTags(s, m, fixed) }; };
export function schedule(s: Marketing, m: Media, id: string, when: string, names: Names, now: string, act: Act): R {
  const p = placementOf(s, id)!;
  if (p.kind !== "post") return "Only posts are scheduled.";
  if (p.state === "live") return "This post is already out.";
  if (p.state === "unsure") return "First check if the post is out.";
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when)) return "Choose the day and the time.";
  if (momentOf(when, p.zone) <= Date.parse(now)) return "Choose a time that has not passed.";
  const next = { ...p, when };
  const bad = placementProblem(s, m, next, names, when.slice(0, 10));
  return bad || put(s, { ...issue(s, m, next), state: "scheduled" }, act, `Scheduled for ${formatDate(when.slice(0, 10))} ${when.slice(11)}`);
}
export function pause(s: Marketing, id: string, act: Act): R {
  const p = placementOf(s, id)!;
  return p.state === "scheduled" ? put(s, { ...p, state: "paused" }, act, "Paused") : "Only a scheduled post can be paused.";
}
/** Ads, promoter links and posters have no publishing time here. Their link starts to count when it is issued. */
export function issueLink(s: Marketing, m: Media, id: string, names: Names, today: string, act: Act): R {
  const p = placementOf(s, id)!;
  if (p.kind === "post") return "A post gets its link when it is scheduled.";
  if (p.tags) return "The link was already issued.";
  if (p.kind === "partner" && !dealOn(s.promoters.find((x) => x.id === p.promoterId)!, today)) return "Add a commission agreement that is valid today.";
  const bad = placementProblem(s, m, p, names, today);
  return bad || put(s, { ...issue(s, m, p), state: "live" }, act, "Link issued");
}
export type Outcome = { outcome: "live" | "failed" | "unsure"; link: string; reason: string };
/** People publish by hand and write down what happened. When nobody is sure, nothing may be tried again before somebody looked. */
export function recordOutcome(s: Marketing, id: string, r: Outcome, now: string, act: Act): R {
  const p = placementOf(s, id)!;
  if (p.kind !== "post" || !["scheduled", "unsure"].includes(p.state)) return "Schedule the post first.";
  if (p.state === "scheduled" && momentOf(p.when!, p.zone) > Date.parse(now)) return "The time of this post has not come yet.";
  if (r.outcome === "unsure") return p.state === "unsure" ? "Look at the account and choose if the post is there." : put(s, { ...p, state: "unsure" }, act, "Nobody is sure if it went out");
  if (r.outcome === "failed") return r.reason.trim() ? put(s, { ...p, state: "failed" }, act, `Not published: ${r.reason.trim()}`) : "Write what went wrong.";
  const link = safeLink(r.link);
  if (!link) return FULL_LINK;
  if (s.placements.some((x) => x.id !== id && x.result && address(x.result.link) === address(link))) return "Another post already has this address.";
  return put(s, { ...p, state: "live", result: { link, outAt: act.at, ...act } }, act, "Published by hand");
}

/* ---------- Results of ads and posts ---------- */

const row = (line: string) => line.split(/[,;\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
function table(text: string, need: string[]): { rows: ((c: string) => string)[]; error: string } {
  const lines = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim());
  const head = row(lines[0] ?? "").map((h) => h.toLowerCase());
  const missing = need.filter((c) => !head.includes(c));
  return { error: missing.length ? `Missing columns: ${missing.join(", ")}.` : lines.length < 2 ? "There are no rows." : "", rows: lines.slice(1).map((l) => { const cells = row(l); return (c) => cells[head.indexOf(c)] ?? ""; }) };
}
const isDay = (x: string) => /^\d{4}-\d\d-\d\d$/.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().startsWith(x);
const log = (s: Marketing, i: Omit<Import, "id">): Marketing => ({ ...s, imports: [...s.imports, { ...i, id: nextId("n", s.imports) }] });
export const AD_COLUMNS = ["placement", "date", "spend", "seen", "clicks", "results", "currency"];
/** Reports correct their last days, so a newer figure replaces the older one for the same day. One bad row stops the whole list. */
export function importAds(s: Marketing, scope: Scope, source: string, text: string, today: string, act: Act): R {
  if (!source.trim()) return "Enter where the report comes from.";
  const t = table(text, AD_COLUMNS);
  if (t.error) return `Nothing was added. ${t.error}`;
  const fresh = new Map<string, AdDay>();
  for (const [i, at] of t.rows.entries()) {
    const no = (why: string) => `Nothing was added. Row ${i + 2}: ${why}`;
    const p = s.placements.find((x) => x.scope === scope && x.tags && (x.id === at("placement") || x.adIds.includes(at("placement"))));
    if (!p) return no(`${at("placement") || "the placement"} is not an issued placement of this event.`);
    if (!isDay(at("date"))) return no("write the date as 2027-01-20.");
    if (today && at("date") > today) return no("the day has not come yet.");
    const [spend, seen, clicks, results] = ["spend", "seen", "clicks", "results"].map((c) => (at(c) === "" ? null : Number(at(c))));
    if ([spend, seen, clicks, results].some((n) => n !== null && !(n >= 0))) return no("figures have to be numbers, not below zero.");
    if (!/^[A-Z]{3}$/.test(at("currency"))) return no("write the currency as EUR.");
    const key = `${at("placement")}|${at("date")}`;
    const old = fresh.get(key);
    const add = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : a + b);
    const others = [...fresh.values()].filter((x) => x.placementId === p.id);
    if (others.some((x) => x.currency !== at("currency"))) return no("one placement has two currencies.");
    if (others.some((x) => x.day === at("date") && (x.ref === p.id) !== (at("placement") === p.id))) return no("the placement and one of its ads are on the same day, so the figures would count twice.");
    fresh.set(key, { scope, placementId: p.id, ref: at("placement"), day: at("date"), spend: add(old?.spend ?? null, spend), seen: add(old?.seen ?? null, seen), clicks: add(old?.clicks ?? null, clicks), results: add(old?.results ?? null, results), currency: at("currency") });
  }
  const list = [...fresh.values()];
  if (list.every((x) => s.ads.some((y) => JSON.stringify(x) === JSON.stringify(y)))) return "All of these figures are already here. Nothing changed.";
  // One placement can run as several ads. A row replaces the same ad and day, and a row for the whole placement replaces all of its ads.
  const kept = s.ads.filter((x) => !list.some((y) => y.placementId === x.placementId && y.day === x.day && (y.ref === x.ref || y.ref === y.placementId || x.ref === x.placementId)));
  const mixed = list.find((x) => kept.some((y) => y.placementId === x.placementId && y.currency !== x.currency));
  if (mixed) return `Nothing was added. Earlier figures of ${mixed.placementId} are in another currency.`;
  return log({ ...s, ads: [...kept, ...list] }, { scope, source: source.trim(), what: "ads", rows: list.length, lastDay: list.map((x) => x.day).toSorted().at(-1)!, ...act });
}
const total = (list: (number | null)[]) => { const known = list.filter((n) => n !== null); return known.length ? Math.round(known.reduce((a, b) => a + b, 0) * 100) / 100 : null; };
export type Figures = { spend: number | null; seen: number | null; clicks: number | null; results: number | null; currency: string; lastDay: string };
export function figuresOf(s: Marketing, ids: string[]): Figures {
  const mine = s.ads.filter((x) => ids.includes(x.placementId));
  const sum = (k: "spend" | "seen" | "clicks" | "results") => total(mine.map((x) => x[k]));
  return { spend: sum("spend"), seen: sum("seen"), clicks: sum("clicks"), results: sum("results"), currency: mine[0]?.currency ?? "EUR", lastDay: mine.map((x) => x.day).toSorted().at(-1) ?? "" };
}
/** Spend in the currency of the campaign, so nothing is added across currencies. */
export function spentOn(s: Marketing, c: Campaign) {
  const ids = s.placements.filter((p) => p.campaignId === c.id).map((p) => p.id);
  const mine = s.ads.filter((x) => ids.includes(x.placementId));
  const spend = total(mine.filter((x) => x.currency === c.currency).map((x) => x.spend));
  return { spend, over: c.ceiling !== null && (spend ?? 0) > c.ceiling, other: [...new Set(mine.filter((x) => x.currency !== c.currency).map((x) => x.currency))] };
}
export const lastImport = (s: Marketing, scope: Scope, what: Import["what"]) => s.imports.findLast((x) => x.scope === scope && x.what === what);
export const CHOICES = [{ id: "more", label: "Spend more" }, { id: "keep", label: "Leave as it is" }, { id: "change", label: "Try another version" }, { id: "stop", label: "Stop" }];
/** `figures` keeps what was known on that day, so a later report does not change why something was decided. */
export function decide(s: Marketing, input: Pick<Decision, "placementId" | "choice" | "reason" | "next" | "ownerId" | "due">, act: Act): R {
  const p = placementOf(s, input.placementId);
  if (!p?.tags) return "Choose an issued placement.";
  if (!CHOICES.some((c) => c.id === input.choice)) return "Choose what happens.";
  if (!input.reason.trim()) return "Write why.";
  if (!input.ownerId) return "Choose who does it.";
  const c = campaignOf(s, p.campaignId)!;
  if (input.choice === "more" && c.ceiling === null) return "Set a spending limit for the campaign first.";
  if (input.choice === "more" && (spentOn(s, c).spend ?? 0) >= c.ceiling!) return "The spending limit is used up. Raise it first.";
  const f = figuresOf(s, [p.id]);
  const text = (["spend", "seen", "clicks", "results"] as const).map((k) => `${k}: ${f[k] ?? "no data"}`).join(", ");
  return { ...s, decisions: [...s.decisions, { ...input, id: nextId("d", s.decisions), scope: p.scope, reason: input.reason.trim(), next: input.next.trim(), figures: text, ...act }] };
}

/* ---------- Promoters ---------- */

export const PROMOTER_KINDS = ["Promoter", "Creator", "Partner", "Artist", "Local Hero"];
export const dealOn = (p: Promoter, day: string) => p.deals.findLast((d) => d.from <= day && (!d.to || d.to >= day));
export type DealInput = Pick<PromoDeal, "agreement" | "revision" | "to"> & { rate: number | null; from: string | null; rules?: RuleInput[] };
export type RuleInput = Omit<RateRule, "rate"> & { rate: number | null };
export function savePromoter(s: Marketing, input: Pick<Promoter, "id" | "scope" | "name" | "kind" | "email">): R {
  if (!input.name.trim()) return "Enter a name.";
  if (s.promoters.some((p) => p.id !== input.id && p.scope === input.scope && same(p.name, input.name))) return `${input.name.trim()} is already here.`;
  const old = s.promoters.find((p) => p.id === input.id);
  return { ...s, promoters: swap(s.promoters, { ...input, id: input.id || nextId("m", s.promoters), name: input.name.trim(), deals: old?.deals ?? [], approved: old?.approved ?? [] }) };
}
const isRate = (n: number | null): n is number => n !== null && n >= 0 && n <= 50;
/** The closest rule wins: code with type, then code, then type, then the rate for everything else. */
export function rateFor(d: PromoDeal, code: string, tierId: string): number {
  const find = (c: string, t: string) => d.rules?.find((r) => r.code === c && r.tierId === t)?.rate;
  return (code && tierId ? find(code, tierId) : undefined) ?? (code ? find(code, "") : undefined) ?? (tierId ? find("", tierId) : undefined) ?? d.rate;
}
/** False when every ticket type sold this way has one rate, so nobody has to know the type. */
export const typeMatters = (d: PromoDeal, code: string) => { const rules = d.rules ?? []; const own = !!code && rules.some((r) => r.code === code && !r.tierId); return rules.some((r) => r.tierId && ((!!code && r.code === code) || (!r.code && !own))); };
function rulesProblem(s: Marketing, p: Promoter, rules: RateRule[]): string {
  if (rules.some((r) => !isRate(r.rate))) return "Enter each other rate, from 0 to 50%.";
  if (rules.some((r) => !r.code && !r.tierId)) return "Choose a code or a ticket type for each other rate.";
  if (rules.some((r) => r.tierId && !s.tiers.some((t) => t.id === r.tierId && t.scope === p.scope))) return "Choose a ticket type of this event.";
  if (new Set(rules.map((r) => `${r.code}|${r.tierId}`)).size < rules.length) return "The same code and ticket type are here twice.";
  const taken = s.placements.find((x) => x.scope === p.scope && x.code && x.promoterId !== p.id && rules.some((r) => r.code === x.code));
  return taken ? `The code ${taken.code} belongs to ${s.promoters.find((x) => x.id === taken.promoterId)?.name ?? "somebody else"}.` : "";
}
/** Each change is a new version from its own day on, so earlier orders keep the terms they were sold under. */
export function addDeal(s: Marketing, promoterId: string, input: DealInput, act: Act): R {
  const p = s.promoters.find((x) => x.id === promoterId)!;
  const agreement = safeLink(input.agreement);
  if (!agreement) return "Paste the link to the signed agreement.";
  if (!input.revision.trim()) return "Enter which version of the agreement was signed.";
  const rules = (input.rules ?? []).map((r) => ({ ...r, code: r.code.trim().toUpperCase() })) as RateRule[];
  const wrong = rulesProblem(s, p, rules);
  if (!isRate(input.rate) || (!input.rate && !rules.some((r) => r.rate > 0))) return "Enter the commission, up to 50%.";
  if (wrong) return wrong;
  if (!input.from) return "Enter the first day.";
  if (input.to && input.to < input.from) return "The last day is before the first day.";
  if (p.deals.length && input.from <= p.deals.at(-1)!.from) return "A new version has to start after the last one.";
  return { ...s, promoters: swap(s.promoters, { ...p, deals: [...p.deals, { ...input, n: p.deals.length + 1, agreement, revision: input.revision.trim(), rate: input.rate, from: input.from, rules, ...act }] }) };
}

/* ---------- Ticket types ---------- */

export function saveTier(s: Marketing, input: Omit<Tier, "allocation"> & { allocation: number | null }): R {
  if (!input.name.trim() || !input.type.trim()) return "Enter the name and how the ticket shop calls it.";
  if (!Number.isInteger(input.allocation) || input.allocation! < 0) return "Enter how many tickets may be sold.";
  if (input.from && input.to && input.to < input.from) return "The sale ends before it starts.";
  if (s.tiers.some((t) => t.id !== input.id && t.scope === input.scope && same(t.type, input.type))) return `${input.type.trim()} is already used.`;
  return { ...s, tiers: swap(s.tiers, { ...input, id: input.id || nextId("k", s.tiers), name: input.name.trim(), type: input.type.trim(), allocation: input.allocation! }) };
}
export const TIER_COLUMNS = ["type", "paid", "free", "held", "voided", "refunded"];
/** A list that cannot be read changes nothing, so the last good figures and their time stay. */
export function importTiers(s: Marketing, scope: Scope, source: string, text: string, act: Act): R {
  if (!source.trim()) return "Enter the ticket shop.";
  const t = table(text, TIER_COLUMNS);
  if (t.error) return `Nothing was added. ${t.error}`;
  const counts: Count[] = [];
  for (const [i, at] of t.rows.entries()) {
    const tier = s.tiers.find((x) => x.scope === scope && same(x.type, at("type")));
    if (!tier) return `Nothing was added. Row ${i + 2}: ${at("type") || "the type"} is not a ticket type of this event.`;
    if (counts.some((c) => c.tierId === tier.id)) return `Nothing was added. Row ${i + 2}: ${tier.type} is in the list twice.`;
    const n = Object.fromEntries(TIER_COLUMNS.slice(1).map((c) => [c, at(c) === "" ? NaN : Number(at(c))])) as Omit<Count, "tierId">;
    if (Object.values(n).some((v) => !Number.isInteger(v) || v < 0)) return `Nothing was added. Row ${i + 2}: every column needs a whole number.`;
    counts.push({ tierId: tier.id, ...n });
  }
  const missing = s.tiers.filter((x) => x.scope === scope && !counts.some((c) => c.tierId === x.id));
  if (missing.length) return `Nothing was added. ${missing.map((x) => x.name).join(", ")} is missing from the list.`;
  return log({ ...s, snapshots: [...s.snapshots, { ...(isSignedIn() ? { id: nextId("q", []) } : {}), scope, source: source.trim(), counts, ...act }] }, { scope, source: source.trim(), what: "tiers", rows: counts.length, lastDay: act.at.slice(0, 10), ...act });
}
export function tiersOf(s: Marketing, scope: Scope) {
  const [before, now] = [s.snapshots.filter((x) => x.scope === scope).at(-2), s.snapshots.findLast((x) => x.scope === scope)];
  return s.tiers.filter((t) => t.scope === scope).map((tier) => {
    const c = now?.counts.find((x) => x.tierId === tier.id) ?? null;
    const old = before?.counts.find((x) => x.tierId === tier.id);
    return { tier, count: c, free: c ? tier.allocation - c.paid - c.free - c.held : null, change: c && old ? c.paid - old.paid : null };
  });
}

/* ---------- Touches ---------- */

export const TOUCH_COLUMNS = ["order", "placement", "date", "via"];
/** `orders` are the sales Finance has. A step of an unknown order is refused, because it could never be checked. */
export function importTouches(s: Marketing, scope: Scope, source: string, text: string, orders: string[], act: Act): R {
  if (!source.trim()) return "Enter where the list comes from.";
  const t = table(text, TOUCH_COLUMNS);
  if (t.error) return `Nothing was added. ${t.error}`;
  let list = s.touches;
  for (const [i, at] of t.rows.entries()) {
    const no = (why: string) => `Nothing was added. Row ${i + 2}: ${why}`;
    const via = at("via").toLowerCase() as Touch["via"];
    if (!["link", "code"].includes(via)) return no("via has to be link or code.");
    const p = s.placements.find((x) => x.scope === scope && x.tags && (via === "code" ? !!x.code && same(x.code, at("placement")) : x.id === at("placement")));
    if (!p) return no(`${at("placement") || "the placement"} is not ${via === "code" ? "a code" : "an issued link"} of this event.`);
    if (!orders.includes(at("order"))) return no(`the order ${at("order")} is not in Finance yet.`);
    if (!isDay(at("date").slice(0, 10)) || !/^.{10}(T\d\d:\d\d)?$/.test(at("date"))) return no("write the date as 2027-01-20 or 2027-01-20T18:30.");
    // The original row decides if it is new, also when its placement was corrected since.
    if (list.some((x) => x.scope === scope && x.order === at("order") && (x.fixes[0]?.from ?? x.placementId) === p.id && x.at === at("date") && x.via === via)) continue;
    list = [...list, { id: nextId("u", list), scope, order: at("order"), placementId: p.id, at: at("date"), via, fixes: [] }];
  }
  if (list === s.touches) return "All of these are already here. Nothing was added twice.";
  return log({ ...s, touches: list }, { scope, source: source.trim(), what: "touches", rows: list.length - s.touches.length, lastDay: act.at.slice(0, 10), ...act });
}
export function fixTouch(s: Marketing, id: string, placementId: string, reason: string, act: Act): R {
  const t = s.touches.find((x) => x.id === id)!;
  const p = placementOf(s, placementId);
  if (!p?.tags || p.scope !== t.scope) return "Choose an issued placement of this event.";
  if (placementId === t.placementId) return "Nothing changed.";
  if (!reason.trim()) return "Write why the source changes.";
  return { ...s, touches: swap(s.touches, { ...t, placementId, fixes: [...t.fixes, { from: t.placementId, to: placementId, reason: reason.trim(), ...act }] }) };
}
export function setModel(s: Marketing, scope: Scope, id: ModelId, days: number | null, act: Act): R {
  if (!Number.isInteger(days) || days! < 1 || days! > 90) return "Enter from 1 to 90 days.";
  const old = s.models.findLast((x) => x.scope === scope);
  if (old && old.id === id && old.days === days) return "Nothing changed.";
  return { ...s, models: [...s.models, { scope, n: (old && (!isSignedIn() || isUuid(old.by)) ? old.n : 0) + 1, id, days: days!, ...act }] };
}
export function rule(s: Marketing, scope: Scope, order: string, promoterId: string, reason: string, act: Act): R {
  if (!promoterId) return "Choose who gets the commission.";
  if (!reason.trim()) return "Write why.";
  const id = s.rulings.find((x) => x.scope === scope && x.order === order)?.id ?? (isSignedIn() ? nextId("z", []) : undefined);
  return { ...s, rulings: [...s.rulings.filter((x) => !(x.scope === scope && x.order === order)), { ...(id ? { id } : {}), scope, order, promoterId, reason: reason.trim(), ...act }] };
}

/* ---------- What waits for somebody ---------- */

export type MarketingStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; href: string; fn: string; right: "edit" | "approve" };
export function placementSteps(s: Marketing, m: Media, names: Names, now: string, today: string): MarketingStep[] {
  if (!today) return [];
  return [
    ...s.placements.filter((p) => p.kind === "post").flatMap((p): MarketingStep[] => {
      const text = p.state === "unsure" ? "Check if the post is out" : p.state === "failed" ? "Post did not go out" : p.state !== "scheduled" ? "" : placementProblem(s, m, p, names, today) ? "Do not publish: something changed" : momentOf(p.when!, p.zone) <= Date.parse(now) ? "Publish the post now" : "";
      return text ? [{ id: `post ${p.id}`, text, title: p.title, scope: p.scope, ownerId: campaignOf(s, p.campaignId)!.ownerId, href: `/posts?post=${p.id}`, fn: "Posts & calendar", right: "edit" }] : [];
    }),
    ...s.campaigns.filter((c) => spentOn(s, c).over).map((c): MarketingStep => ({ id: `over ${c.id}`, text: "Spending is over the limit", title: c.name, scope: c.scope, ownerId: c.ownerId, href: `/campaigns?episode=${c.scope}`, fn: "Campaign drafts", right: "edit" })),
  ];
}
