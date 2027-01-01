/**
 * What each figure in a report means and how it is worked out. A figure is read from the module that owns it, with the same rules as there.
 * Change `version` whenever the calculation or the meaning changes. Saved reports keep the version they used.
 */
import { ADVANCING, advanced, caseOf, STATUS, statusOf } from "./artists";
import { wants, type Person } from "./audience";
import { benefitDone } from "./commercial";
import { commissions, credits, modelOf, ordersOf } from "./credit";
import { cashOf, earned, rateOf, reportOf, type Finance, type Sale } from "./finance";
import { readiness as crewReadiness, type Hiring } from "./hiring";
import { lastImport, spentOn, type Marketing } from "./marketing";
import { reportOf as shopReport, type Merchandise } from "./merchandise";
import { cents, sum } from "./money";
import { obligations, openParts, type Obligation, type Sources } from "./obligations";
import { evaluate } from "./plan";
import { conflicts, conflictText, lastRelease, openIncidents, timetable, unreleased, waitingAcks } from "./production";
import { cleared, GATES, gateState, stateOf } from "./readiness";
import { needsPerson, type Service } from "./service";
import { planOf } from "./setup";
import { addDays, formatDate, personName, type Scope } from "./work";

export const REPORTS = [
  { id: "tickets", label: "Tickets and entry", what: "Orders, tickets, refunds, entry and ticket income" },
  { id: "marketing", label: "Marketing performance", what: "Spending on ads, clicks and the sales we can trace" },
  { id: "audience", label: "Audience and return", what: "People we may write to, and buyers who came back" },
  { id: "partners", label: "Partner performance", what: "Sponsors from first talks to money received, benefits and commission" },
  { id: "finance", label: "Finance", what: "Plan, agreed and paid amounts, late payments and cash" },
  { id: "readiness", label: "Production readiness", what: "Documents, opening decisions and the timetable" },
  { id: "people", label: "Artists and crew", what: "Confirmed artists, their preparation, and crew places" },
  { id: "live", label: "Live operations", what: "Incidents, timetable changes and guests who wait" },
  { id: "merchandise", label: "Merchandise", what: "Sold, returned and remaining goods" },
] as const;
export type ReportId = (typeof REPORTS)[number]["id"];

/** Where figures come from. Everything but the portal's own records arrives as a list that somebody adds. */
export const SOURCES = [
  { id: "orders", label: "Ticket orders", fn: "Budgets, cash & settlements", href: "/sales", ownerId: "finance-lead" },
  { id: "touches", label: "Steps before an order", fn: "Attribution", href: "/attribution", ownerId: "marketing-lead" },
  { id: "ads", label: "Ad reports", fn: "Ads & decisions", href: "/ads", ownerId: "marketing-lead" },
  { id: "scans", label: "Entrance scans", fn: "Dashboards & reporting", href: "/reports?view=sources", ownerId: "production-lead" },
] as const;
export type SourceId = (typeof SOURCES)[number]["id"];

/** One ticket shown at the entrance. The same ticket can be scanned many times. */
export type Scan = { scope: Scope; id: string; order: string; ticket: string; person: string; time: string; /** The list it came with. Missing in the samples. */ batch?: string };
export type Off = { id?: string; scope: Scope; source: SourceId; reason: string; by: string; at: string; back: string | null };
export type Data = { f: Finance; src: Sources; merch: Merchandise; people: Person[]; mayMail: (p: Person, scope: Scope) => boolean; service: Service; scans: Scan[]; off: Off[]; today: string };
export type Query = { scope: Scope; from: string | null; to: string | null; channel: string };

export type Rec = { id: string; label: string; value: number | null; href: string };
export type Goal = { value: number; label: string; /** The day it has to be reached. Null means always. */ due: string | null };
type Raw = { value: number | null; records: Rec[]; /** There is nothing to measure, which is not a zero. */ empty?: string; missing?: string[]; goal?: Goal };
export type Unit = "count" | "eur" | "percent" | "times";
export type Metric = {
  id: string; report: ReportId; name: string; question: string; owner: string; unit: Unit; counts: string; per: string; leavesOut: string; sources: SourceId[];
  /** The function a person must be able to read. Amounts also need Financial details. */
  fn: string; href: string; better: "more" | "less" | ""; period: boolean; channel: boolean; version: number;
  read: (d: Data, q: Query) => Raw;
};

/* ---------- Helpers ---------- */

