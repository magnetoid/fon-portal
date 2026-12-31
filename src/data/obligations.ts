/**
 * Everything FoN has to pay or receive, read from the record where it was agreed. Nothing is copied, so nothing can be posted twice.
 * Finance adds only what the other modules cannot know: payments, budget lines, days and exchange rates.
 */
import { deal as artistDeal, payments as artistPayments, statusOf, type Artists } from "./artists";
import type { Case } from "./cases";
import { commissions } from "./credit";
import { accountOf, paymentState, type Commercial } from "./commercial";
import type { Expense, Finance, Settlement } from "./finance";
import { workedHours, type Hiring } from "./hiring";
import type { Marketing } from "./marketing";
import { cents, sum } from "./money";
import { split, type StreamId } from "./plan";
import { amounts, commitment, current, liveInvoices, vendorById, type Purchasing } from "./purchases";
import type { Production } from "./production";
import { planOf, type Episode } from "./setup";
import { chargeOf } from "./site";
import { addDays, type Scope } from "./work";

export type Sources = { purchasing: Purchasing; artists: Artists; hiring: Hiring; production: Production; commercial: Commercial; cases: Case[]; episodes: Episode[]; marketing: Marketing };
export type Part = { label: string; amount: number; due: string | null };
export type Obligation = {
  key: string; scope: Scope; dir: "out" | "in"; party: string; title: string; category: string; currency: string;
  /** All that was agreed, and how much of it may move now. */
  amount: number; payable: number; invoiced: number; held: number; parts: Part[];
  /** For income only: which income of the plan it belongs to. */
  stream: StreamId | null; href: string; note: string;
  /** Who answers for it. */
  ownerId: string;
  /** Worked out by Finance. */
  paid: number; open: number; lines: { lineId: string; amount: number }[];
};
export { cents, sum };
export const lastSettled = (x: Settlement) => x.versions.at(-1);
export const openDisputes = (x: Settlement) => (x.disputes ?? []).filter((d) => !d.closed);

export const entryHref = (scope: Scope, key: string) => `/finance?episode=${scope}&entry=${key}`;

/** `coded` are the budget lines the buyer chose. Finance may place them differently. */
type Raw = Omit<Obligation, "paid" | "open" | "lines"> & { coded?: { lineId: string; amount: number }[] };
const LEAD = "finance-lead";
const dayCount = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;

