"use client";

/** Keeps cases, bookings, purchases, production, hiring, shifts, partners, marketing, finance and merchandise the same as in the database. */
import { getArtists, setArtists } from "./artists-store";
import { onBusinessChange } from "./business-changes";
import { getCases, setCases } from "./cases-store";
import { getGrowth, setGrowth } from "./growth-store";
import { getAllHiring, setHiring } from "./people-store";
import { getProduction, setProduction } from "./production-store";
import { getPurchasing, setPurchasing } from "./purchases-store";
import { createRecordSync, keepApart } from "./record-sync";
import { getEpisodes } from "./setup-store";
import { businessEntries, businessId, isSharedBusiness, toBusiness, toBusinessEntry, toBusinessInput, type Business, type BusinessEntry, type SavedBusiness } from "./shared-business";
import { asProduct, growthNeeds, isGrowthKind, ownerOf, type GrowthKind, type GrowthRecord } from "./shared-growth";
import { isPortalKind, PORTAL_KINDS } from "./shared-portal";
import { CREATIVE_KINDS, isCreativeKind, type CreativeKind } from "./shared-creative";
import { getWork } from "./work-store";
import { isMediaKind, MEDIA_KINDS, type MediaKind } from "./shared-media";
import { isWebKind, type WebKind } from "./shared-website";
import { PAGES } from "./website";
import { isMoneyKind, MONEY_KINDS, type MoneyKind } from "./shared-money";
import type { SiteKind } from "./shared-production";

