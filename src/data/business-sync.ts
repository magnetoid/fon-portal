"use client";

/** Keeps cases, bookings, purchases, production, hiring and shifts the same as in the database. */
import { getArtists, setArtists } from "./artists-store";
import { onBusinessChange } from "./business-changes";
import { getCases, setCases } from "./cases-store";
import { getAllHiring, setHiring } from "./people-store";
import { getProduction, setProduction } from "./production-store";
import { getPurchasing, setPurchasing } from "./purchases-store";
import { createRecordSync, keepApart } from "./record-sync";
import { getEpisodes } from "./setup-store";
import { businessEntries, businessId, isSharedBusiness, toBusiness, toBusinessEntry, toBusinessInput, type Business, type BusinessEntry, type SavedBusiness } from "./shared-business";
import type { SiteKind } from "./shared-production";

const now = (): Business => ({ cases: getCases(), artists: getArtists(), purchasing: getPurchasing(), production: getProduction(), hiring: getAllHiring() });
const all = () => businessEntries(now());
function setAll(entries: BusinessEntry[]) {
  const { cases, artists, purchasing, production, hiring } = toBusiness(entries);
  // The cases first, because the status of a booking is read from its case.
  setCases(cases); setPurchasing(purchasing); setArtists(artists); setProduction(production); setHiring(hiring);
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
function nameOf(e: BusinessEntry): string {
  if (e.kind === "case") return `The case of ${e.record.party}`;
  if (e.kind === "booking") return `The booking of ${e.record.artist}`;
  if (e.kind === "approval" || e.kind === "cue") return `${e.record.title}, for ${artistOf(e.record.bookingId)},`;
  if (e.kind === "output") return `The screens on ${e.record.stage}`;
  if (e.kind === "order") return `Order ${e.record.code}`;
  if (e.kind === "vendor") return e.record.name;
  if (e.kind === "purchase") return e.record.title;
  return siteName(e);
}
/** An application with its person and the case that it opened. */
const applicationsWith = (kind: string, key: string) => getAllHiring().applications.filter((a) => (kind === "application" ? a.id : kind === "case" ? a.caseId : a.candidateId) === key);
/** An agreed offer and its case, a purchase and its orders, an application and its person, or a pass and the one it replaces. */
function together(id: string): string[] {
  const { artists: { bookings }, purchasing: { orders }, production: { nominations } } = now(), at = id.indexOf(":"), kind = id.slice(0, at), key = id.slice(at + 1);
  if (kind === "nomination") return nominations.flatMap((n) => (n.id === key && n.replaces ? [businessId("nomination", n.replaces)] : n.replaces === key ? [businessId("nomination", n.id)] : []));
  const applied = kind === "application" || kind === "case" || kind === "candidate" ? applicationsWith(kind, key) : [];
  if (applied.length || kind === "candidate" || kind === "application")
    return [...new Set(applied.flatMap((a) => [businessId("application", a.id), businessId("candidate", a.candidateId), ...(a.caseId ? [businessId("case", a.caseId)] : [])]))].filter((x) => x !== id);
  if (kind === "booking") return bookings.flatMap((b) => (b.id === key && b.caseId ? [businessId("case", b.caseId)] : []));
  if (kind === "case") return bookings.flatMap((b) => (b.caseId === key ? [businessId("booking", b.id)] : []));
  if (kind === "purchase") return orders.filter((o) => o.purchaseId === key).map((o) => businessId("order", o.id));
  if (kind !== "order") return [];
  const purchaseId = orders.find((o) => o.id === key)?.purchaseId;
  return purchaseId ? [businessId("purchase", purchaseId), ...orders.filter((o) => o.purchaseId === purchaseId && o.id !== key).map((o) => businessId("order", o.id))] : [];
}
/** What one step changed in several records: sets that changed places, control with its open incidents, an interview with its application. */
function atOnce(id: string): string[] {
  const at = id.indexOf(":"), kind = id.slice(0, at), key = id.slice(at + 1), { incidents, handovers } = getProduction(), { slots } = getAllHiring();
  // Only when somebody takes control. An incident never waits for a handover that may be refused.
  if (kind === "handover") { const h = handovers.find((x) => x.id === key); return h?.taken && h.from ? incidents.filter((i) => i.scope === h.scope && i.updates.some((u) => u.at === h.taken)).map((i) => businessId("incident", i.id)) : []; }
  if (kind === "incident") { const i = incidents.find((x) => x.id === key); return handovers.filter((h) => h.taken && h.from && h.scope === i?.scope && i.updates.some((u) => u.at === h.taken)).map((h) => businessId("handover", h.id)); }
  if (kind === "application") return slots.filter((s) => s.applicationId === key).map((s) => businessId("slot", s.id));
  if (kind === "slot") return slots.flatMap((s) => (s.id === key && s.applicationId ? [businessId("application", s.applicationId)] : []));
  return kind !== "booking" ? [] : [...new Set(getArtists().bookings.find((b) => b.id === key)?.history.flatMap((h) => (h.swap ? [businessId("booking", h.swap)] : [])))];
}
/** The record that has to be there first. */
function parentOf(e: BusinessEntry): string | null {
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
/** These mean something only when everybody has them: a released time, control, a decision, a pass, a promise to a person. */
const ONLY_SHARED: string[] = ["release", "handover", "offline", "decision", "batch", "nomination", "application", "slot", "shift", "hours", "deadline"];
function refusedNew(e: BusinessEntry): string {
  if (!ONLY_SHARED.includes(e.kind)) return "It stays in this browser only.";
  setAll(all().filter((x) => x.id !== e.id));
  return "";
}
const hiddenIn = (e: BusinessEntry) => ("hidden" in e.record ? e.record.hidden : undefined);

const sync = createRecordSync<BusinessEntry, SavedBusiness>({
  key: "fon-business-sync-v1", url: "/api/business", afterTyping: 800, lookAgain: 30_000,
  all, setAll, name: nameOf, isShared: (e) => isSharedBusiness(e, now(), getEpisodes()), toInput: toBusinessInput, fromSaved: toBusinessEntry, onChange: onBusinessChange, together, atOnce,
  // Somebody's rights changed, so they now see more or less of the same version. Or others confirmed a timetable in the same moment.
  differs: (saved, here) => hiddenIn(saved) !== hiddenIn(here) || (saved.kind === "release" && here.kind === "release" && saved.record.acks.length !== here.record.acks.length),
  parent: parentOf,
  within: (id) => all().filter((e) => !["deal", "shift", "organisation"].includes(e.kind) && parentOf(e) === id).map((e) => e.id),
  refusedNew,
  onSwitch: keepApart("fon-business-kept-v1", all, setAll),
});
/** Starts for one person. Call the answer to stop. */
export const syncBusiness = sync.start;
/** Contracts and prices do not stay on a device after somebody signs out. */
export const forgetBusiness = sync.forget;