const inPeriod = (q: Query, day: string) => (!q.from || day >= q.from) && (!q.to || day <= q.to);
const add = (records: Rec[]) => sum(records.map((r) => r.value ?? 0));
const total = (records: Rec[], more: Partial<Raw> = {}): Raw => ({ value: add(records), records, ...more });
const count = (records: Omit<Rec, "value">[], more: Partial<Raw> = {}): Raw => total(records.map((r) => ({ ...r, value: 1 })), more);
const share = (records: Rec[], empty: string, more: Partial<Raw> = {}): Raw => (records.length ? { value: Math.round((add(records) / records.length) * 1000) / 10, records, ...more } : { value: null, records, empty });
const NONE: Goal = { value: 0, label: "Should be none", due: null };
const ALL = (due: string): Goal => ({ value: 100, label: "All, by the event", due });
const episodeOf = (d: Data, scope: Scope) => d.src.episodes.find((e) => e.id === scope)!;
/** Until the event has a date, a goal for that day is shown but nobody is late. */
const NO_DAY = "9999-12-31";
const eventDay = (d: Data, scope: Scope) => episodeOf(d, scope).date ?? NO_DAY;
export const hasDay = (g: Pick<Goal, "due">) => !!g.due && g.due !== NO_DAY;
/** Everything is shown in EUR at the rate of the event. An amount without a rate is named, never counted as zero. */
function money(d: Data, scope: Scope, list: { id: string; label: string; amount: number; currency: string; href: string }[], more: Partial<Raw> = {}): Raw {
  const records = list.map(({ amount, currency, ...r }) => { const rate = rateOf(d.f, scope, currency); return { ...r, value: rate === null ? null : cents(amount * rate) }; });
  const noRate = [...new Set(list.filter((x) => rateOf(d.f, scope, x.currency) === null).map((x) => x.currency))];
  return total(records, { ...more, missing: [...(more.missing ?? []), ...noRate.map((c) => `${c} has no exchange rate, so these amounts are left out`)] });
}
const sales = (d: Data, q: Query, kind?: Sale["kind"]) => d.f.sales.filter((x) => x.scope === q.scope && x.stream === "tickets" && (!kind || x.kind === kind) && inPeriod(q, x.date));
const saleRec = (x: Sale, value: number): Rec => ({ id: `${x.provider}/${x.ref}`, label: `${x.kind === "sale" ? "Order" : "Refund"} ${x.ref}, ${formatDate(x.date)}`, value, href: `/sales?episode=${x.scope}` });
/** The same list is asked for by many figures, and it is slow to put together. */
const ledgers = new WeakMap<Data, Map<Scope, Obligation[]>>();
export function ledger(d: Data, scope: Scope): Obligation[] {
  if (!ledgers.has(d)) ledgers.set(d, new Map());
  const mine = ledgers.get(d)!;
  if (!mine.has(scope)) mine.set(scope, obligations(d.f, d.src, scope, d.today));
  return mine.get(scope)!;
}
const debts = (d: Data, scope: Scope, test: (o: Obligation) => boolean, amount: (o: Obligation) => number) =>
  ledger(d, scope).filter(test).map((o) => ({ id: o.key, label: `${o.party}: ${o.title}`, amount: amount(o), currency: o.currency, href: `/finance?episode=${scope}&entry=${o.key}` })).filter((x) => x.amount);
const late = (d: Data, q: Query, dir: "out" | "in") => ledger(d, q.scope).filter((o) => o.dir === dir).flatMap((o) => openParts(o).filter((p) => p.due && d.today && p.due < d.today).map((p, i) => ({ id: `${o.key}:${i}`, label: `${o.party}: ${p.label}, due ${formatDate(p.due!)}`, amount: p.amount, currency: o.currency, href: `/finance?episode=${q.scope}&entry=${o.key}` })));
const channelOf = (m: Marketing, placementId: string) => m.placements.find((p) => p.id === placementId)?.channel ?? "";
const placementName = (m: Marketing, id: string) => m.placements.find((p) => p.id === id)?.title ?? id;
const adRows = (d: Data, q: Query) => d.src.marketing.ads.filter((x) => x.scope === q.scope && inPeriod(q, x.day) && (!q.channel || channelOf(d.src.marketing, x.placementId) === q.channel));
const byPlacement = (d: Data, q: Query) => [...new Set(adRows(d, q).map((x) => x.placementId))].map((id) => ({ id, rows: adRows(d, q).filter((x) => x.placementId === id) }));
const spend = (d: Data, q: Query) => {
  const gaps = adRows(d, q).filter((x) => x.spend === null).length;
  return money(d, q.scope, byPlacement(d, q).flatMap(({ id, rows }) => [...new Set(rows.map((x) => x.currency))].map((currency) => ({ id: `${id} ${currency}`, label: placementName(d.src.marketing, id), amount: sum(rows.filter((x) => x.currency === currency).map((x) => x.spend ?? 0)), currency, href: `/ads?episode=${q.scope}` }))), gaps ? { missing: [`${gaps} ad rows have no amount`] } : {});
};
const traced = (d: Data, q: Query) => {
  const m = d.src.marketing;
  return money(d, q.scope, credits(m, d.f.sales, q.scope, modelOf(m, q.scope)).filter((c) => inPeriod(q, c.order.date)).flatMap((c) => c.shares.filter((x) => !q.channel || channelOf(m, x.placementId) === q.channel).map((x) => ({ id: `${c.order.ref} ${x.placementId}`, label: `Order ${c.order.ref}, ${placementName(m, x.placementId)}`, amount: x.value, currency: c.order.currency, href: `/attribution?episode=${q.scope}` }))));
};
const won = (d: Data, scope: Scope) => d.src.commercial.opportunities.filter((o) => o.scope === scope && o.stage === "won" && o.deal && !o.deal.ended);
const bookings = (d: Data, scope: Scope) => d.src.artists.bookings.filter((b) => b.scope === scope && !b.ended);
const setsOf = (d: Data, scope: Scope) => timetable(d.src.production, d.src.artists, d.src.cases, d.today, scope);
const crewCases = (d: Data, scope: Scope) => d.src.cases.filter((c) => c.typeId === "crew" && c.scope === scope);
const hired = (h: Hiring, vacancyId: string) => h.applications.filter((a) => a.vacancyId === vacancyId && a.stage === "hired").length;
const shop = (d: Data, q: Query) => shopReport(d.merch, d.f, q.scope);
const units = (d: Data, q: Query, n: (x: ReturnType<typeof shop>["items"][number]) => number): Raw => { const { items } = shop(d, q); return items.length ? total(items.map((x) => ({ id: x.variantId, label: x.name, value: n(x), href: `/merchandise?episode=${q.scope}` }))) : { value: null, records: [], empty: "No goods have moved for this event" }; };
const valid = (d: Data, scope: Scope) => ordersOf(d.f.sales, scope).reduce((n, o) => n + o.tickets, 0);
const plannedVisitors = (d: Data, scope: Scope) => { const p = planOf(episodeOf(d, scope)); return Math.floor((p.capacity * p.attendance) / 100 + 1e-9); };
const entered = (d: Data, q: Query) => d.scans.filter((x) => x.scope === q.scope && inPeriod(q, x.time.slice(0, 10)));

