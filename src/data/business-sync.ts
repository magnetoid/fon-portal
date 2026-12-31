"use client";

/** Keeps cases, bookings, suppliers and purchases the same as in the database. */
import { getArtists, setArtists } from "./artists-store";
import { onBusinessChange } from "./business-changes";
import { getCases, setCases } from "./cases-store";
import { getPurchasing, setPurchasing } from "./purchases-store";
import { createRecordSync, keepApart } from "./record-sync";
import { getEpisodes } from "./setup-store";
import { businessEntries, businessId, isSharedBusiness, toBusiness, toBusinessEntry, toBusinessInput, type Business, type BusinessEntry, type SavedBusiness } from "./shared-business";

const now = (): Business => ({ cases: getCases(), artists: getArtists(), purchasing: getPurchasing() });
const all = () => businessEntries(now());
function setAll(entries: BusinessEntry[]) {
  const { cases, artists, purchasing } = toBusiness(entries);
  // The cases first, because the status of a booking is read from its case.
  setCases(cases); setPurchasing(purchasing); setArtists(artists);
}
const artistOf = (bookingId: string) => getArtists().bookings.find((b) => b.id === bookingId)?.artist ?? "an artist";
function nameOf(e: BusinessEntry): string {
  if (e.kind === "case") return `The case of ${e.record.party}`;
  if (e.kind === "booking") return `The booking of ${e.record.artist}`;
  if (e.kind === "approval" || e.kind === "cue") return `${e.record.title}, for ${artistOf(e.record.bookingId)},`;
  if (e.kind === "output") return `The screens on ${e.record.stage}`;
  if (e.kind === "order") return `Order ${e.record.code}`;
  return e.kind === "vendor" ? e.record.name : e.record.title;
}
/** An agreed offer and its case, or a purchase and its orders. */
function together(id: string): string[] {
  const { artists: { bookings }, purchasing: { orders } } = now(), [kind, key] = id.split(":");
  if (kind === "booking") return bookings.flatMap((b) => (b.id === key && b.caseId ? [businessId("case", b.caseId)] : []));
  if (kind === "case") return bookings.flatMap((b) => (b.caseId === key ? [businessId("booking", b.id)] : []));
  if (kind === "purchase") return orders.filter((o) => o.purchaseId === key).map((o) => businessId("order", o.id));
  if (kind !== "order") return [];
  const purchaseId = orders.find((o) => o.id === key)?.purchaseId;
  return purchaseId ? [businessId("purchase", purchaseId), ...orders.filter((o) => o.purchaseId === purchaseId && o.id !== key).map((o) => businessId("order", o.id))] : [];
}
/** Two sets that changed places. One after the other, the first would land on the time of the second. */
const atOnce = (id: string) => { const [kind, key] = id.split(":"); return kind !== "booking" ? [] : [...new Set(getArtists().bookings.find((b) => b.id === key)?.history.flatMap((h) => (h.swap ? [businessId("booking", h.swap)] : [])))]; };
const hiddenIn = (e: BusinessEntry) => ("hidden" in e.record ? e.record.hidden : undefined);

const sync = createRecordSync<BusinessEntry, SavedBusiness>({
  key: "fon-business-sync-v1", url: "/api/business", afterTyping: 800, lookAgain: 30_000,
  all, setAll, name: nameOf, isShared: (e) => isSharedBusiness(e, now(), getEpisodes()), toInput: toBusinessInput, fromSaved: toBusinessEntry, onChange: onBusinessChange, together, atOnce,
  // Somebody's rights changed, so they now see more or less of the same version.
  differs: (saved, here) => hiddenIn(saved) !== hiddenIn(here),
  parent: (e) => (e.kind === "approval" || e.kind === "cue" ? businessId("booking", e.record.bookingId) : e.kind === "order" ? businessId("purchase", e.record.purchaseId) : null),
  within: (id) => all().filter((e) => ((e.kind === "approval" || e.kind === "cue") && businessId("booking", e.record.bookingId) === id) || (e.kind === "order" && businessId("purchase", e.record.purchaseId) === id)).map((e) => e.id),
  refusedNew: () => "It stays in this browser only.",
  onSwitch: keepApart("fon-business-kept-v1", all, setAll),
});
/** Starts for one person. Call the answer to stop. */
export const syncBusiness = sync.start;
/** Contracts and prices do not stay on a device after somebody signs out. */
export const forgetBusiness = sync.forget;