function fromPurchases(s: Purchasing): Raw[] {
  return s.orders.map((o) => {
    const { ordered, payable, held } = commitment(o);
    const credited = sum(liveInvoices(o).flatMap((i) => i.credits.map((c) => c.amount)));
    const invoiced = o.cancelled ? 0 : sum(liveInvoices(o).map((i) => amounts({ ...current(o), lines: i.lines, freight: i.freight }).total));
    const v = vendorById(s, o.vendorId);
    const amount = o.cancelled ? 0 : Math.max(0, cents(Math.max(ordered, invoiced) - credited));
    const p = s.purchases.find((x) => x.id === o.purchaseId);
    // Freight, tax and credits are divided in the proportion of the goods.
    const lines = current(o).lines.filter((l) => l.quantity * l.price > 0), parts = lines.length ? split(amount, lines.map((l) => l.quantity * l.price)) : [];
    const codes = lines.map((l) => p?.codes?.[l.lineId] ?? "");
    const coded = [...new Set(codes)].filter(Boolean).map((lineId) => ({ lineId, amount: sum(parts.filter((_, n) => codes[n] === lineId)) }));
    return { ownerId: p?.ownerId ?? LEAD, coded, key: `order:${o.id}`, scope: o.scope, dir: "out", party: v.name, title: `Order ${o.code}`, category: v.category, currency: o.currency, amount, payable: o.cancelled ? 0 : payable, invoiced, held, parts: [{ label: "Order", amount, due: null }], stream: null, href: `/purchases?purchase=${o.purchaseId}&tab=orders`, note: held ? "Part of an invoice is held until the delivery is settled" : payable ? "" : "Payable after a matched invoice" };
  });
}
function fromArtists(s: Artists, cases: Case[], today: string): Raw[] {
  return s.bookings.filter((b) => artistDeal(b) && !b.ended).flatMap((b): Raw[] => {
    const parts = artistPayments(b).map((p) => ({ label: p.label, amount: p.amount, due: p.due }));
    if (!parts.length) return [];
    const amount = sum(parts.map((p) => p.amount));
    const signed = statusOf(b, cases, today) === "confirmed";
    return [{ ownerId: b.ownerId, key: `artist:${b.id}`, scope: b.scope, dir: "out", party: b.artist, title: `Booking ${b.code}`, category: "Artists", currency: artistDeal(b)!.terms.currency, amount, payable: signed ? amount : 0, invoiced: 0, held: 0, parts, stream: null, href: `/bookings?booking=${b.id}`, note: signed ? "" : "Payable after the contract is signed" }];
  });
}
/** Estimated from the agreed days. Only approved hours may be paid. */
function fromCrew(h: Hiring): Raw[] {
  return h.applications.filter((a) => a.stage === "hired" && a.caseId).flatMap((a): Raw[] => {
    const offer = a.offers.findLast((o) => o.answer === "accepted");
    const vacancy = h.vacancies.find((v) => v.id === a.vacancyId)!;
    if (!offer) return [];
    const done = h.hours.filter((x) => x.caseId === a.caseId && x.state === "approved");
    const zone = (id: string) => h.shifts.find((x) => x.id === id)?.zone ?? "Europe/Lisbon";
    const worked = offer.per === "fixed" ? (done.length ? offer.fee : 0) : offer.per === "day" ? offer.fee * new Set(done.map((x) => x.start.slice(0, 10))).size : offer.fee * done.reduce((n, x) => n + workedHours(x, zone(x.shiftId)), 0);
    const expected = offer.per === "fixed" ? offer.fee : offer.per === "day" ? offer.fee * dayCount(offer.start, offer.end) : 0;
    const payable = cents(worked + done.reduce((n, x) => n + x.expenses, 0));
    const amount = Math.max(cents(expected), payable);
    return [{ ownerId: vacancy.ownerId, key: `crew:${a.id}`, scope: vacancy.scope, dir: "out", party: h.candidates.find((c) => c.id === a.candidateId)!.name, title: vacancy.title, category: "Staff", currency: "EUR", amount, payable, invoiced: 0, held: 0, parts: [{ label: "Fee", amount, due: null }], stream: null, href: `/crew?view=hiring&role=${a.vacancyId}&application=${a.id}`, note: offer.per === "hour" && !done.length ? "Paid by the hour, so the amount is not known yet" : payable ? "" : "Payable after the hours are approved" }];
  });
}
function fromSponsors(s: Commercial, cases: Case[], today: string): Raw[] {
  return s.opportunities.filter((o) => o.deal && !o.deal.ended).flatMap((o) => o.deal!.payments.map((p): Raw => {
    const state = paymentState(o, p, cases, today);
    const due = p.when === "date" ? p.due : p.when === "signed" ? o.deal!.at.slice(0, 10) : null;
    return { ownerId: accountOf(s, o).ownerId, key: `sponsor:${o.id}:${p.id}`, scope: o.scope, dir: "in", party: accountOf(s, o).name, title: p.label, category: "Sponsorship", currency: o.currency, amount: p.amount, payable: state.ready ? p.amount : 0, invoiced: 0, held: 0, parts: [{ label: p.label, amount: p.amount, due }], stream: "sponsorship", href: `/fulfilment?opportunity=${o.id}`, note: state.ready ? "" : state.text };
  }));
}
function fromPlots(s: Production, purchasing: Purchasing): Raw[] {
  return s.deals.filter((d) => d.agreed && !d.ended).flatMap((d): Raw[] => {
    const charge = chargeOf(d);
    // Until the sales are known, only the part that is certain counts.
    const amount = charge ?? cents(d.rent + d.minimum);
    return amount || charge === null ? [{ ownerId: LEAD, key: `plot:${d.id}`, scope: d.scope, dir: "in", party: vendorById(purchasing, d.vendorId)?.name ?? "Trader", title: `Plot, ${d.sells || "trader"}`, category: "Traders", currency: d.currency, amount, payable: charge === null ? 0 : amount, invoiced: 0, held: 0, parts: [{ label: "Fee", amount, due: null }], stream: null, href: "/venue", note: charge === null ? "The share waits for the sales figures" : "" }] : [];
  });
}
function fromExpense(e: Expense, date: string | null): Raw {
  const amount = e.cancelled ? 0 : e.amount;
  return { ownerId: e.ownerId ?? LEAD, key: `expense:${e.id}`, scope: e.scope, dir: e.dir, party: e.party, title: e.title, category: e.category, currency: e.currency, amount, payable: e.approved ? amount : 0, invoiced: e.invoiced ? amount : 0, held: 0, stream: e.dir === "in" ? e.stream : null,
    parts: e.cancelled ? [] : e.parts.map((p) => ({ label: p.label, amount: p.amount, due: p.date ?? (p.day !== null && date ? addDays(date, p.day) : null) })), href: "", note: e.cancelled ? `Cancelled: ${e.cancelled}` : e.approved ? "" : "Waits for approval" };
}
function fromSettlement(x: Settlement): Raw[] {
  const v = lastSettled(x);
  const held = Math.min(v?.due ?? 0, sum(openDisputes(x).map((d) => d.amount)));
  return v ? [{ ownerId: LEAD, key: `settlement:${x.id}`, scope: x.scope, dir: "out", party: x.party, title: `Settlement, version ${v.n}`, category: "Partner shares", currency: x.currency, amount: v.due, payable: cents(v.due - held), invoiced: 0, held, parts: [{ label: "Share", amount: v.due, due: null }], stream: null, href: `/settlements?episode=${x.scope}`, note: held ? "Partly in dispute" : "" }] : [];
}
/** Only the approved part may be paid. When a refund lowers it after payment, the ledger shows what to recover. */
function fromPromoters(f: Finance, s: Marketing, scope: Scope): Raw[] {
  return commissions(s, f.sales, scope).list.filter((c) => c.due || c.approved).map((c) => ({ ownerId: LEAD, key: `commission:${c.promoterId}:${c.currency}`, scope, dir: "out", party: s.promoters.find((p) => p.id === c.promoterId)!.name, title: "Ticket commission", category: "Marketing", currency: c.currency, amount: c.due, payable: Math.min(c.approved, c.due), invoiced: 0, held: 0, parts: [{ label: "Commission", amount: c.due, due: null }], stream: null, href: `/promoters?episode=${scope}`, note: [c.approved < c.due ? "A part waits for approval" : "", c.waiting.length ? "Some orders wait for their ticket type" : ""].filter(Boolean).join(". ") }));
}