/* ---------- The dictionary ---------- */

const FINANCE = "Budgets, cash & settlements";
const base = { per: "", leavesOut: "", sources: [] as SourceId[], better: "" as const, period: false, channel: false, version: 1 };
type Row = Pick<Metric, "id" | "name" | "question" | "unit" | "counts" | "read"> & Partial<Metric>;
const group = (report: ReportId, common: Pick<Metric, "owner" | "fn" | "href"> & Partial<Metric>, rows: Row[]): Metric[] => rows.map((r) => ({ ...base, ...common, report, ...r }));

export const METRICS: Metric[] = [
  ...group("tickets", { owner: "finance-lead", fn: "Ticket sales", href: "/tickets", sources: ["orders"], period: true, better: "more" }, [
    { id: "orders", name: "Paid orders", question: "How many times did somebody buy?", unit: "count", counts: "Every paid ticket order once, on the day of the sale", leavesOut: "Free tickets and shop orders. A refund does not remove the order", read: (d, q) => count(sales(d, q, "sale").map((x) => saleRec(x, 1))) },
    { id: "sold", name: "Tickets sold", question: "How many tickets did we issue for money?", unit: "count", counts: "All tickets in paid orders, before refunds", leavesOut: "Free and held tickets", read: (d, q) => total(sales(d, q, "sale").map((x) => saleRec(x, x.quantity))) },
    { id: "refunded", name: "Tickets refunded", question: "How many tickets came back?", unit: "count", better: "less", counts: "Tickets in refunds, on the day of the refund", read: (d, q) => total(sales(d, q, "refund").map((x) => saleRec(x, x.quantity))) },
    { id: "valid", name: "Tickets still valid", question: "How many paid tickets can enter?", unit: "count", counts: "Tickets sold minus tickets refunded", leavesOut: "Free and held tickets", read: (d, q) => { const plan = plannedVisitors(d, q.scope); return total(sales(d, q).map((x) => saleRec(x, x.kind === "sale" ? x.quantity : -x.quantity)), plan && !q.from && !q.to ? { goal: { value: plan, label: "Visitors in the plan", due: eventDay(d, q.scope) } } : {}); } },
    {
      id: "pace", name: "Sold in the last 7 days", question: "Do we sell fast enough?", unit: "count", period: false, counts: "Tickets sold minus refunded, today and the six days before", leavesOut: "Free tickets",
      read: (d, q) => {
        const e = episodeOf(d, q.scope);
        const week = { ...q, from: d.today ? addDays(d.today, -6) : null, to: d.today || null };
        const days = e.date && d.today ? (Date.parse(e.date) - Date.parse(d.today)) / 86_400_000 : 0;
        const left = plannedVisitors(d, q.scope) - valid(d, q.scope);
        return total(sales(d, week).map((x) => saleRec(x, x.kind === "sale" ? x.quantity : -x.quantity)), days > 0 && left > 0 ? { goal: { value: Math.ceil(left / Math.max(1, days / 7)), label: "Needed each week for the plan", due: null } } : {});
      },
    },
    { id: "scans", name: "Scans at the entrance", question: "How often was a ticket scanned?", unit: "count", owner: "production-lead", sources: ["scans"], better: "", counts: "Every scan, also of the same ticket", read: (d, q) => count(entered(d, q).map((x) => ({ id: x.id, label: `Ticket ${x.ticket}, ${formatDate(x.time.slice(0, 10))} ${x.time.slice(11, 16)}`, href: "/reports?view=sources" }))) },
    {
      id: "entries", name: "Tickets used", question: "How many tickets came in?", unit: "count", owner: "production-lead", sources: ["scans"], counts: "Every ticket once, however often it was scanned", leavesOut: "Guests without a ticket",
      read: (d, q) => {
        const list = entered(d, q);
        const over = ordersOf(d.f.sales, q.scope).filter((o) => new Set(list.filter((x) => x.order === o.ref).map((x) => x.ticket)).size > o.tickets).map((o) => `Order ${o.ref} has more used than valid tickets`);
        return count([...new Set(list.map((x) => x.ticket))].map((t) => ({ id: t, label: `Ticket ${t}`, href: "/reports?view=sources" })), { missing: over });
      },
    },
    { id: "visitors", name: "Different people", question: "How many people came?", unit: "count", owner: "production-lead", sources: ["scans"], counts: "Every named holder once", leavesOut: "Scans without a holder. They cannot be counted as people", read: (d, q) => { const list = entered(d, q); const named = [...new Set(list.map((x) => x.person).filter(Boolean))]; const open = new Set(list.filter((x) => !x.person).map((x) => x.ticket)).size; return list.length && !named.length ? { value: null, records: [], empty: "The scans do not say who used a ticket" } : count(named.map((p, i) => ({ id: p, label: `Holder ${i + 1}`, href: "/reports?view=sources" })), open ? { missing: [`${open} tickets have no holder`] } : {}); } },
    { id: "ticket-income", name: "Ticket income", question: "What did we earn from tickets?", unit: "eur", fn: FINANCE, href: "/sales", counts: "Price minus discount and tax, minus refunds, on the day of each", leavesOut: "Fees of the ticket shop", read: (d, q) => money(d, q.scope, sales(d, q).map((x) => ({ ...saleRec(x, 0), amount: earned(x), currency: x.currency }))) },
  ]),
  ...group("marketing", { owner: "marketing-lead", fn: "Performance", href: "/performance", period: true, channel: true }, [
    { id: "ad-spend", name: "Spent on ads", question: "What did ads cost?", unit: "eur", sources: ["ads"], fn: "Ads & decisions", href: "/ads", better: "less", counts: "Amounts from the ad reports, by the day of the report", leavesOut: "Agency fees and production costs", read: (d, q) => { const list = d.src.marketing.campaigns.filter((c) => c.scope === q.scope && c.ceiling !== null && spentOn(d.src.marketing, c).spend !== null); const limits = money(d, q.scope, list.map((c) => ({ id: c.id, label: c.name, amount: c.ceiling!, currency: c.currency, href: "" }))); return { ...spend(d, q), ...(list.length && !limits.missing?.length && !q.from && !q.to && !q.channel ? { goal: { value: limits.value!, label: "Limits of the campaigns", due: null } } : {}) }; } },
    { id: "clicks", name: "Clicks on ads", question: "Do people react to ads?", unit: "count", sources: ["ads"], fn: "Ads & decisions", href: "/ads", better: "more", counts: "Clicks from the ad reports", leavesOut: "Posts without paid ads", read: (d, q) => total(byPlacement(d, q).map(({ id, rows }) => ({ id, label: placementName(d.src.marketing, id), value: rows.reduce((n, x) => n + (x.clicks ?? 0), 0), href: `/ads?episode=${q.scope}` }))) },
    { id: "traced", name: "Sales with a known source", question: "What did our posts and ads bring?", unit: "eur", sources: ["orders", "touches"], fn: "Attribution", href: "/attribution", better: "more", counts: "Ticket income of orders with a known step before them, shared by the rule chosen in Attribution", leavesOut: "Orders without a known step. What an ad network claims is not used", read: traced },
    { id: "return", name: "Back for each 1 spent", question: "Is the money for ads worth it?", unit: "times", sources: ["orders", "touches", "ads"], fn: "Attribution", href: "/attribution", better: "more", counts: "Sales with a known source", per: "Spent on ads", leavesOut: "Fees and production costs", read: (d, q) => { const [a, b] = [traced(d, q), spend(d, q)]; const missing = [...(a.missing ?? []), ...(b.missing ?? [])]; return b.value ? { value: Math.round((a.value! / b.value) * 100) / 100, records: [{ id: "traced", label: "Sales with a known source, EUR", value: a.value, href: `/attribution?episode=${q.scope}` }, { id: "spend", label: "Spent on ads, EUR", value: b.value, href: `/ads?episode=${q.scope}` }], missing } : { value: null, records: [], empty: "Nothing was spent on ads" }; } },
    { id: "known", name: "Orders with a known source", question: "How much of the sales can we explain?", unit: "percent", sources: ["orders", "touches"], fn: "Attribution", href: "/attribution", better: "more", channel: false, counts: "Ticket orders with a known step before them", per: "All paid ticket orders", read: (d, q) => share(credits(d.src.marketing, d.f.sales, q.scope, modelOf(d.src.marketing, q.scope)).filter((c) => inPeriod(q, c.order.date)).map((c) => ({ id: c.order.ref, label: `Order ${c.order.ref}${c.shares.length ? "" : ", source not known"}`, value: c.shares.length ? 1 : 0, href: `/attribution?episode=${q.scope}` })), "No ticket orders in this period") },
  ]),
  ...group("audience", { owner: "marketing-lead", fn: "Audience CRM", href: "/audience", better: "more" }, [
    { id: "interested", name: "People who asked for news", question: "Who cares about this event?", unit: "count", counts: "People with an interest in this event, each once, whatever number of addresses", read: (d, q) => count(d.people.filter((p) => wants(p, q.scope)).map((p, i) => ({ id: p.id, label: p.name || `Person ${i + 1}`, href: "/audience" }))) },
    { id: "reachable", name: "May get email now", question: "How many can we write to?", unit: "percent", counts: "People we may send news to by email today", per: "People who asked for news", leavesOut: "People who left, paused or have no address", read: (d, q) => share(d.people.filter((p) => wants(p, q.scope)).map((p, i) => ({ id: p.id, label: p.name || `Person ${i + 1}`, value: d.mayMail(p, q.scope) ? 1 : 0, href: "/audience" })), "Nobody has asked for news of this event") },
    { id: "returned", name: "Buyers who came back", question: "Do people buy again?", unit: "percent", sources: ["orders"], counts: "Buyers of this event with a valid order for another event too", per: "Known buyers of this event", leavesOut: "Orders that are not joined to a person", read: (d, q) => share(d.people.filter((p) => p.orders.some((o) => o.valid && o.scope === q.scope)).map((p, i) => ({ id: p.id, label: p.name || `Person ${i + 1}`, value: p.orders.some((o) => o.valid && o.scope !== q.scope) ? 1 : 0, href: "/audience" })), "No order of this event is joined to a person") },
  ]),
  ...group("partners", { owner: "commercial-lead", fn: "Sponsor pipeline", href: "/sponsors", better: "more" }, [
    { id: "pipeline", name: "In talks", question: "What could still be signed?", unit: "eur", counts: "Value of open sponsor talks", leavesOut: "Won, lost and paused ones. This is not income", read: (d, q) => money(d, q.scope, d.src.commercial.opportunities.filter((o) => o.scope === q.scope && !["won", "lost", "paused"].includes(o.stage)).map((o) => ({ id: o.id, label: `${o.code} ${o.title}`, amount: o.value, currency: o.currency, href: `/sponsors?opportunity=${o.id}` }))) },
    { id: "contracted", name: "Won in money", question: "What was agreed?", unit: "eur", counts: "The money part of won deals", leavesOut: "Goods in exchange and services", read: (d, q) => { const plan = evaluate(planOf(episodeOf(d, q.scope))).income.sponsorship; return money(d, q.scope, won(d, q.scope).map((o) => ({ id: o.id, label: `${o.code} ${o.title}`, amount: o.proposals.find((p) => p.n === o.deal!.n)!.cash, currency: o.currency, href: `/fulfilment?opportunity=${o.id}` })), plan ? { goal: { value: plan, label: "Sponsorship in the plan", due: eventDay(d, q.scope) } } : {}); } },
    { id: "to-invoice", name: "May be invoiced", question: "What may we ask for now?", unit: "eur", fn: FINANCE, href: "/finance", counts: "Payments of won deals whose condition is met, paid ones too", leavesOut: "Which invoices were really sent, because the portal does not know it", read: (d, q) => money(d, q.scope, debts(d, q.scope, (o) => o.key.startsWith("sponsor:"), (o) => o.payable)) },
    { id: "collected", name: "Received from sponsors", question: "What is in the bank?", unit: "eur", fn: FINANCE, href: "/finance", counts: "Payments recorded in Finance for won deals", read: (d, q) => money(d, q.scope, debts(d, q.scope, (o) => o.key.startsWith("sponsor:"), (o) => o.paid)) },
    { id: "benefits", name: "Benefits delivered", question: "Did sponsors get what we promised?", unit: "percent", fn: "Sponsorship fulfilment", href: "/fulfilment", counts: "Benefits with proof the sponsor accepted, or which were given up", per: "All promised benefits", read: (d, q) => share(won(d, q.scope).flatMap((o) => o.deal!.benefits.map((b) => ({ id: `${o.id} ${b.id}`, label: `${o.title}: ${b.title}`, value: benefitDone(b) ? 1 : 0, href: `/fulfilment?opportunity=${o.id}` }))), "No deal is won yet", { goal: ALL(eventDay(d, q.scope)) }) },
    { id: "commission", name: "Commission of promoters", question: "What do we owe for sold tickets?", unit: "eur", owner: "marketing-lead", sources: ["orders"], fn: "Promoter & creator links", href: "/promoters", better: "", counts: "Commission on valid orders, after refunds", leavesOut: "Orders two promoters claim, and orders whose ticket type is not known but changes the rate", read: (d, q) => { const { list, disputed } = commissions(d.src.marketing, d.f.sales, q.scope); const unknown = new Set(list.flatMap((c) => c.waiting.map((w) => w.order.ref))).size; return money(d, q.scope, list.map((c) => ({ id: `${c.promoterId} ${c.currency}`, label: d.src.marketing.promoters.find((p) => p.id === c.promoterId)!.name, amount: c.due, currency: c.currency, href: `/promoters?episode=${q.scope}` })), { missing: [disputed.length ? `${disputed.length} orders are claimed by two promoters` : "", unknown ? `${unknown} orders wait for their ticket type` : ""].filter(Boolean) }); } },
  ]),
  ...group("finance", { owner: "finance-lead", fn: FINANCE, href: "/finance" }, [
    { id: "costs", name: "Costs agreed", question: "Do we stay inside the plan?", unit: "eur", better: "less", counts: "Everything we agreed to pay", leavesOut: "Costs in the plan that nobody has agreed yet", read: (d, q) => { const plan = evaluate(planOf(episodeOf(d, q.scope))).cost; return money(d, q.scope, debts(d, q.scope, (o) => o.dir === "out", (o) => o.amount), plan ? { goal: { value: plan, label: "Costs in the plan", due: null } } : {}); } },
    { id: "suppliers", name: "Agreed with suppliers", question: "How much is in orders?", unit: "eur", counts: "Open and finished supplier orders, after credits", leavesOut: "Cancelled orders", read: (d, q) => money(d, q.scope, debts(d, q.scope, (o) => o.key.startsWith("order:"), (o) => o.amount)) },
    { id: "paid", name: "Paid", question: "What has left the account?", unit: "eur", counts: "Payments recorded against costs", leavesOut: "Failed payments", read: (d, q) => money(d, q.scope, debts(d, q.scope, (o) => o.dir === "out", (o) => o.paid)) },
    { id: "late-out", name: "Late to pay", question: "Whom do we owe already?", unit: "eur", better: "less", counts: "Open parts whose day has passed", read: (d, q) => money(d, q.scope, late(d, q, "out"), { goal: NONE }) },
    { id: "late-in", name: "Late to receive", question: "Who owes us already?", unit: "eur", better: "less", counts: "Expected parts whose day has passed", read: (d, q) => money(d, q.scope, late(d, q, "in"), { goal: NONE }) },
    { id: "result", name: "Result so far", question: "Where would we be if nothing else happened?", unit: "eur", better: "more", counts: "Income that is agreed or sold, minus fees and agreed costs", leavesOut: "Everything that is only planned", read: (d, q) => { const tickets = sourceState(d, q.scope, "orders"); const r = reportOf(d.f, d.src, q.scope, d.today); const plan = evaluate(planOf(episodeOf(d, q.scope))); const line = (id: string, label: string, value: number): Rec => ({ id, label, value, href: `/budget?episode=${q.scope}` }); return { value: r.result, records: [...r.income.map((l) => line(`in ${l.id}`, l.label, l.committed)), line("fees", "Provider fees", -r.fees), ...r.lines.map((l) => line(`out ${l.id}`, l.label, -l.committed))].filter((x) => x.value), missing: [...r.noRate.map((c) => `${c} has no exchange rate, so these amounts are left out`), ...(tickets.state === "fresh" ? [] : [tickets.lastDay ? `Ticket orders are known up to ${formatDate(tickets.lastDay)}` : "No ticket orders have arrived"])], ...(plan.cost || plan.revenue ? { goal: { value: cents(plan.revenue - plan.cost), label: "Result in the plan", due: eventDay(d, q.scope) } } : {}) }; } },
    { id: "cash-need", name: "Money needed at the lowest point", question: "How much must we have ready?", unit: "eur", better: "less", counts: "The lowest balance of the cash plan, with real and planned payments", leavesOut: "Payments without a day", read: (d, q) => { const c = cashOf(d.f, d.src, q.scope, d.today, true); return { value: c.need, records: c.days.map((x) => ({ id: x.date, label: `Balance on ${formatDate(x.date)}`, value: x.balance, href: `/budget?episode=${q.scope}` })), missing: [...c.noRate.map((r) => `${r} has no exchange rate, so these amounts are left out`), ...(c.undated.length ? [`${c.undated.length} payments have no day`] : [])] }; } },
  ]),
  ...group("readiness", { owner: "production-lead", fn: "Readiness & documents", href: "/readiness" }, [
    { id: "documents", name: "Documents cleared", question: "May we open?", unit: "percent", better: "more", counts: "Required documents that were accepted and are valid, or are not needed", per: "All required documents", read: (d, q) => share(d.src.production.requirements.filter((r) => r.scope === q.scope).map((r) => ({ id: r.id, label: `${r.title}, ${stateOf(r, d.today)}`, value: cleared(r, d.today) ? 1 : 0, href: `/readiness?requirement=${r.id}` })), "No documents are required yet", { goal: ALL(eventDay(d, q.scope)) }) },
    { id: "documents-late", name: "Documents past their day", question: "What is already late?", unit: "count", better: "less", counts: "Required documents that are not cleared although their day has passed", read: (d, q) => count(d.src.production.requirements.filter((r) => r.scope === q.scope && r.due && d.today && r.due < d.today && !cleared(r, d.today)).map((r) => ({ id: r.id, label: `${r.title}, due ${formatDate(r.due!)}`, href: `/readiness?requirement=${r.id}` })), { goal: NONE }) },
    { id: "gates", name: "Opening decisions that stand", question: "Which decisions are made?", unit: "count", better: "more", fn: "Production overview", href: "/production", counts: "Decisions with a yes that is still supported by valid documents", per: "", read: (d, q) => total(GATES.map((g) => { const x = gateState(d.src.production, q.scope, g.id, d.today); return { id: g.id, label: `${g.label}${x.stale ? ", no longer supported" : ""}`, value: x.last?.go && !x.stale ? 1 : 0, href: "/production" }; })) },
    { id: "gates-stale", name: "Decisions without support", question: "Did something change after a yes?", unit: "count", better: "less", fn: "Production overview", href: "/production", counts: "Decisions with a yes whose documents are no longer valid", read: (d, q) => count(GATES.filter((g) => gateState(d.src.production, q.scope, g.id, d.today).stale).map((g) => ({ id: g.id, label: g.label, href: "/production" })), { goal: NONE }) },
    { id: "conflicts", name: "Clashes in the timetable", question: "Can the plan work?", unit: "count", better: "less", fn: "Stage scheduling", href: "/schedule", counts: "Pairs of entries that need the same stage or person at once", read: (d, q) => count(conflicts(setsOf(d, q.scope)).map((x, i) => ({ id: `${x.a.id} ${x.b.id} ${i}`, label: conflictText(x), href: "/schedule" })), { goal: NONE }) },
    { id: "unreleased", name: "Changes not released", question: "Does everybody have the same timetable?", unit: "count", better: "less", fn: "Stage scheduling", href: "/schedule", counts: "Differences between the timetable now and the last release", read: (d, q) => count(unreleased(d.src.production, setsOf(d, q.scope), q.scope).map((x) => ({ id: x.id, label: x.title, href: "/schedule" }))) },
  ]),
  ...group("people", { owner: "artist-liaison", fn: "Bookings", href: "/bookings", better: "more" }, [
    { id: "artists", name: "Artists confirmed", question: "Is the line-up safe?", unit: "percent", counts: "Bookings with a signed agreement", per: "All bookings that were not ended", read: (d, q) => share(bookings(d, q.scope).map((b) => { const st = statusOf(b, d.src.cases, d.today); return { id: b.id, label: `${b.artist}, ${STATUS[st].toLowerCase()}`, value: st === "confirmed" ? 1 : 0, href: `/bookings?booking=${b.id}` }; }), "No bookings yet", { goal: ALL(eventDay(d, q.scope)) }) },
    { id: "advancing", name: "Artist preparation done", question: "Do we have riders, travel and rooms?", unit: "percent", fn: "Advancing", href: "/advancing", counts: "Accepted parts of the preparation", per: `${ADVANCING.length} parts for each agreed artist`, read: (d, q) => share(bookings(d, q.scope).flatMap((b) => { const c = caseOf(b, d.src.cases); return c ? [{ id: b.id, label: b.artist, value: advanced(c) / ADVANCING.length, href: `/bookings?booking=${b.id}` }] : []; }), "No artist has an agreement yet", { goal: ALL(eventDay(d, q.scope)) }) },
    { id: "crew-places", name: "Crew places filled", question: "Do we have enough people?", unit: "percent", owner: "people-lead", fn: "Crew & freelancers", href: "/crew", counts: "People hired", per: "Places in published roles", read: (d, q) => { const list = d.src.hiring.vacancies.filter((v) => v.scope === q.scope && v.state !== "draft"); const places = list.reduce((n, v) => n + v.places, 0); const records = list.map((v) => ({ id: v.id, label: `${v.title}, ${v.places} ${v.places === 1 ? "place" : "places"}`, value: hired(d.src.hiring, v.id), href: `/crew?view=hiring&role=${v.id}` })); return places ? { value: Math.round((add(records) / places) * 1000) / 10, records, goal: ALL(eventDay(d, q.scope)) } : { value: null, records: [], empty: "No role is published yet" }; } },
    { id: "crew-ready", name: "Crew prepared", question: "Who can start work?", unit: "percent", owner: "people-lead", fn: "Contracts & onboarding", href: "/onboarding", counts: "People with a contract, badge, briefing and shift", per: "Everybody with a crew agreement", leavesOut: "Portal accounts, because there is no login yet", read: (d, q) => share(crewCases(d, q.scope).map((c) => { const open = crewReadiness(c, d.src.hiring).filter((x) => x.label !== "Access" && !x.done); return { id: c.id, label: `${c.party}${open.length ? `, missing: ${open.map((x) => x.label.toLowerCase()).join(", ")}` : ""}`, value: open.length ? 0 : 1, href: `/cases?case=${c.id}` }; }), "Nobody is hired yet", { goal: ALL(eventDay(d, q.scope)) }) },
  ]),
  ...group("live", { owner: "production-lead", fn: "Show day", href: "/show-day", better: "less" }, [
    { id: "incidents", name: "Open incidents", question: "What still needs somebody?", unit: "count", counts: "Incidents that nobody has closed", read: (d, q) => count(openIncidents(d.src.production, q.scope).map((x) => ({ id: x.id, label: `${x.code} ${x.title}, ${personName(x.ownerId)}`, href: "/show-day" })), { goal: NONE }) },
    { id: "unread", name: "People who have not seen the last timetable", question: "Does everybody know the change?", unit: "count", fn: "Stage scheduling", href: "/schedule", counts: "People affected by the last release who did not confirm it", read: (d, q) => { const r = lastRelease(d.src.production, q.scope); return r ? count(waitingAcks(r).map((p) => ({ id: p, label: personName(p), href: "/schedule" }))) : { value: null, records: [], empty: "No timetable was released yet" }; } },
    { id: "guests", name: "Guests waiting for an answer", question: "Do we answer guests?", unit: "count", owner: "marketing-lead", fn: "Customer service", href: "/service", counts: "Open conversations that need a person", read: (d, q) => count(d.service.conversations.filter((c) => c.scope === q.scope && needsPerson(c)).map((c) => ({ id: c.id, label: `${c.topic || "Question"}, ${c.inbox}`, href: `/service?conversation=${c.id}` }))) },
  ]),
  ...group("merchandise", { owner: "commercial-lead", fn: "Catalog, stock & orders", href: "/merchandise" }, [
    { id: "shop-sold", name: "Goods sold", question: "What sells?", unit: "count", better: "more", counts: "Pieces sold at the stands and online for this event", leavesOut: "Returns", read: (d, q) => units(d, q, (x) => x.sold) },
    { id: "shop-returned", name: "Goods returned", question: "What comes back?", unit: "count", better: "less", counts: "Returned pieces, good and damaged", read: (d, q) => units(d, q, (x) => x.returned + x.returnedDamaged) },
    { id: "shop-left", name: "Left at the stands", question: "What must go back to storage?", unit: "count", counts: "Good and damaged pieces at the stands of this event", leavesOut: "Storage and goods on the way", read: (d, q) => units(d, q, (x) => x.left + x.damaged) },
    { id: "shop-income", name: "Shop income", question: "What did goods bring?", unit: "eur", better: "more", counts: "Price minus discount, tax and refunds", leavesOut: "What the goods cost us, and fees", read: (d, q) => money(d, q.scope, shop(d, q).money.map((x) => ({ id: `${x.provider} ${x.currency}`, label: x.provider, amount: x.net, currency: x.currency, href: `/stand-sales?episode=${q.scope}` }))) },
  ]),
];
export const metric = (id: string) => METRICS.find((m) => m.id === id);