const now = (): Business => ({ cases: getCases(), artists: getArtists(), purchasing: getPurchasing(), production: getProduction(), hiring: getAllHiring(), growth: getGrowth() });
const all = () => businessEntries(now());
function setAll(entries: BusinessEntry[]) {
  const { cases, artists, purchasing, production, hiring, growth } = toBusiness(entries, getGrowth());
  // The cases first, because the status of a booking is read from its case.
  setCases(cases); setPurchasing(purchasing); setArtists(artists); setProduction(production); setHiring(hiring); setGrowth(growth);
}
const artistOf = (bookingId: string) => getArtists().bookings.find((b) => b.id === bookingId)?.artist ?? "an artist";
type SiteEntry = Extract<BusinessEntry, { kind: SiteKind }>;
const hired = (id: string | null) => getCases().find((c) => c.id === id)?.party ?? "an open place";
function siteName(e: SiteEntry): string {
  const h = getAllHiring(), role = (id: string) => h.vacancies.find((v) => v.id === id)?.title ?? "a role";
  switch (e.kind) {
    case "block": case "requirement": case "vacancy": return e.record.title;
    case "incident": return `${e.record.code} ${e.record.title}`;
    case "plan": return `The plan for ${artistOf(e.record.bookingId)}`;
    case "release": return `Version ${e.record.n} of the timetable`;
    case "handover": return "The handover";
    case "offline": return "A change written down without a network";
    case "deadline": return "The day of a decision";
    case "decision": return "The decision to open";
    case "zone": case "category": case "organisation": case "candidate": return e.record.name;
    case "nomination": return `The pass of ${e.record.name}`;
    case "batch": return `File ${e.record.code}`;
    case "plot": return `Plot ${e.record.label}`;
    case "map": return "The site map";
    case "deal": return `The agreement with ${getPurchasing().vendors.find((v) => v.id === e.record.vendorId)?.name ?? "a trader"}`;
    case "application": return `The application of ${h.candidates.find((c) => c.id === e.record.candidateId)?.name ?? "somebody"}`;
    case "slot": return `An interview time for ${role(e.record.vacancyId)}`;
    case "shift": return `The shift ${e.record.role} of ${hired(e.record.caseId)}`;
    case "hours": return `The hours of ${hired(e.record.caseId)}`;
  }
}
const companyOf = (accountId: unknown) => getGrowth().commercial.accounts.find((a) => a.id === accountId)?.name ?? "a company";
const placementName = (id: unknown) => getGrowth().marketing.placements.find((p) => p.id === id)?.title ?? "a post or an ad";
function moneyName(kind: MoneyKind, r: GrowthRecord): string {
  const { merchandise: m } = getGrowth(), place = (id: unknown) => m.places.find((p) => p.id === id)?.name ?? "a place";
  switch (kind) {
    case "expense": return `${r.party}, ${r.title},`;
    case "payment": return `The ${(r.amount as number) < 0 ? "correction" : "payment"} for ${r.party}`;
    case "coding": return "The budget lines of an entry";
    case "rate": return `The rate of ${r.currency}`;
    case "budget": return `Version ${r.n} of the budget`;
    case "sales": case "till": return `The list from ${r.provider}`;
    case "payout": return `Payout ${r.ref} from ${r.provider}`;
    case "settlement": return `The settlement for ${r.party}`;
    case "watch": return `The question about ${r.provider}`;
    case "books": case "stockclose": return r.reopened ? "Opening the episode again" : `Closing report ${r.n}`;
    case "ledgernote": return "A line of the history";
    case "price": return `The price of ${m.products.find((p) => p.id === r.productId)?.name ?? "a product"}`;
    case "match": return `The match of ${r.code}`;
    case "transfer": return `Transfer ${r.code}`;
    case "posting": return "A stock movement";
    case "hold": return `What is kept for ${r.purpose}`;
    case "stockcount": return `The count of ${place(r.placeId)}`;
    case "cashcount": return `The cash count of ${place(r.placeId)}`;
    case "level": return `The level at ${place(r.placeId)}`;
    default: return String(r.name ?? "");
  }
}
function webName(kind: WebKind, r: GrowthRecord): string {
  const draft = r.draft as { name?: string; title?: string } | undefined;
  switch (kind) {
    case "season": return `The title of season ${r.n}`;
    case "sitepage": return `The website page ${PAGES.find(([id]) => id === r.id)?.[1] ?? ""}`;
    case "siteevent": return `The website page of ${draft?.name}`;
    case "sitepost": return `The article ${draft?.title}`;
    case "recording": return `The recording of ${r.artist}`;
  }
}
function mediaName(kind: MediaKind, r: GrowthRecord): string {
  const file = getGrowth().media.assets.find((a) => a.id === r.assetId)?.name ?? "a file";
  switch (kind) {
    case "mediafolder": return `The folder ${r.name}`;
    case "shelfitem": return `The place of ${file} on the shelf`;
    case "taskfile": return `${file} on a task`;
    case "mediashare": return `The link ${r.title}`;
    case "mediaintake": return `The request to ${r.party}`;
    case "favourite": return `Your favourite ${file}`;
    case "mediasearch": return `Your search ${r.name}`;
    default: return String(r.name);
  }
}
function creativeName(kind: CreativeKind, r: GrowthRecord): string {
  switch (kind) {
    case "pick": return `The choice ${r.title}`;
    case "remark": return "Your note";
    case "question": return `The question “${r.text}”`;
    case "piece": return `The brief of ${getWork().find((w) => w.id === r.id)?.title ?? "creative work"}`;
    case "guidelink": return `The guide link for ${r.audience}`;
    case "guide": return `${r.title}, version ${r.n},`;
    default: return String(r.title);
  }
}
function growthName(kind: GrowthKind, r: GrowthRecord): string {
  if (isMoneyKind(kind)) return moneyName(kind, r);
  if (isWebKind(kind)) return webName(kind, r);
  if (isMediaKind(kind)) return mediaName(kind, r);
  if (isCreativeKind(kind)) return creativeName(kind, r);
  const { press, consent, audience } = getGrowth(), who = (id: unknown) => consent.contacts.find((c) => c.id === id)?.email ?? "a visitor", party = (id: unknown) => getCases().find((c) => c.id === id)?.party ?? "a partner";
  if (isPortalKind(kind)) {
    const { contacts, accesses } = getGrowth().portal, name = (id: unknown) => contacts.find((c) => c.id === id)?.name ?? "somebody";
    return kind === "arrival" ? "The arrival instructions" : `The access of ${kind === "outsider" ? r.name : name(kind === "access" ? r.contactId : accesses.find((a) => a.id === r.accessId)?.contactId)}`;
  }
  switch (kind) {
    case "opportunity": return `${companyOf(r.accountId)}, ${r.title},`;
    case "join": return `Joining companies into ${companyOf(r.keep)}`;
    case "agreement": return `The scope of ${party(r.caseId)}`;
    case "sheet": return "The worksheet";
    case "intake": return `The form of ${r.organisation}`;
    case "guest": return `The request of ${r.name}`;
    case "wording": return `The sentence for ${r.channel}`;
    case "contact": return String(r.email);
    case "profile": case "bounce": case "pause": case "buyer": return `A note about ${who(r.id === undefined || kind !== "profile" ? r.contactId : r.id)}`;
    case "merge": return `Joining two records of ${who(r.keep)}`;
    case "page": return String(r.url);
    case "report": case "choice": case "touch": return `${kind === "report" ? "The figures" : kind === "choice" ? "The decision" : "A step to an order"} for ${placementName(r.placementId)}`;
    case "import": return `The list from ${r.source}`;
    case "model": return "The rule of attribution";
    case "ruling": return `The decision about order ${r.order}`;
    case "count": return "The ticket count";
    case "run": return `The send list of ${audience.messages.find((m) => m.id === r.messageId)?.name ?? "a message"}`;
    case "pitch": return `The contact with ${press.journalists.find((j) => j.id === r.journalistId)?.name ?? "a journalist"}`;
    case "conversation": return `The conversation with ${r.guest || "a guest"}`;
    case "example": return `The answer to ${String(r.question).slice(0, 80)}`;
    case "desk": return "The opening hours";
    default: return String(r.name ?? r.title ?? "");
  }
}
function nameOf(e: BusinessEntry): string {
  if (isGrowthKind(e.kind)) return growthName(e.kind, e.record as GrowthRecord);
  if (e.kind === "case") return `The case of ${e.record.party}`;
  if (e.kind === "booking") return `The booking of ${e.record.artist}`;
  if (e.kind === "approval" || e.kind === "cue") return `${e.record.title}, for ${artistOf(e.record.bookingId)},`;
  if (e.kind === "output") return `The screens on ${e.record.stage}`;
  if (e.kind === "order") return `Order ${e.record.code}`;
  if (e.kind === "vendor") return e.record.name;
  if (e.kind === "purchase") return e.record.title;
  return siteName(e as SiteEntry);
}
/** An application with its person and the case that it opened. */
const applicationsWith = (kind: string, key: string) => getAllHiring().applications.filter((a) => (kind === "application" ? a.id : kind === "case" ? a.caseId : a.candidateId) === key);
/** A won deal and an accepted form open a case. */
const dealsWith = (caseId: string) => { const { opportunities, intakes } = getGrowth().commercial; return [...opportunities.filter((o) => o.deal?.caseId === caseId).map((o) => businessId("opportunity", o.id)), ...intakes.filter((i) => i.caseId === caseId).map((i) => businessId("intake", i.id))]; };
/** Companies that were joined or separated, with the opportunities that moved. */
function joinWith(kind: string, key: string): string[] {
  const { joins = [], opportunities } = getGrowth().commercial;
  const near = joins.filter((j) => (kind === "join" ? j.id === key : kind === "company" ? j.keep === key || j.other.id === key : j.moved.includes(key)));
  const last = near.toSorted((a, b) => (a.undone?.at ?? a.at).localeCompare(b.undone?.at ?? b.at)).at(-1);
  return last ? [businessId("join", last.id), businessId("company", last.keep), businessId("company", last.other.id), ...opportunities.filter((o) => last.moved.includes(o.id)).map((o) => businessId("opportunity", o.id))].filter((x) => x !== businessId(kind as "join", key)) : [];
}
/** An agreed offer and its case, a purchase and its orders, an application and its person, or a pass and the one it replaces. */
function together(id: string): string[] {
  const { artists: { bookings }, purchasing: { orders }, production: { nominations } } = now(), at = id.indexOf(":"), kind = id.slice(0, at), key = id.slice(at + 1);
  // Nobody is saved without something they may open.
  if (kind === "outsider") return getGrowth().portal.accesses.filter((a) => a.contactId === key).map((a) => businessId("access", a.id));
  if (kind === "access") return getGrowth().portal.accesses.flatMap((a) => (a.id === key ? [businessId("outsider", a.contactId)] : []));
  if (kind === "nomination") return nominations.flatMap((n) => (n.id === key && n.replaces ? [businessId("nomination", n.replaces)] : n.replaces === key ? [businessId("nomination", n.id)] : []));
  const applied = kind === "application" || kind === "case" || kind === "candidate" ? applicationsWith(kind, key) : [];
  if (applied.length || kind === "candidate" || kind === "application")
    return [...new Set(applied.flatMap((a) => [businessId("application", a.id), businessId("candidate", a.candidateId), ...(a.caseId ? [businessId("case", a.caseId)] : [])]))].filter((x) => x !== id);
  if (kind === "booking") return bookings.flatMap((b) => (b.id === key && b.caseId ? [businessId("case", b.caseId)] : []));
  if (kind === "case") return [...bookings.flatMap((b) => (b.caseId === key ? [businessId("booking", b.id)] : [])), ...dealsWith(key)];
  if (kind === "opportunity" || kind === "intake") { const { opportunities, intakes } = getGrowth().commercial, caseId = kind === "intake" ? intakes.find((i) => i.id === key)?.caseId : opportunities.find((o) => o.id === key)?.deal?.caseId; return [...(caseId ? [businessId("case", caseId)] : []), ...(kind === "opportunity" ? joinWith(kind, key) : [])]; }
  if (kind === "join" || kind === "company") return joinWith(kind, key);
  if (kind === "purchase") return orders.filter((o) => o.purchaseId === key).map((o) => businessId("order", o.id));
  if (kind !== "order") return [];
  const purchaseId = orders.find((o) => o.id === key)?.purchaseId;
  return purchaseId ? [businessId("purchase", purchaseId), ...orders.filter((o) => o.purchaseId === purchaseId && o.id !== key).map((o) => businessId("order", o.id))] : [];
}
/** A line of the history with what it is about, and goods with the sale, transfer or count that moved them. */
function moneyWith(id: string): string[] {
  const { finance, merchandise } = getGrowth(), at = id.indexOf(":"), kind = id.slice(0, at), key = id.slice(at + 1);
  if (kind === "ledgernote") return finance.log.find((x) => x.id === key)?.of ?? [];
  if (kind === "posting") { const source = merchandise.movements.find((m) => m.batch === key)?.source; return source ? [source, ...moneyWith(source)] : []; }
  if (["till", "transfer", "stockcount"].includes(kind)) return [...new Set(merchandise.movements.flatMap((m) => (m.source === id && m.batch ? [businessId("posting", m.batch)] : [])))];
  return finance.log.flatMap((x) => (x.id && x.of?.includes(id) ? [businessId("ledgernote", x.id)] : []));
}
/** What one step changed in several records: sets that changed places, control with its open incidents, an interview with its application. */
function atOnce(id: string): string[] {
  if (isMoneyKind(id.slice(0, id.indexOf(":")))) return moneyWith(id);
  const at = id.indexOf(":"), kind = id.slice(0, at), key = id.slice(at + 1), { incidents, handovers } = getProduction(), { slots } = getAllHiring();
  // A deal ends together with its case, and companies join or part together with their opportunities.
  if (kind === "opportunity" || kind === "join" || kind === "company") return together(id);
  if (kind === "case") return dealsWith(key);
  // Only when somebody takes control. An incident never waits for a handover that may be refused.
  if (kind === "handover") { const h = handovers.find((x) => x.id === key); return h?.taken && h.from ? incidents.filter((i) => i.scope === h.scope && i.updates.some((u) => u.at === h.taken)).map((i) => businessId("incident", i.id)) : []; }
  if (kind === "incident") { const i = incidents.find((x) => x.id === key); return handovers.filter((h) => h.taken && h.from && h.scope === i?.scope && i.updates.some((u) => u.at === h.taken)).map((h) => businessId("handover", h.id)); }
  if (kind === "application") return slots.filter((s) => s.applicationId === key).map((s) => businessId("slot", s.id));
  if (kind === "slot") return slots.flatMap((s) => (s.id === key && s.applicationId ? [businessId("application", s.applicationId)] : []));
  return kind !== "booking" ? [] : [...new Set(getArtists().bookings.find((b) => b.id === key)?.history.flatMap((h) => (h.swap ? [businessId("booking", h.swap)] : [])))];
}
/** The record that it belongs to. */
function parentOf(e: BusinessEntry): string | null {
  if (isGrowthKind(e.kind)) { const up = ownerOf(e.kind, e.record); return up && businessId(up[0], up[1]); }
  switch (e.kind) {
    case "approval": case "cue": case "plan": return businessId("booking", e.record.bookingId);
    case "order": return businessId("purchase", e.record.purchaseId);
    case "organisation": return businessId("category", e.record.categoryId);
    case "nomination": return businessId("organisation", e.record.organisationId);
    case "deal": return businessId("vendor", e.record.vendorId);
    case "application": case "slot": return businessId("vacancy", e.record.vacancyId);
    case "shift": return e.record.caseId && businessId("case", e.record.caseId);
    case "hours": return businessId("shift", e.record.shiftId);
    default: return null;
  }
}
/** Everything that has to be there first. */
function needs(e: BusinessEntry): string | string[] | null {
  if (!isGrowthKind(e.kind)) return parentOf(e);
  const s = getGrowth(), up = growthNeeds(e.kind, e.record).map((n) => { const [kind, id] = asProduct(s, n); return businessId(kind as GrowthKind, id); });
  // Payments of one record follow each other, so that nobody pays it twice in the same moment.
  const { key, nth } = e.record as GrowthRecord;
  return [...new Set([...up, ...(e.kind === "payment" ? s.finance.payments.filter((p) => p.key === key && (p.nth ?? 0) < (nth as number)).map((p) => businessId("payment", p.id)) : [])])];
}
const within = (id: string) => all().filter((e) => (isMoneyKind(e.kind) ? needs(e)!.includes(id) : !["deal", "shift", "organisation"].includes(e.kind) && parentOf(e) === id)).map((e) => e.id);
/** These mean something only when everybody has them: a released time, control, a decision, a pass, a promise to a person. */
const ONLY_SHARED: string[] = ["release", "handover", "offline", "decision", "batch", "nomination", "application", "slot", "shift", "hours", "deadline",
  "company", "join", "opportunity", "agreement", "intake", "wording", "contact", "profile", "merge", "bounce", "pause", "buyer", "choice", "touch", "model", "ruling", "count", "run", "pitch", ...MONEY_KINDS, ...PORTAL_KINDS, ...MEDIA_KINDS, ...CREATIVE_KINDS];
