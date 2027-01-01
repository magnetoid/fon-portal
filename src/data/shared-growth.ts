/**
 * Sponsors, partners, consent, marketing, the audience, press, visitor service, finance, merchandise, the website, access from outside, the library and creative work between the portal and its database:
 * which records are shared, what is sent, and what may change in it. What visitors see and send goes through public-site.ts.
 */
import { MONEY } from "./artists";
import { RESULTS, SEND_CHANNELS, type Audience, type Journey, type Message, type Run } from "./audience";
import { PARTY, type Act } from "./cases";
import { act, amount, changeRules, day, FIXED, hidden, link, list, localTime, LONG, maybe, maybeDay, name, NAME, note, oneOf, orNull, realLink, same, shape, text, time, who, whole, without, yes, zone, type Check } from "./checks";
import { STAGES, type Agreement, type Benefit, type Commercial, type Intake, type Join, type Opportunity, type Proof } from "./commercial";
import { CHANNELS, SAMPLE_CONSENT, type Consent, type Contact } from "./consent";
import { KINDS, STATE, type AdDay, type Marketing, type Placement, type Promoter, type Touch } from "./marketing";
import { isSharedId } from "./numbering";
import { SAMPLE_SERVICE } from "./marketing-sample";
import type { Coverage, Pitch, Press, Release, Voice } from "./press";
import type { Conversation, Service } from "./service";
import type { Finance } from "./finance";
import type { Merchandise } from "./merchandise";
import { isGrouped, isMoneyKind, madeSignedIn, MONEY_CHECKS, MONEY_LISTS, moneyId, moneyNeeds, moneyRules, packMoney, packRows, unpackMoney, unpackRows, type MoneyNeed } from "./shared-money";
import { isSample } from "./work";
import type { Creative } from "./creative";
import type { Media } from "./media";
import type { Portal } from "./portal";
import { isMediaKind, MEDIA_CHECKS, MEDIA_KINDS, MEDIA_LISTS, mediaId, mediaNeeds, mediaRules, type MediaNeed } from "./shared-media";
import { CREATIVE_CHECKS, CREATIVE_KINDS, CREATIVE_LISTS, creativeId, creativeMade, creativeNeeds, creativeRules, isCreativeKind, type CreativeNeed } from "./shared-creative";
import { isPortalKind, PORTAL_CHECKS, PORTAL_KINDS, PORTAL_LISTS, portalId, portalNeeds, portalRules, type PortalNeed } from "./shared-portal";
import { isWebKind, WEB_CHECKS, WEB_KINDS, WEB_LISTS, webId, webMade, webNeeds, webRules, type WebNeed } from "./shared-website";
import { isRecord, isUuid } from "./shared-work";
import type { Website } from "./website";
import { SAMPLE_WEBSITE } from "./website-sample";
import type { Sheet } from "./worksheet";

export type Growth = { commercial: Commercial; consent: Consent; marketing: Marketing; audience: Audience; press: Press; service: Service; finance: Finance; merchandise: Merchandise; website: Website; portal: Portal; media: Media; creative: Creative };
type Part = keyof Growth;
/** Where each kind is kept, in the order in which they are saved. */
const LISTS = {
  company: ["commercial", "accounts"], join: ["commercial", "joins"], place: ["commercial", "placements"], opportunity: ["commercial", "opportunities"], agreement: ["commercial", "agreements"], sheet: ["commercial", "sheets"], intake: ["commercial", "intakes"], guest: ["commercial", "guests"],
  wording: ["consent", "wordings"], contact: ["consent", "contacts"],
  profile: ["audience", "profiles"], merge: ["audience", "merges"], bounce: ["audience", "blocks"], buyer: ["audience", "purchases"], pause: ["audience", "pauses"], segment: ["audience", "segments"],
  campaign: ["marketing", "campaigns"], page: ["marketing", "pages"], tier: ["marketing", "tiers"], promoter: ["marketing", "promoters"], placement: ["marketing", "placements"], report: ["marketing", "ads"], import: ["marketing", "imports"], choice: ["marketing", "decisions"],
  touch: ["marketing", "touches"], model: ["marketing", "models"], ruling: ["marketing", "rulings"], count: ["marketing", "snapshots"], channel: ["marketing", "accounts"], stage: ["marketing", "stages"], touchpoint: ["marketing", "touchpoints"],
  message: ["audience", "messages"], run: ["audience", "runs"], journey: ["audience", "journeys"],
  outlet: ["press", "outlets"], journalist: ["press", "journalists"], story: ["press", "releases"], pitch: ["press", "pitches"], coverage: ["press", "coverage"], voice: ["press", "voice"],
  conversation: ["service", "conversations"], example: ["service", "examples"], desk: ["service", "hours"],
  // A page of the website, a piece of work and a guide show files, so the files come first.
  ...MONEY_LISTS, ...MEDIA_LISTS, ...WEB_LISTS, ...PORTAL_LISTS, ...CREATIVE_LISTS,
} as const satisfies Record<string, readonly [Part, string]>;
export type GrowthKind = keyof typeof LISTS;
export const GROWTH_KINDS = Object.keys(LISTS) as GrowthKind[];
export const isGrowthKind = (kind: string): kind is GrowthKind => Object.hasOwn(LISTS, kind);
type Any = Record<string, unknown>;
/** A record as it travels. Some have another form here, for example all figures of one ad together. */
export type GrowthRecord = { id: string; hidden?: string } & Any;
export type GrowthRecords = { [K in GrowthKind]: GrowthRecord };

const one = (x: unknown) => (x ? [x as object] : []);
export function growthList(s: Growth, kind: GrowthKind): object[] {
  const [part, key] = LISTS[kind], found = (s[part] as Any)[key];
  return kind === "desk" ? one(found) : ((found ?? []) as object[]);
}

/* ---------- How a record travels ---------- */