/* ---------- Sources ---------- */

/** A source that says nothing for three days may be broken. */
export const QUIET_DAYS = 3;
/** How often a figure gets new data. A list that comes later than this is shown as old. */
export const refreshText = (m: Pick<Metric, "sources">) => (m.sources.length ? `When a list is added, at least every ${QUIET_DAYS} days` : "At once, when a record in the portal changes");
export type SourceState = { id: SourceId; state: "fresh" | "old" | "off" | "none"; lastDay: string; reason: string };
export function sourceState(d: Data, scope: Scope, id: SourceId): SourceState {
  const days = id === "orders" ? d.f.sales.filter((x) => x.scope === scope && x.stream === "tickets").map((x) => x.date) : id === "scans" ? d.scans.filter((x) => x.scope === scope).map((x) => x.time.slice(0, 10)) : [lastImport(d.src.marketing, scope, id)?.lastDay ?? ""];
  const lastDay = days.toSorted().at(-1) ?? "";
  const off = d.off.findLast((x) => x.scope === scope && x.source === id && !x.back);
  if (off) return { id, state: "off", lastDay, reason: off.reason };
  if (!lastDay) return { id, state: "none", lastDay, reason: "" };
  // After the event nothing new is expected.
  const date = episodeOf(d, scope).date;
  const until = date && date < d.today ? date : d.today;
  return { id, state: until && lastDay < addDays(until, -QUIET_DAYS) ? "old" : "fresh", lastDay, reason: "" };
}