function refusedNew(e: BusinessEntry): string {
  if (!ONLY_SHARED.includes(e.kind)) return "It stays in this browser only.";
  // What was added to a refused company or person goes with it.
  const gone = new Set([e.id, ...(isGrowthKind(e.kind) ? within(e.id).filter((x) => !sync.isKnown(x)) : [])]);
  setAll(all().filter((x) => !gone.has(x.id)));
  return "";
}
const hiddenIn = (e: BusinessEntry) => ("hidden" in e.record ? e.record.hidden : undefined);

const sync = createRecordSync<BusinessEntry, SavedBusiness>({
  key: "fon-business-sync-v1", url: "/api/business", afterTyping: 800, lookAgain: 30_000,
  all, setAll, name: nameOf, isShared: (e) => isSharedBusiness(e, now(), getEpisodes()), toInput: toBusinessInput, fromSaved: toBusinessEntry, onChange: onBusinessChange, together, atOnce,
  // Somebody's rights changed, so they now see more or less of the same version. Or others confirmed a timetable in the same moment.
  differs: (saved, here) => hiddenIn(saved) !== hiddenIn(here) || (saved.kind === "release" && here.kind === "release" && saved.record.acks.length !== here.record.acks.length),
  parent: needs, within, join: "careful",
  refusedNew,
  onSwitch: keepApart("fon-business-kept-v1", all, setAll),
});
/** Starts for one person. Call the answer to stop. */
export const syncBusiness = sync.start;
/** Contracts and prices do not stay on a device after somebody signs out. */
export const forgetBusiness = sync.forget;