/** Records without a number of their own get their id from what makes them the only one. */
export function growthId(kind: GrowthKind, record: object): string {
  const r = record as Any;
  if (isMoneyKind(kind)) return moneyId(kind, r);
  if (isWebKind(kind)) return webId(kind, r);
  if (isPortalKind(kind)) return portalId(kind, r);
  if (isMediaKind(kind)) return mediaId(kind, r);
  if (isCreativeKind(kind)) return creativeId(kind, r);
  if (kind === "report") return `r-${r.placementId}`;
  if (kind === "model") return `m-${r.scope}-${r.n}`;
  if (kind === "wording") return `w-${r.channel}-${r.n}`;
  if (kind === "desk") return "desk";
  return String(r.id ?? `sample-${r.scope}-${r.order ?? r.at ?? ""}`);
}
const toWire = new WeakMap<object, GrowthRecord>(), fromWire = new WeakMap<object, object[]>();
/** By the first row: all rows of one record, and that record. */
const groups = new WeakMap<object, { rows: object[]; wire: GrowthRecord }>();
const pair = (wire: GrowthRecord, here: object[]) => { here.forEach((x) => toWire.set(x, wire)); fromWire.set(wire, here); return wire; };
/** The same record always gives the same object, so a new object means a change. */
export function wireOf(kind: GrowthKind, record: object): GrowthRecord {
  const r = record as Any, id = growthId(kind, record);
  if (isMoneyKind(kind)) { const known = toWire.get(record), packed = known ?? (isGrouped(kind) ? packRows(kind, [r]) : packMoney(kind, r)); return known ?? (packed ? pair(packed, [record]) : (r as GrowthRecord)); }
  if (kind === "model") { const { id: rule, ...rest } = r; return toWire.get(record) ?? pair({ ...rest, id, rule }, [record]); }
  if (kind === "buyer") { const { removed: ended, ...rest } = r; return toWire.get(record) ?? pair({ ...rest, id, ended }, [record]); }
  // Only their own emails contain the key of a news page.
  if (kind === "contact" && "key" in r) return toWire.get(record) ?? pair({ ...without(r, "key"), id }, [record]);
  return "id" in r ? (r as GrowthRecord) : toWire.get(record) ?? pair({ ...r, id }, [record]);
}
export function growthEntries(s: Growth, kind: GrowthKind): GrowthRecord[] {
  if (kind !== "report" && !isGrouped(kind)) return growthList(s, kind).map((x) => wireOf(kind, x));
  return [...Map.groupBy(growthList(s, kind), (x) => growthId(kind, x)).values()].map((rows) => {
    const known = groups.get(rows[0]);
    if (known && known.rows.length === rows.length && known.rows.every((x, i) => x === rows[i])) return known.wire;
    const wire = pair(isMoneyKind(kind) ? packRows(kind, rows as Any[]) : packDays(rows as (AdDay & { hidden?: string })[]), rows);
    groups.set(rows[0], { rows, wire });
    return wire;
  });
}
function packDays(days: (AdDay & { hidden?: string })[]): GrowthRecord {
  const [{ scope, placementId, hidden: gap }] = days;
  return { id: growthId("report", days[0]), scope, placementId, days: days.map((x) => without(x, "hidden")), ...(gap ? { hidden: gap } : {}) };
}
function fromEntry(kind: GrowthKind, wire: GrowthRecord): object[] {
  const known = fromWire.get(wire);
  if (known) return known;
  const { id, ...rest } = wire;
  if (kind === "report" || (isMoneyKind(kind) && isGrouped(kind))) {
    const rows = isMoneyKind(kind) ? unpackRows(kind, wire) : (wire.days as object[]).map((x) => (wire.hidden ? { ...x, hidden: wire.hidden } : x));
    if (rows.length) groups.set(rows[0], { rows, wire });
    pair(wire, rows);
    return rows;
  }
  if (isMoneyKind(kind)) { const row = unpackMoney(kind, wire), here = [row ?? wire]; if (row) pair(wire, here); return here; }
  if (kind === "model") { const { rule, ...model } = rest; const here = [{ ...model, id: rule }]; pair(wire, here); return here; }
  if (kind === "buyer") { const { ended, ...buyer } = rest; const here = [{ ...buyer, id, removed: ended }]; pair(wire, here); return here; }
  if (kind === "wording" || kind === "desk" || kind === "season" || kind === "arrival" || kind === "pick") { const here = [rest]; pair(wire, here); return here; }
  // Samples without a number keep having none.
  return [id.startsWith("sample-") ? rest : wire];
}
/** Everything again in its own list. What never travels, such as an address that nobody confirmed, stays as it is in `now`. */
export function toGrowth(now: Growth, of: (kind: GrowthKind) => GrowthRecord[]): Growth {
  const next = Object.fromEntries(Object.entries(now).map(([k, v]) => [k, { ...v }])) as unknown as Record<Part, Any>;
  for (const kind of GROWTH_KINDS) {
    const [part, key] = LISTS[kind], found = of(kind).flatMap((x) => fromEntry(kind, x));
    if (kind === "desk") { next[part][key] = found[0] ?? SAMPLE_SERVICE.hours; } else if (found.length || key in next[part]) next[part][key] = found;
  }
  return withPages(withWordings(next as unknown as Growth));
}
/** Every channel has a sentence, also after somebody signed out. */
function withWordings(s: Growth): Growth {
  const missing = SAMPLE_CONSENT.wordings.filter((w) => !s.consent.wordings.some((x) => x.channel === w.channel));
  return missing.length ? { ...s, consent: { ...s.consent, wordings: [...missing, ...s.consent.wordings] } } : s;
}