/* ---------- One figure ---------- */

/** `none`: the source never said anything. `empty`: there is nothing to measure. `hidden`: this person may not see it. A real zero is `ok`. */
export type Value = { id: string; state: "ok" | "partial" | "none" | "empty" | "hidden"; value: number | null; asOf: string; notes: string[]; records: Rec[]; goal: Goal | null };
export type May = (fn: string, scope: Scope, right: "read" | "finance") => boolean;
export const mayRead = (m: Metric, scope: Scope, may: May) => may(m.fn, scope, "read") && (m.unit !== "eur" && m.unit !== "times" ? true : may(m.fn, scope, "finance"));
export function measure(m: Metric, d: Data, q: Query, may: May): Value {
  const out = { id: m.id, value: null, asOf: d.today, notes: [] as string[], records: [], goal: null };
  if (!mayRead(m, q.scope, may)) return { ...out, state: "hidden", asOf: "" };
  const sources = m.sources.map((id) => sourceState(d, q.scope, id));
  const label = (s: SourceState) => SOURCES.find((x) => x.id === s.id)!.label;
  const silent = sources.filter((s) => !s.lastDay);
  const asOf = m.sources.length ? sources.map((s) => s.lastDay).toSorted()[0] : d.today;
  if (silent.length) return { ...out, state: "none", asOf: "", notes: silent.map((s) => `Nothing has arrived: ${label(s)}${s.reason ? `. ${s.reason}` : ""}`) };
  const raw = m.read(d, m.channel ? q : { ...q, channel: "" });
  const notes = [...sources.filter((s) => s.state === "off").map((s) => `${label(s)} does not work: ${s.reason}`), ...sources.filter((s) => s.state === "old").map((s) => `${label(s)} is older than ${QUIET_DAYS} days`), ...(raw.missing ?? [])];
  if (raw.empty) return { ...out, state: "empty", asOf, notes: [raw.empty, ...notes], records: raw.records };
  return { id: m.id, state: notes.length ? "partial" : "ok", value: raw.value, asOf, notes, records: raw.records, goal: raw.goal ?? null };
}
const plain = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });
export const unitText = (unit: Unit, n: number) => (unit === "eur" ? n.toLocaleString("en-IE", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }) : unit === "percent" ? `${plain(n)}%` : unit === "times" ? n.toLocaleString("en-GB", { maximumFractionDigits: 2 }) : plain(n));
export const EMPTY_TEXT = { none: "No data", empty: "Nothing to measure", hidden: "Hidden for your role" } as const;
export const valueText = (v: Pick<Value, "state" | "value">, unit: Unit) => (v.state === "ok" || v.state === "partial" ? unitText(unit, v.value ?? 0) : EMPTY_TEXT[v.state]);