export function obligations(f: Finance, src: Sources, scope: Scope, today: string): Obligation[] {
  const episode = src.episodes.find((e) => e.id === scope), date = episode?.date ?? null;
  const costs = new Set(episode ? planOf(episode).costs.map((c) => c.id) : []);
  const raw = [...fromPurchases(src.purchasing), ...fromArtists(src.artists, src.cases, today), ...fromCrew(src.hiring), ...fromSponsors(src.commercial, src.cases, today), ...fromPlots(src.production, src.purchasing), ...f.expenses.map((e) => fromExpense(e, date)), ...f.settlements.flatMap(fromSettlement), ...fromPromoters(f, src.marketing, scope)].filter((o) => o.scope === scope);
  // Money that already moved stays visible, also when its agreement is gone.
  const lost = [...new Map(f.payments.filter((p) => p.scope === scope && !raw.some((o) => o.key === p.key)).map((p) => [p.key, p])).values()].map((p): Raw => ({ ownerId: LEAD, key: p.key, scope, dir: p.dir, party: p.party, title: p.title, category: "Ended agreements", currency: p.currency, amount: 0, payable: 0, invoiced: 0, held: 0, parts: [], stream: null, href: "", note: "The agreement has ended" }));
  return [...raw, ...lost].map(({ coded, ...o }) => {
    const link = f.links.find((l) => l.key === o.key);
    const paid = paidOn(f, o.key);
    let left = o.amount;
    const lines = (link?.lines ?? (coded ?? []).filter((l) => costs.has(l.lineId))).map((l) => { const amount = Math.min(l.amount, left); left = cents(left - amount); return { ...l, amount }; }).filter((l) => l.amount > 0);
    return { ...o, parts: o.parts.map((p) => ({ ...p, due: p.due ?? link?.due ?? null })), paid, open: cents(o.amount - paid), lines };
  });
}
/** Failed transfers never count. A correction is a second entry below zero. */
export const paidOn = (f: Finance, key: string) => sum(f.payments.filter((p) => p.key === key && !p.failed).map((p) => p.amount));
export type LedgerState = "committed" | "invoiced" | "partly" | "paid" | "recover" | "none";
export const LEDGER: Record<LedgerState, string> = { committed: "Committed", invoiced: "Invoiced", partly: "Partly paid", paid: "Paid", recover: "To recover", none: "Nothing due" };
export const ledgerState = (o: Obligation): LedgerState => (o.open < 0 ? "recover" : !o.amount && !o.paid ? "none" : !o.open ? "paid" : o.paid > 0 ? "partly" : o.invoiced ? "invoiced" : "committed");
/** What may move now. Money that comes in is accepted early too. */
export const mayMove = (o: Obligation) => (o.dir === "in" ? Math.max(0, o.open) : Math.max(0, cents(Math.min(o.payable, o.amount) - o.paid)));
/** The parts that are still open. Payments use up the earliest first. */
export function openParts(o: Obligation): Part[] {
  let used = Math.max(0, o.paid);
  return o.parts.toSorted((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9")).flatMap((p) => { const taken = Math.min(used, p.amount); used = cents(used - taken); return p.amount > taken ? [{ ...p, amount: cents(p.amount - taken) }] : []; });
}