/** The website always has its shared pages. */
function withPages(s: Growth): Growth {
  const { pages } = s.website, all = SAMPLE_WEBSITE.pages.map((p) => pages.find((x) => x.id === p.id) ?? p);
  // The newest season comes first, in whatever order they were saved.
  const seasons = s.website.seasons.toSorted((a, b) => b.n - a.n), same = <T>(a: T[], b: T[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  return same(all, pages) && same(seasons, s.website.seasons) ? s : { ...s, website: { ...s.website, pages: all, seasons } };
}

/* ---------- What belongs together ---------- */

/** The record that one belongs to. Without it, it means nothing. */
const OWNER: Partial<Record<GrowthKind, [GrowthKind, string]>> = {
  opportunity: ["company", "accountId"], profile: ["contact", "id"], merge: ["contact", "keep"], bounce: ["contact", "contactId"], pause: ["contact", "contactId"], buyer: ["contact", "contactId"], touchpoint: ["stage", "stageId"], placement: ["campaign", "campaignId"], message: ["campaign", "campaignId"],
  report: ["placement", "placementId"], choice: ["placement", "placementId"], touch: ["placement", "placementId"], ruling: ["promoter", "promoterId"], run: ["message", "messageId"], journalist: ["outlet", "outletId"], pitch: ["journalist", "journalistId"], access: ["outsider", "contactId"], reading: ["access", "accessId"],
  shelfitem: ["mediafile", "assetId"], taskfile: ["mediafile", "assetId"], favourite: ["mediafile", "assetId"],
};
export const ownerOf = (kind: GrowthKind, record: object): [GrowthKind, string] | null => { const up = OWNER[kind]; return up ? [up[0], String((record as Any)[up[1]])] : null; };
export type Need = [GrowthKind | "case" | MoneyNeed[0] | WebNeed[0] | PortalNeed[0] | MediaNeed[0] | CreativeNeed[0], string];
/** Everything that has to be saved before this record. */
export function growthNeeds(kind: GrowthKind, record: object): Need[] {
  if (isMoneyKind(kind)) return moneyNeeds(kind, record as Any);
  if (isWebKind(kind)) return webNeeds(kind, record as Any);
  if (isPortalKind(kind)) return portalNeeds(kind, record as Any);
  if (isMediaKind(kind)) return mediaNeeds(kind, record as Any);
  if (isCreativeKind(kind)) return creativeNeeds(kind, record as Any);
  const r = record as Any, up = ownerOf(kind, record), rows = (x: unknown) => (x ?? []) as Any[];
  const more = (): Need[] => {
    if (kind === "opportunity") { const o = record as Opportunity; return [...[...o.proposals.flatMap((p) => p.lines), ...(o.deal?.benefits ?? [])].map((l): Need => ["place", l.placementId]), ...(o.deal ? [["case", o.deal.caseId] as Need] : [])]; }
    if (kind === "agreement" || kind === "intake") return r.caseId ? [["case", String(r.caseId)]] : [];
    if (kind === "sheet") return [...(record as Sheet).parties, ...(record as Sheet).annexes].filter((p) => p.caseId).map((p) => ["case", p.caseId]);
    if (kind === "join") return [["company", String(r.keep)]];
    if (kind === "wording") return (r.n as number) > 1 ? [["wording", `w-${r.channel}-${(r.n as number) - 1}`]] : [];
    if (kind === "contact") return (record as Contact).records.map((x) => ["wording", `w-${x.channel}-${x.wording}`]);
    if (kind === "merge") return [["contact", String(r.other)]];
    if (kind === "placement") return r.promoterId ? [["promoter", String(r.promoterId)]] : [];
    if (kind === "message") return r.segmentId ? [["segment", String(r.segmentId)]] : [];
    if (kind === "journey") return (record as Journey).versions.filter((v) => v.segmentId).map((v) => ["segment", v.segmentId]);
    if (kind === "run") return (record as Run).given.map((g) => ["contact", g.contactId]);
    if (kind === "count") return rows(r.counts).map((c) => ["tier", String(c.tierId)]);
    if (kind === "pitch") return [["story", String(r.releaseId)]];
    return kind === "coverage" && r.originId ? [["coverage", String(r.originId)]] : [];
  };
  return [...(up ? [up as Need] : []), ...more()];
}

type Look = { find: (kind: GrowthKind, id: string) => object | undefined; own: Map<object, boolean>; productOf: (variantId: string) => string | undefined };
const looks = new WeakMap<Growth, Look>();
function lookIn(s: Growth): Look {
  const known = looks.get(s);
  if (known) return known;
  const maps = new Map<GrowthKind, Map<string, object>>();
  let items: Map<string, string> | undefined;
  const productOf = (id: string) => (items ??= new Map(s.merchandise.products.flatMap((p) => p.variants.map((v) => [v.id, p.id] as const)))).get(id);
  const look: Look = { own: new Map(), productOf, find: (kind, id) => { if (!maps.has(kind)) maps.set(kind, new Map(growthList(s, kind).map((x) => [growthId(kind, x), x]))); return maps.get(kind)!.get(id); } };
  looks.set(s, look);
  return look;
}
/** The sentences and the opening hours are one for everybody, so they are always shared. */
const FOR_ALL: GrowthKind[] = ["wording", "desk"];
/** An item is part of its product. */
export const asProduct = (s: Growth, [kind, id]: Need): Need => (kind === "variant" ? ["product", lookIn(s).productOf(id) ?? ""] : [kind, id]);
/** Made by somebody who was signed in, from nothing but records like that. What was built on samples stays with them. */
export function isOwnGrowth(s: Growth, kind: GrowthKind, record: object): boolean {
  if (FOR_ALL.includes(kind)) return true;
  const { find, own } = lookIn(s), known = own.get(record), r = record as Any;
  if (known !== undefined) return known;
  const made = isMoneyKind(kind) ? madeSignedIn(kind, r, isUuid) : isWebKind(kind) ? webMade(kind, r, isUuid) : isCreativeKind(kind) ? creativeMade(kind, r, isUuid) : kind === "sheet" ? !!r.id : kind === "model" || kind === "arrival" ? isUuid(r.by) : kind === "taskfile" ? isSharedId(r.id) && !isSample({ id: String(r.workId) }) : kind === "report" || kind === "profile" ? true : isSharedId(r.id);
  const is = made && growthNeeds(kind, record).every(([k, id]) => {
    if (k === "wording") return true;
    // A guide has the id of its page and its number. Whether it is real, it says itself.
    if (k !== "guide" && !isSharedId(id)) return false;
    const [what, key] = asProduct(s, [k, id]), up = isGrowthKind(what) ? find(what, key) : undefined;
    // Somebody may see a message and not its campaign. Then the id is enough.
    return !up || isOwnGrowth(s, what as GrowthKind, up);
  });
  own.set(record, is);
  return is;
}
export function growthScope(s: Growth, kind: GrowthKind, record: object): string {
  const r = record as Any;
  if (typeof r.scope === "string") return r.scope || "company";
  if (kind === "reading") return String((lookIn(s).find("access", String(r.accessId)) as Any | undefined)?.scope ?? "");
  if (kind === "level") return String((lookIn(s).find("location", String(r.placeId)) as Any | undefined)?.scope ?? "");
  if (kind !== "touchpoint") return "company";
  return String((lookIn(s).find("stage", String(r.stageId)) as Any | undefined)?.scope ?? "");
}

/* ---------- What the screens work with ---------- */

/** These can disappear. The others keep what happened, and only end. */
const MAY_GO: GrowthKind[] = ["company", "stage", "touchpoint", "page", "segment", "pause", "channel", "voice", "example", "recording", "shelfitem", "taskfile", "favourite", "mediasearch"];
const wasRemoved = (x: object) => "removed" in x && isRecord(x.removed);
/** Samples of these belong to no event. One stays while something on the screen still leads to it. */
const COMPANY_WIDE: GrowthKind[] = ["journalist", "outlet", "company", "contact", "voice", "example", "channel", "product", "location"];
const FOLLOWS: GrowthKind[] = ["profile", "merge", "bounce"];
const NEEDS_OWNER: GrowthKind[] = ["opportunity", "placement", "message"];
const byOrder = (a: object, b: object) => ((a as Any).order as number ?? 1e9) - ((b as Any).order as number ?? 1e9);

/** Leaves out what was removed and, for somebody signed in, the samples of an event that has records of its own. */
export function shownGrowth(all: Growth, signedIn: boolean): Growth {
  const { find } = lookIn(all), kept = new Map<GrowthKind, object[]>();
  const real = new Set<string>(),
    // Finance counts what the stands sold, so their samples step aside together.
    key = (kind: GrowthKind, x: object) => `${isMoneyKind(kind) ? "money" : LISTS[kind][0]} ${growthScope(all, kind, x)}`;
  const scoped = GROWTH_KINDS.filter((k) => ![...COMPANY_WIDE, ...FOLLOWS, ...FOR_ALL, ...WEB_KINDS, "outsider", "agreement", "join", "mediafile", "mediafolder", "favourite", "mediasearch"].includes(k));
  if (signedIn) for (const kind of scoped) for (const x of growthList(all, kind)) if (isOwnGrowth(all, kind, x)) real.add(key(kind, x));
  const keep = (kind: GrowthKind, ok: (x: object) => boolean) => {
    const before = growthList(all, kind), left = before.filter((x) => !wasRemoved(x) && ok(x));
    kept.set(kind, left.length < before.length ? left : before);
  };
  for (const kind of [...scoped, "agreement", "join"] as GrowthKind[]) keep(kind, (x) => {
    // An opportunity whose company is already gone from this device cannot be shown.
    if (NEEDS_OWNER.includes(kind)) { const [k, id] = ownerOf(kind, x)!, up = find(k, id); if (kind !== "message" && (!up || wasRemoved(up))) return false; }
    return !signedIn || kind === "agreement" || kind === "join" || !real.has(key(kind, x)) || isOwnGrowth(all, kind, x);
  });
  if (signedIn) {
    const used = new Set<string>(), use = (kind: GrowthKind) => (kept.get(kind) ?? []).forEach((x) => growthNeeds(kind, x).forEach((n) => { const [k, id] = asProduct(all, n); used.add(`${k} ${id}`); }));
    [...kept.keys()].forEach(use);
    for (const kind of COMPANY_WIDE) {
      const some = growthList(all, kind).some((x) => !wasRemoved(x) && isOwnGrowth(all, kind, x));
      // A sample stand goes together with the sample sales of its event.
      keep(kind, (x) => (!some && !(kind === "location" && real.has(key(kind, x)))) || isOwnGrowth(all, kind, x) || used.has(`${kind} ${growthId(kind, x)}`));
      use(kind);
    }
    const here = new Set(kept.get("contact")!.map((x) => growthId("contact", x)));
    for (const kind of FOLLOWS) keep(kind, (x) => isOwnGrowth(all, kind, x) || growthNeeds(kind, x).every(([, id]) => here.has(id)));
    // The website is one for all events. A shared page takes the place of its sample.
    const own = (kind: GrowthKind) => growthList(all, kind).some((x) => !wasRemoved(x) && isOwnGrowth(all, kind, x)), events = own("siteevent"), posts = own("sitepost"), seasons = own("season");
    for (const kind of ["siteevent", "recording"] as const) keep(kind, (x) => !events || isOwnGrowth(all, kind, x));
    keep("season", (x) => !seasons || isOwnGrowth(all, "season", x));
    // A sample article goes together with its sample text.
    const texts = new Set(kept.get("story")!.map((x) => growthId("story", x)));
    keep("sitepost", (x) => isOwnGrowth(all, "sitepost", x) || (!posts && texts.has(String((x as Any).pressId))));
    // A sample file stays while a sample shelf, task or link has it. Otherwise it steps aside where somebody added a real one, and folders follow their files.
    const places = new Set(growthList(all, "mediafile").filter((x) => isOwnGrowth(all, "mediafile", x)).map((x) => growthScope(all, "mediafile", x))), folders = own("mediafolder");
    keep("mediafile", (x) => isOwnGrowth(all, "mediafile", x) || !places.has(growthScope(all, "mediafile", x)) || used.has(`mediafile ${growthId("mediafile", x)}`));
    keep("mediafolder", (x) => !folders || isOwnGrowth(all, "mediafolder", x) || kept.get("mediafile")!.some((f) => inFolder(all.media, String((f as Any).folderId), String((x as Any).id))));
    // Somebody may see a shelf or a task, and not every file that is on it.
    const files = new Set(kept.get("mediafile")!.map((x) => growthId("mediafile", x)));
    for (const kind of ["shelfitem", "taskfile", "favourite"] as const) keep(kind, (x) => (kind === "favourite" || kept.get(kind)!.includes(x)) && files.has(String((x as Any).assetId)));
    // A sample person outside goes together with their last sample access.
    keep("outsider", (x) => isOwnGrowth(all, "outsider", x) || used.has(`outsider ${growthId("outsider", x)}`));
  } else [...COMPANY_WIDE, ...FOLLOWS, ...WEB_KINDS, ...MEDIA_KINDS, ...CREATIVE_KINDS, "outsider" as const].forEach((kind) => keep(kind, () => true));
  for (const kind of ["stage", "touchpoint", "shelfitem"] as const) if (kept.get(kind)!.some((x) => (x as Any).order !== undefined)) kept.set(kind, kept.get(kind)!.toSorted(byOrder));
  return withLists(all, kept);
}
/** Whether a folder is this one, or somewhere below it. */
function inFolder(m: Media, id: string, above: string): boolean { for (let at = id, n = 0; at && n < 50; n++) { if (at === above) return true; at = m.folders.find((f) => f.id === at)?.parentId ?? ""; } return false; }
function withLists(s: Growth, lists: Map<GrowthKind, object[]>): Growth {
  let next = s;
  for (const [kind, x] of lists) {
    const [part, key] = LISTS[kind];
    if (kind !== "desk" && x !== growthList(s, kind) && (x.length || growthList(s, kind).length)) next = { ...next, [part]: { ...next[part], [key]: x } };
  }
  return next;
}
/** Puts a change back into everything that is kept. What disappeared and is shared stays as removed, until the database knows. */
export function keepGrowth(all: Growth, before: Growth, after: Growth, by: Act): Growth {
  const lists = new Map<GrowthKind, object[]>();
  for (const kind of GROWTH_KINDS) {
    if (kind === "desk") continue;
    const was = growthList(before, kind), now = growthList(after, kind), raw = growthList(all, kind);
    if (was === now) { lists.set(kind, raw); continue; }
    const here = new Set(was), ids = new Set(now.map((x) => growthId(kind, x)));
    lists.set(kind, [
      // Two companies that were separated again: the one that comes back takes the place of the removed one.
      ...raw.filter((x) => !here.has(x) && !(wasRemoved(x) && ids.has(growthId(kind, x)))), ...now,
      ...(MAY_GO.includes(kind) ? was.filter((x) => !ids.has(growthId(kind, x)) && isOwnGrowth(before, kind, x)).map((x) => ({ ...x, removed: { by: by.by, at: by.at } })) : []),
    ]);
  }
  return withLists(after, lists);
}
/** A shared page and a season have the same id as their sample, and there is only one of each. */
const withoutOwn = (samples: Growth, all: Growth, kind: GrowthKind) => {
  if (kind !== "sitepage" && kind !== "season") return growthList(samples, kind);
  const own = new Set(growthList(all, kind).filter((x) => isOwnGrowth(all, kind, x)).map((x) => growthId(kind, x)));
  return growthList(samples, kind).filter((x) => !own.has(growthId(kind, x)));
};
/** Back to the samples. For somebody signed in, what is shared with others stays. */
export function resetGrowth(samples: Growth, all: Growth, signedIn: boolean, parts: Part[]): Growth {
  const lists = new Map<GrowthKind, object[]>();
  if (signedIn) for (const kind of GROWTH_KINDS) lists.set(kind, kind === "wording" ? growthList(all, kind) : [...withoutOwn(samples, all, kind), ...growthList(all, kind).filter((x) => isOwnGrowth(all, kind, x))]);
  const fresh = signedIn ? withLists({ ...samples, consent: { ...samples.consent, asks: all.consent.asks }, service: { ...samples.service, hours: all.service.hours } }, lists) : samples;
  return { ...all, ...Object.fromEntries(parts.map((p) => [p, fresh[p]])) };
}

/* ---------- What the portal's server accepts ---------- */

const removed = maybe(shape(act)), scope = text(80), id = isSharedId as Check, inner = text(80);
const currency = oneOf(MONEY.map((m) => m.id)), figure = orNull(amount), signed = orNull(shape(act));
const line = shape({ placementId: id, quantity: (x) => whole(x) && x !== 0 });
const channel = oneOf(CHANNELS.map((c) => c.id)), sends = oneOf(SEND_CHANNELS.map((c) => c.id));
const n: Check = (x) => whole(x) && x !== 0;
const hour: Check = (x) => whole(x) && (x as number) <= 24;
const percent: Check = (x) => amount(x) && (x as number) <= 100;
const role = oneOf(["R", "C", "I"]), roles: Check = (x) => isRecord(x) && Object.entries(x).length <= 200 && Object.entries(x).every(([k, v]) => k.length <= 80 && role(v));
const company = { id, name, parent: text(), aliases: text(5000), domain: text(), contact: text(), email: text(), ownerId: who, hidden };
const review = oneOf(["", "asked", "approved", "changes"]);
const label = text(200);

export const GROWTH_CHECKS: Record<GrowthKind, Check> = {
  ...PORTAL_CHECKS,
  ...MONEY_CHECKS, ...WEB_CHECKS, ...MEDIA_CHECKS, ...CREATIVE_CHECKS,
  company: shape({ ...company, removed }),
  join: shape({ id, keep: id, other: shape(company), moved: list(id), names: list(text(), 200), filled: list(oneOf(["parent", "domain", "contact", "email"]), 4), why: LONG, ...act, undone: orNull(shape({ why: LONG, ...act })) }),
  place: shape({ id, scope, name, site: text(), total: whole }),
  opportunity: shape({
    id, code: text(20), accountId: id, scope, title: name, stage: oneOf(STAGES.map((s) => s.id)), value: amount, currency, category: text(), exclusive: yes, next: text(5000), due: maybeDay, reason: LONG, notes: list(note), decks: list(text(200), 500), hidden,
    proposals: list(shape({ n, ...act, cash: amount, contra: amount, inKind: amount, link, lines: list(line, 500), validUntil: maybeDay, review: orNull(shape({ ok: yes, note: LONG, ...act, checks: maybe(list(text(), 50)) })), sent: list(shape({ to: text(), ...act }), 500) }), 200),
    hold: orNull(shape({ lines: list(line, 500), until: day })),
    deal: orNull(shape({
      n, ...act, caseId: id, ended: LONG, payments: list(shape({ id: inner, label: name, amount, when: oneOf(["signed", "delivered", "date"]), due: maybeDay }), 200),
      benefits: list(shape({ id: inner, placementId: id, title: name, quantity: n, due: maybeDay, ownerId: who, waived: LONG, proofs: list(shape({ n, link: realLink, ...act, checked: signed, answer: oneOf([null, "accepted", "changes"]), note: LONG, answeredAt: maybe(time) }), 200) }), 500),
    })),
  }),
  agreement: shape({ id, caseId: id, hidden, versions: list(shape({ n, ...act, name, from: maybeDay, share: orNull(percent), duties: list(text(), 200), extra: list(LONG, 200), decides: text() }), 200) }),
  sheet: shape({
    id: text(120), scope, hidden, parties: list(shape({ id: inner, name: text(), caseId: (x) => x === "" || isSharedId(x) }), 100),
    rows: list(shape({ id: inner, group: text(), work: name, details: LONG, roles, decides: text(), note: LONG, remark: LONG, ownerId: who, link }), 2000),
    annexes: list(shape({ n, partyId: inner, caseId: id, name, ...act, rows: list(shape({ id: inner, group: text(), work: name, details: LONG, fon: oneOf(["", "R", "C", "I"]), theirs: role, other: yes, decides: text(), note: LONG }), 2000) }), 500),
  }),
  intake: shape({ id, scope, organisation: name, email: name, duties: list(text(), 200), text: LONG, at: time, caseId: orNull(id), closed: LONG }),
  guest: shape({ id, scope, name, type: text(), needs: LONG, ownerId: who, state: oneOf(["new", "arranged", "declined"]), note: LONG }),
  wording: shape({ id: text(80), channel, n, text: (x) => LONG(x) && x !== "", at: time }),
  contact: shape({ id, email: name, phone: text(40), market: maybe(text()), records: list(shape({ id: inner, channel, granted: yes, wording: n, scope, source: text(), at: time }), 5000), interests: list(shape({ scope, source: text(), at: time }), 500) }),
  profile: shape({ id, name: text(), market: text() }),
  merge: shape({ id, keep: id, other: id, proof: LONG, undone: orNull(shape({ reason: LONG, ...act })), ...act }),
  bounce: shape({ id, contactId: id, channel: sends, reason: LONG, lifted: signed, ...act }),
  buyer: shape({ id, scope, order: name, contactId: id, holders: LONG, proof: LONG, ended: LONG, ...act }),
  pause: shape({ id, contactId: id, scope, until: maybeDay, reason: LONG, ...act, removed }),
  segment: shape({ id, scope, name, interest: scope, bought: oneOf(["", "none", "first", "again", "event"]), event: scope, market: text(), quietDays: orNull(whole), removed }),
  campaign: shape({ id, scope, name, tag: text(), market: text(), objective: LONG, hypothesis: LONG, audience: LONG, ownerId: who, from: maybeDay, to: maybeDay, ceiling: figure, fee: figure, currency, hidden }),
  page: shape({ id, scope, url: realLink, removed }),
  tier: shape({ id, scope, name, type: name, allocation: whole, from: maybeDay, to: maybeDay }),
  promoter: shape({
    id, scope, name, kind: label, email: text(), hidden, approved: list(shape({ currency, amount, ...act })),
    deals: list(shape({ n, agreement: text(), revision: text(), rate: percent, from: day, to: maybeDay, rules: maybe(list(shape({ code: label, tierId: inner, rate: percent }), 500)), ...act }), 200),
  }),
  placement: shape({
    id, scope, campaignId: id, kind: oneOf(KINDS.map((k) => k.id)), title: name, channel: label, account: text(), ref: orNull(shape({ assetId: label, pin: orNull(whole) })), caption: LONG, alt: LONG, landing: link, promoterId: inner, code: label,
    when: orNull(localTime), zone, tags: orNull(shape({ link: realLink, source: text(), medium: label, campaign: text(), content: text() })), state: oneOf(Object.keys(STATE)), result: orNull(shape({ link: realLink, outAt: time, ...act })), adIds: list(label, 500), variantOf: inner, log: list(shape({ text: LONG, ...act }), 5000),
  }),
  report: shape({ id: text(120), scope, placementId: id, hidden, days: list(shape({ scope, placementId: id, ref: label, day, spend: figure, seen: figure, clicks: figure, results: figure, currency: text(3) }), 5000) }),
  import: shape({ id, scope, source: name, what: oneOf(["ads", "touches", "tiers"]), rows: whole, lastDay: day, ...act }),
  choice: shape({ id, scope, placementId: id, choice: oneOf(["more", "keep", "change", "stop"]), reason: LONG, next: LONG, ownerId: who, due: maybeDay, figures: LONG, hidden, ...act }),
  touch: shape({ id, scope, order: name, placementId: id, at: (x) => day(x) || (x !== "" && localTime(x)), via: oneOf(["link", "code"]), fixes: list(shape({ from: id, to: id, reason: LONG, ...act }), 500) }),
  model: shape({ id: text(120), scope, n, rule: oneOf(["first", "last", "even"]), days: (x) => whole(x) && (x as number) >= 1 && (x as number) <= 90, ...act }),
  ruling: shape({ id, scope, order: name, promoterId: id, reason: LONG, ...act }),
  count: shape({ id, scope, source: name, counts: list(shape({ tierId: id, paid: whole, free: whole, held: whole, voided: whole, refunded: whole }), 500), ...act }),
  channel: shape({ id, name, channel: label, kind: oneOf(["social", "ads"]), ownerId: who, formats: LONG, inboxId: who, covers: LONG, currency: (x) => x === "" || currency(x), zone: (x) => x === "" || zone(x), removed }),
  stage: shape({ id, scope, name, goal: LONG, friction: LONG, proof: oneOf(["guess", "checked"]), feeling: orNull((x) => n(x) && (x as number) <= 5), ownerId: who, order: maybe(whole), removed }),
  touchpoint: shape({ id, stageId: id, title: name, channel: label, ownerId: who, link, friction: maybe(LONG), proof: maybe(oneOf(["guess", "checked"])), evidence: maybe(LONG), workIds: maybe(list(text(200), 500)), journeyId: maybe(inner), order: maybe(whole), removed }),
  message: shape({
    id, scope, campaignId: id, name, purpose: oneOf(["promo", "service"]), channel: sends, segmentId: inner, subject: text(), text: LONG, link, skipBuyers: yes, ownerId: who, when: maybeDay, template: yes, n, tested: signed, review, note: LONG, reviewed: signed, stopped: LONG,
  }),
  run: shape({
    id, messageId: id, n, scope, purpose: oneOf(["promo", "service"]), channel: sends, given: list(shape({ personId: id, contactId: id }), 5000), held: list(shape({ personId: id, reason: text() }), 5000), ...act,
    results: maybe(shape({ source: name, ...Object.fromEntries(RESULTS.map((r) => [r.id, orNull(whole)])), ...act })),
  }),
  journey: shape({
    id, scope, name, ownerId: who, off: yes,
    versions: list(shape({
      n, entry: label, segmentId: inner, goal: LONG, exitOnPurchase: yes, again: yes, limit: n, quietFrom: hour, quietTo: hour, approved: signed, ...act,
      steps: list(shape({ id: inner, wait: amount, channel: sends, only: oneOf(["all", "others", "buyers"]), text: LONG, template: yes, fallback: (x) => x === "" || sends(x) }), 100),
    }), 200),
  }),
  outlet: shape({ id, name, site: link, country: text() }),
  journalist: shape({ id, outletId: id, name, beat: text(), route: name, market: text(), ownerId: who, prefers: LONG, declined: orNull(shape({ scope, reason: LONG })) }),
  story: shape({
    id, scope, kind: oneOf(["press", "blog"]), title: name, text: LONG, ownerId: who, embargo: maybeDay, facts: list(shape({ id: inner, text: LONG, source: LONG, confirmed: signed }), 500), review, note: LONG, correction: LONG,
    issues: list(shape({ n, title: name, text: LONG, facts: list(LONG, 500), ...act }), 200),
  }),
  pitch: shape({ id, journalistId: id, releaseId: id, n, scope, state: oneOf(["sent", "answered", "coming", "declined"]), notes: list(shape({ text: LONG, ...act })), nextAt: maybe(maybeDay), ...act }),
  coverage: shape({ id, scope, outlet: name, url: realLink, title: name, date: day, summary: LONG, state: oneOf(["check", "ours", "wrong"]), originId: inner, gone: LONG, inReport: yes, checked: maybe(shape(act)), ...act }),
  voice: shape({ id, title: name, text: LONG, why: LONG, approved: signed, ...act, removed }),
  conversation: shape({
    id, scope, inbox: label, guest: text(), page: maybe(text()), topic: text(), urgent: yes, ownerId: who, due: (x) => x === "" || time(x), checked: orNull(shape({ order: name, how: LONG, ...act })), closed: orNull(shape({ note: LONG, ...act })), people: yes, ...act,
    lines: list(shape({ from: oneOf(["guest", "assistant", "staff"]), text: LONG, source: orNull(shape({ id: label, title: text(), version: whole })), ...act }), 5000),
  }),
  example: shape({ id, question: LONG, reply: LONG, removed }),
  desk: shape({ id: oneOf(["desk"]), from: hour, to: hour, contact: text() }),
};

/* ---------- What may change ---------- */

/** As whyNotSaved in shared-business.ts, for these kinds. Rights, and what has to be true between two records, are checked by the database. */
export function whyGrowthNotSaved(kind: GrowthKind, before: unknown, after: unknown, me: string): string {
  const { need, kept, numbered, once, answer } = changeRules(me);
  type By = { by: string } | null | undefined;
  const mine = (x: By) => need(!x || x.by === me, NAME);
  const party = (x: { by: string }) => need(x.by === me || x.by === PARTY, NAME);
  /** Written once, by whoever is signed in. */
  const stamp = (a: By, b: By) => { once(a, b); if (!a) mine(b); };
  /** This may change, and then it carries the name of whoever changed it. */
  const renewed = (a: By, b: By) => { if (!same(a ?? null, b ?? null)) mine(b); };
  /** Nothing else than these parts may differ from the saved record. */
  const only = (...parts: string[]) => need(!before || same(without(before, ...parts), without(after as object, ...parts)), FIXED);
  /** Who made it, and when, does not change. */
  const made = () => { const a = before as Act | null, b = after as Act; need(!a || (a.by === b.by && a.at === b.at), FIXED); if (!a) mine(b); };
  mine((after as { removed?: Act }).removed);

  if (isMoneyKind(kind)) moneyRules(kind, before, after, { need, kept, numbered, once, answer, mine, stamp, renewed, only, made });
  else if (isWebKind(kind)) webRules(kind, before, after, { need, kept, numbered, once, answer, mine, stamp, renewed, only, made });
  else if (isMediaKind(kind)) mediaRules(kind, before, after, { need, kept, numbered, once, answer, mine, stamp, renewed, only, made });
  else if (isCreativeKind(kind)) creativeRules(kind, before, after, { need, kept, numbered, once, answer, mine, stamp, renewed, only, made });
  else if (isPortalKind(kind)) portalRules(kind, before, after, { need, kept, numbered, once, answer, mine, stamp, renewed, only, made });
  else if (kind === "join" || kind === "merge") { const x = after as Join; only("undone"); made(); stamp((before as Join | null)?.undone, x.undone); }
  else if (kind === "bounce") { const x = after as { lifted: By }; only("lifted"); made(); stamp((before as typeof x | null)?.lifted, x.lifted); }
  else if (["import", "choice", "model", "count"].includes(kind)) { only(); made(); }
  else if (kind === "wording") only();
  else if (kind === "pause" || kind === "page") { only("removed"); if (kind === "pause") made(); }
  else if (kind === "buyer") { only("ended"); made(); once((before as { ended: string } | null)?.ended || null, (after as { ended: string }).ended); }
  else if (kind === "ruling") renewed(before as By, after as By);
  else if (kind === "opportunity") {
    const old = before as Opportunity | null, x = after as Opportunity;
    kept(old?.notes, x.notes); numbered(x.proposals); need((old?.decks ?? []).every((d, i) => x.decks[i] === d), FIXED);
    kept(old?.proposals, x.proposals, (p, q) => { stamp(p.review, q.review); kept(p.sent, q.sent); return same(without(p, "review", "sent"), without(q, "review", "sent")); }, (q) => { mine(q.review); kept([], q.sent); });
    need(!x.deal || x.stage === "won" || (x.stage === "lost" && !!x.deal.ended), FIXED);
    once(old?.deal && without(old.deal, "benefits", "ended"), x.deal && without(x.deal, "benefits", "ended")); once(old?.deal?.ended || null, x.deal?.ended);
    if (!old?.deal) mine(x.deal);
    const proof = (a: Proof | null, b: Proof) => { stamp(a?.checked, b.checked); need(!b.answer || !!b.checked, "The sponsor has not seen this proof yet."); return !a || (same(without(a, "checked", "answer", "note", "answeredAt"), without(b, "checked", "answer", "note", "answeredAt")) && (a.answer === null || same([a.answer, a.note], [b.answer, b.note]))); };
    const proofs = (a: Benefit | null, b: Benefit) => { numbered(b.proofs); kept(a?.proofs, b.proofs, proof, (p) => void proof(null, p)); once(a?.waived || null, b.waived); };
    if (old?.deal && x.deal) need(old.deal.benefits.length === x.deal.benefits.length, FIXED);
    kept(old?.deal?.benefits, x.deal?.benefits ?? [], (a, b) => { proofs(a, b); return same(without(a, "due", "ownerId", "proofs", "waived"), without(b, "due", "ownerId", "proofs", "waived")); }, (b) => proofs(null, b));
  } else if (kind === "agreement") {
    const x = after as Agreement; numbered(x.versions); kept((before as Agreement | null)?.versions, x.versions);
  } else if (kind === "sheet") {
    const x = after as Sheet; kept((before as Sheet | null)?.annexes, x.annexes);
    need(x.annexes.every((a, i) => a.n === x.annexes.slice(0, i).filter((b) => b.partyId === a.partyId).length + 1) || !!(after as GrowthRecord).hidden, FIXED);
  } else if (kind === "intake") {
    const old = before as Intake | null, x = after as Intake; only("caseId", "closed"); once(old?.caseId, x.caseId); once(old?.closed || null, x.closed); need(!x.caseId || !x.closed, FIXED);
  } else if (kind === "contact") {
    const old = before as Contact | null, x = after as Contact; kept(old?.records, x.records); kept(old?.interests, x.interests); need(!old || old.email === x.email, FIXED);
  } else if (kind === "placement") {
    const old = before as Placement | null, x = after as Placement; kept(old?.log, x.log); once(old?.tags, x.tags); stamp(old?.result, x.result);
    // An issued link leads where it always led. Only its title and its ad numbers may change, and what happened with it.
    if (old?.tags) only("title", "adIds", "state", "when", "result", "log", "ref"); if (old?.tags) once(old.ref?.assetId, x.ref?.assetId);
  } else if (kind === "touch") {
    const old = before as Touch | null, x = after as Touch; only("placementId", "fixes"); kept(old?.fixes, x.fixes);
    need(!old || old.placementId === x.placementId || x.fixes.length > old.fixes.length, FIXED);
  } else if (kind === "promoter") {
    const old = before as Promoter | null, x = after as Promoter; numbered(x.deals); kept(old?.deals, x.deals); kept(old?.approved, x.approved);
  } else if (kind === "message") {
    const old = before as Message | null, x = after as Message; renewed(old?.tested, x.tested); renewed(old?.reviewed, x.reviewed); once(old?.stopped || null, x.stopped);
    const words = (m: Message) => [m.scope, m.campaignId, m.purpose, m.channel, m.segmentId, m.subject, m.text, m.link, m.skipBuyers, m.template];
    // What was approved is what is sent. Every other text is a new version, and starts again.
    need(!old || x.n > old.n || (x.n === old.n && same(words(old), words(x))), "A changed message needs a new test and a new review.");
    need(x.review !== "approved" || (!!x.reviewed && !!x.tested), "This version was not reviewed.");
  } else if (kind === "run") { const old = before as Run | null, x = after as Run; only("results"); made(); renewed(old?.results, x.results); }
  else if (kind === "journey") {
    const x = after as Journey; numbered(x.versions);
    kept((before as Journey | null)?.versions, x.versions, (a, b) => { stamp(a.approved, b.approved); return same(without(a, "approved"), without(b, "approved")); }, (v) => mine(v.approved));
  } else if (kind === "story") {
    const old = before as Release | null, x = after as Release; numbered(x.issues); kept(old?.issues, x.issues);
    x.facts.forEach((f) => { const was = old?.facts.find((y) => y.id === f.id); renewed(was?.confirmed, f.confirmed); need(!f.confirmed || !was?.confirmed || !same(was.confirmed, f.confirmed) || was.text === f.text, "A changed fact has to be confirmed again."); });
  } else if (kind === "pitch") { const x = after as Pitch; only("state", "notes", "nextAt"); made(); kept((before as Pitch | null)?.notes, x.notes); }
  else if (kind === "coverage") { const x = after as Coverage; made(); renewed((before as Coverage | null)?.checked, x.checked); }
  else if (kind === "voice") {
    const old = before as Voice | null, x = after as Voice; made(); renewed(old?.approved, x.approved);
    need(!x.approved || !old?.approved || !same(old.approved, x.approved) || old.text === x.text, "A changed text has to be approved again.");
  } else if (kind === "conversation") {
    const old = before as Conversation | null, x = after as Conversation, was = old?.lines ?? [];
    need(x.lines.length >= was.length && was.every((l, i) => same(l, x.lines[i])), FIXED);
    x.lines.slice(was.length).forEach((l) => { if (l.from === "staff") mine(l); else need(l.by === (l.from === "guest" ? PARTY : "assistant"), NAME); });
    if (old) need(old.by === x.by && old.at === x.at, FIXED); else party(x);
    renewed(old?.checked, x.checked); renewed(old?.closed, x.closed);
  }
  return answer();
}
