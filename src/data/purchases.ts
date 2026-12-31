/**
 * Purchasing: request, approval, quotes, orders, receiving and the invoice match.
 * Quotes and order versions are never changed, only added. What may be paid is worked out from accepted quantities, never typed in.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import { money } from "./artists";
import { PARTY, type Act, type Hidden, type HistoryEntry, type Side } from "./cases";
import { codeOf, nextId } from "./numbering";
import { formatDate, personName, safeLink, type Department, type Scope } from "./work";

/* ---------- Records ---------- */

/** One supplier for every episode. Prices and terms live in the purchase. */
export type Decision = { ok: boolean; note: string; by: string; at: string };
/** `review` is there once somebody at FoN read it. */
export type VendorDocument = { id: string; title: string; link: string; until: string | null; review?: Decision };
/** `decisions` say whether FoN works with this company. The last one counts. */
export type Vendor = { id: string; name: string; category: string; contact: string; email: string; city: string; documents: VendorDocument[]; decisions?: Decision[]; hidden?: Hidden };
export const VENDOR_CATEGORIES = ["Sound and light", "Staging", "Print and signage", "Merchandise", "Food and drinks", "Transport", "Security", "Other"].map((c) => ({ id: c, label: c }));

export type Line = { id: string; item: string; quantity: number; unit: string; spec: string; criteria: string };
/** `freight` is a separate price, or part of the unit prices. */
export type Terms = { currency: string; freight: number | "included"; taxIncluded: boolean; taxRate: number; leadDays: number | null; validUntil: string | null; terms: string; note: string; link: string };
export type QuoteLine = { lineId: string; quantity: number; price: number };
export type Quote = Terms & { n: number; at: string; by: string; spec: number; lines: QuoteLine[] };
/** The buyer wants a changed quote. `n` is the version they read, so the next version answers it. */
export type QuoteRequest = { n: number; text: string; until: string; by: string; at: string };
export type Invite = { vendorId: string; at: string; deadline: string; quotes: Quote[]; messages: { id: string; by: string; at: string; text: string }[]; withdrawn: boolean; requests?: QuoteRequest[] };
export type Purchase = {
  id: string; code: string; scope: Scope; title: string; kind: "goods" | "service"; department: Department; ownerId: string; approverId: string; site: string; needBy: string | null;
  /** In EUR before tax. Orders together cannot go over it. */
  budget: number | null; link: string; lines: Line[];
  /** Grows with every change of the specification. Approvals and quotes belong to one version. */
  spec: number; state: "draft" | "submitted" | "approved" | "returned"; note: string; approved: { spec: number; budget: number; by: string; at: string } | null;
  invites: Invite[]; rates: Record<string, number>; closed: string; history: HistoryEntry[];
  /** The artist it is for, and the version of the rider it was worked out from. */
  forBooking?: string; rider?: number;
  /** The budget line of each purchase line. Changing it needs no new approval, because nothing else changes. */
  codes?: Record<string, string>;
  hidden?: Hidden;
};

export type OrderLine = QuoteLine & { item: string; unit: string };
export type OrderVersion = { n: number; at: string; by: string; lines: OrderLine[]; freight: number; taxIncluded: boolean; taxRate: number; site: string; delivery: string | null; terms: string; reason: string; answer: null | { kind: "accepted" | "exception"; note: string; at: string } };
export type ReceiptLine = { lineId: string; accepted: number; damaged: number; rejected: number };
/** For services also the day the work was finished and who checked it. */
export type Receipt = { id: string; note: string; carrier: string; link: string; remark: string; by: string; at: string; lines: ReceiptLine[]; day?: string; checkedBy?: string };
export type Problem = {
  id: string; lineId: string; quantity: number; kind: "damaged" | "rejected" | "missing"; ownerId: string; due: string | null; text: string;
  proposal: null | { kind: Fix; note: string; at: string }; resolution: null | { kind: Fix; note: string; by: string; at: string };
};
export type Fix = "replacement" | "later" | "credit";
export const FIXES: { id: Fix; label: string }[] = [{ id: "replacement", label: "Replacement" }, { id: "later", label: "Later delivery" }, { id: "credit", label: "Credit, no delivery" }];
export type Invoice = { id: string; number: string; at: string; by: string; link: string; freight: number; lines: QuoteLine[]; credits: { number: string; amount: number; at: string }[];
  /** Entered wrongly. It stays readable and counts nowhere. */
  cancelled?: { reason: string; by: string; at: string };
  /** The wrong entry this one stands for. */
  replaces?: string };
export type Order = { id: string; code: string; purchaseId: string; scope: Scope; vendorId: string; quoteN: number; currency: string; reason: string; versions: OrderVersion[]; receipts: Receipt[]; problems: Problem[]; invoices: Invoice[]; cancelled: string; history: HistoryEntry[]; hidden?: Hidden };
export type Purchasing = { vendors: Vendor[]; purchases: Purchase[]; orders: Order[] };
type R = Purchasing | string;

/* ---------- Helpers ---------- */

/** The last zero turns -0 into 0. */
const cents = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100 + 0;
const sum = (list: number[]) => cents(list.reduce((a, b) => a + b, 0));
const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
const nextNumber = (list: { id: string }[]) => Math.max(0, ...list.map((x) => Number(x.id.slice(1)))) + 1;
const log = <T extends { history: HistoryEntry[] }>(x: T, act: Act, text: string, notify?: Side): T => ({ ...x, history: [...x.history, { id: `h${x.history.length + 1}`, ...act, text, ...(notify ? { notify } : {}) }] });
const wrongLink = (link: string) => (link.trim() && !safeLink(link) ? "Paste a full link that starts with https://" : "");
const whole = (n: number) => Number.isFinite(n) && n >= 0;
export const purchaseById = (s: Purchasing, id: string) => s.purchases.find((p) => p.id === id)!;
export const orderById = (s: Purchasing, id: string) => s.orders.find((o) => o.id === id)!;
/** A supplier who was added before sign-in exists only in the browser of whoever added them. */
export const vendorById = (s: Purchasing, id: string): Vendor => s.vendors.find((v) => v.id === id) ?? { ...emptyVendor(), id, name: "Unknown supplier" };
/** Without the financial right, amounts arrive as zero. */
const noMoney = (x: { hidden?: Hidden }) => !!x.hidden?.includes("money");
export const inviteOf = (p: Purchase, vendorId: string) => p.invites.find((i) => i.vendorId === vendorId);
export const current = (o: Order) => o.versions.at(-1)!;
export const ordersOf = (s: Purchasing, purchaseId: string) => s.orders.filter((o) => o.purchaseId === purchaseId);
const live = (s: Purchasing, purchaseId: string) => ordersOf(s, purchaseId).filter((o) => !o.cancelled);
const withPurchase = (s: Purchasing, p: Purchase): Purchasing => ({ ...s, purchases: swap(s.purchases, p) });
const withOrder = (s: Purchasing, o: Order): Purchasing => ({ ...s, orders: swap(s.orders, o) });

/* ---------- Suppliers ---------- */

export const emptyVendor = (): Vendor => ({ id: "", name: "", category: "Sound and light", contact: "", email: "", city: "", documents: [] });
export function saveVendor(s: Purchasing, v: Vendor): R {
  if (!v.name.trim()) return "Enter the company name.";
  if (v.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) return "Enter a full email address.";
  const same = s.vendors.find((x) => x.id !== v.id && (x.name.trim().toLowerCase() === v.name.trim().toLowerCase() || (!!v.email.trim() && x.email.toLowerCase() === v.email.trim().toLowerCase())));
  if (same) return `${same.name} is already a supplier. Use the same record for every episode.`;
  return { ...s, vendors: swap(s.vendors, { ...v, name: v.name.trim(), email: v.email.trim(), id: v.id || nextId("v", s.vendors) }) };
}
export function addVendorDocument(s: Purchasing, vendorId: string, d: Omit<VendorDocument, "id">): R {
  const v = vendorById(s, vendorId);
  if (!d.title.trim()) return "Enter the name of the document.";
  const link = safeLink(d.link);
  if (!link) return "Paste a full link that starts with https://";
  return { ...s, vendors: swap(s.vendors, { ...v, documents: [...v.documents, { ...d, title: d.title.trim(), link, id: `d${nextNumber(v.documents)}` }] }) };
}
/** The newest document with the same name counts, so an expired one can be replaced and still be read. */
export const currentDocuments = (v: Vendor) => v.documents.filter((d, i) => !v.documents.slice(i + 1).some((x) => x.title.toLowerCase() === d.title.toLowerCase()));
export type Papers = "none" | "expired" | "soon" | "valid";
export function papersOf(v: Vendor, today: string): Papers {
  const dates = currentDocuments(v).map((d) => d.until).filter((d) => d !== null);
  if (!v.documents.length) return "none";
  if (today && dates.some((d) => d < today)) return "expired";
  return today && dates.some((d) => Date.parse(d) - Date.parse(today) < 30 * 86_400_000) ? "soon" : "valid";
}

/** Somebody at FoN reads each document once. A new one with the same name starts again. */
export function reviewDocument(s: Purchasing, vendorId: string, id: string, ok: boolean, note: string, act: Act): R {
  const v = vendorById(s, vendorId);
  const d = v.documents.find((x) => x.id === id);
  if (!d) return "This document does not exist.";
  if (d.review) return "This document was already checked.";
  if (!ok && !note.trim()) return "Say what is wrong. The supplier reads this.";
  return { ...s, vendors: swap(s.vendors, { ...v, documents: v.documents.map((x) => (x.id === id ? { ...x, review: { ok, note: note.trim(), ...act } } : x)) }) };
}
export const toReview = (v: Vendor) => currentDocuments(v).filter((d) => !d.review);
const returnedPapers = (v: Vendor) => currentDocuments(v).filter((d) => d.review && !d.review.ok);
export type Standing = "new" | "approved" | "refused";
export const STANDING: Record<Standing, string> = { new: "Not decided yet", approved: "Approved", refused: "Not approved" };
export const standingOf = (v: Vendor): Standing => { const d = v.decisions?.at(-1); return !d ? "new" : d.ok ? "approved" : "refused"; };
export function decideVendor(s: Purchasing, vendorId: string, ok: boolean, note: string, act: Act): R {
  const v = vendorById(s, vendorId);
  if (standingOf(v) === (ok ? "approved" : "refused")) return ok ? "This supplier is already approved." : "This supplier is already not approved.";
  const bad = returnedPapers(v)[0];
  if (ok && bad) return `“${bad.title}” was returned. Wait for a new one first.`;
  if (!ok && !note.trim()) return "Say why.";
  return { ...s, vendors: swap(s.vendors, { ...v, decisions: [...(v.decisions ?? []), { ok, note: note.trim(), ...act }] }) };
}
const refused = (v: Vendor) => (standingOf(v) === "refused" ? `${v.name} is not approved as a supplier: ${v.decisions!.at(-1)!.note}` : "");

/* ---------- Request ---------- */

/** The buyer looked at the new rider and what it costs. A changed line is a change of the request itself. */
export const checkRider = (s: Purchasing, id: string, n: number, act: Act): Purchasing => withPurchase(s, log({ ...purchaseById(s, id), rider: n }, act, `Checked against version ${n} of the rider`));

export type PurchaseInput = Pick<Purchase, "scope" | "title" | "kind" | "department" | "ownerId" | "approverId" | "site" | "needBy" | "budget" | "link" | "forBooking" | "rider" | "codes"> & { lines: Line[] };
export const emptyLine = (lines: Line[]): Line => ({ id: `l${nextNumber(lines)}`, item: "", quantity: 1, unit: "piece", spec: "", criteria: "" });
export function savePurchase(s: Purchasing, id: string | null, input: PurchaseInput, act: Act): R {
  const lines = input.lines.filter((l) => l.item.trim()).map((l) => ({ ...l, item: l.item.trim(), unit: l.unit.trim() || "piece" }));
  if (!input.title.trim()) return "Enter what this purchase is for.";
  if (!lines.length) return "Add at least one line.";
  if (lines.some((l) => !(l.quantity > 0))) return "Every line needs a quantity above zero.";
  if (input.budget !== null && !whole(input.budget)) return "The budget cannot be below zero.";
  const bad = wrongLink(input.link);
  if (bad) return bad;
  const { forBooking, rider, codes, ...rest } = input;
  const coded = Object.fromEntries(Object.entries(codes ?? {}).filter(([id, code]) => code && lines.some((l) => l.id === id)));
  const clean: PurchaseInput = { ...rest, title: input.title.trim(), lines, ...(forBooking ? { forBooking, rider: rider ?? 0 } : {}), ...(Object.keys(coded).length ? { codes: coded } : {}) };
  const old = id ? purchaseById(s, id) : null;
  if (!old) {
    const next = nextId("r", s.purchases);
    return withPurchase(s, log({ ...clean, id: next, code: codeOf("R", next), spec: 1, state: "draft", note: "", approved: null, invites: [], rates: {}, closed: "", history: [] }, act, "Opened the request"));
  }
  if (old.closed) return CLOSED;
  const what = (p: PurchaseInput) => JSON.stringify([p.lines, p.site, p.needBy, p.kind, p.link]);
  const newSpec = what(clean) !== what(old);
  if (newSpec && live(s, old.id).length) return "An order was already placed. Change the order instead.";
  const spec = old.spec + Number(newSpec);
  // The approval was for that specification and that amount.
  const again = old.state === "approved" && (newSpec || clean.budget !== old.budget);
  const { forBooking: _artist, rider: _rider, codes: _codes, ...kept } = old;
  const next: Purchase = { ...kept, ...clean, scope: old.scope, spec, state: again ? "draft" : old.state };
  return withPurchase(s, log(next, act, newSpec ? `Changed the specification, version ${spec}${again ? ". It needs approval again" : ""}` : again ? "Changed the budget. It needs approval again" : "Changed the request", newSpec && old.invites.length ? "them" : undefined));
}
const CLOSED = "This request is closed.";
export function submitPurchase(s: Purchasing, id: string, act: Act): R {
  const p = purchaseById(s, id);
  if (p.closed) return CLOSED;
  if (p.state === "submitted" || p.state === "approved") return "This was already sent for approval.";
  if (p.budget === null && !noMoney(p)) return "Enter the budget first.";
  if (!p.needBy) return "Enter when it is needed.";
  return withPurchase(s, log({ ...p, state: "submitted", note: "" }, act, `Sent for approval to ${personName(p.approverId)}`, "fon"));
}
/** Works only for the version the approver was looking at. */
export function decidePurchase(s: Purchasing, id: string, spec: number, budget: number | null, yes: boolean, note: string, act: Act): R {
  const p = purchaseById(s, id);
  if (p.closed) return CLOSED;
  if (p.state !== "submitted") return "This request is not waiting for approval.";
  if (p.spec !== spec || p.budget !== budget) return "The request changed in the meantime. Read it again.";
  if (!yes && !note.trim()) return "Say what should change.";
  return withPurchase(s, log({ ...p, state: yes ? "approved" : "returned", note: note.trim(), approved: yes ? { spec, budget: p.budget!, ...act } : p.approved }, act, yes ? "Approved the request" : `Returned the request: ${note.trim()}`, "fon"));
}
export function closePurchase(s: Purchasing, id: string, reason: string, act: Act): R {
  const p = purchaseById(s, id);
  if (!reason.trim()) return "Say why it is closed.";
  if (live(s, id).some((o) => orderStatus(o) !== "complete")) return "An order is still open. Finish or cancel it first.";
  return withPurchase(s, log({ ...p, closed: reason.trim() }, act, `Closed the request: ${reason.trim()}`, p.invites.length ? "them" : undefined));
}

/* ---------- Quotes ---------- */

export function invite(s: Purchasing, id: string, vendorIds: string[], deadline: string, today: string, act: Act): R {
  const p = purchaseById(s, id);
  if (p.closed) return CLOSED;
  const fresh = vendorIds.filter((v) => !inviteOf(p, v));
  if (!fresh.length) return "Choose at least one supplier.";
  if (!deadline || deadline < today) return "Pick a day that has not passed.";
  const no = fresh.map((v) => refused(vendorById(s, v))).find(Boolean);
  if (no) return no;
  const names = fresh.map((v) => vendorById(s, v).name).join(", ");
  return withPurchase(s, log({ ...p, invites: [...p.invites, ...fresh.map((vendorId) => ({ vendorId, at: act.at, deadline, quotes: [], messages: [], withdrawn: false }))] }, act, `Asked for a quote: ${names}`, "them"));
}
const withInvite = (p: Purchase, next: Invite): Purchase => ({ ...p, invites: p.invites.map((i) => (i.vendorId === next.vendorId ? next : i)) });
export type QuoteInput = Terms & { lines: QuoteLine[] };
/** A corrected quote is a new version. The earlier one stays readable. */
export function sendQuote(s: Purchasing, id: string, vendorId: string, seen: number, input: QuoteInput, act: Act): R {
  const p = purchaseById(s, id);
  const i = inviteOf(p, vendorId);
  if (p.closed) return CLOSED;
  if (!i || i.withdrawn) return "This supplier was not asked for a quote.";
  if (i.quotes.length !== seen) return `Version ${i.quotes.length} was already sent. Nothing was sent twice.`;
  if (live(s, id).some((o) => o.vendorId === vendorId)) return "An order was already placed from this quote.";
  const lines = input.lines.filter((l) => l.quantity > 0);
  if (!lines.length) return "Offer at least one line.";
  if (lines.some((l) => !whole(l.price))) return "Enter a price for every offered line.";
  if (lines.some((l) => l.quantity > (p.lines.find((x) => x.id === l.lineId)?.quantity ?? 0))) return "The offered quantity is larger than the requested one.";
  if (input.freight !== "included" && !whole(input.freight)) return "Enter the freight, or say that it is included.";
  if (!whole(input.taxRate) || input.taxRate > 100) return "Enter the tax rate. Use 0 when there is no tax.";
  if (!input.validUntil) return "Enter how long the quote is valid.";
  const bad = wrongLink(input.link);
  if (bad) return bad;
  const n = seen + 1;
  return withPurchase(s, log(withInvite(p, { ...i, quotes: [...i.quotes, { ...input, lines, n, spec: p.spec, ...act }] }), act, `${vendorById(s, vendorId).name}: quote version ${n}`, "fon"));
}
/** The request that still waits for a new version. */
export const wantedOf = (i: Invite) => { const r = i.requests?.at(-1); return r && r.n === i.quotes.length ? r : null; };
export function askChange(s: Purchasing, id: string, vendorId: string, seen: number, text: string, until: string | null, today: string, act: Act): R {
  const p = purchaseById(s, id);
  const i = inviteOf(p, vendorId);
  if (p.closed) return CLOSED;
  if (!i?.quotes.length || i.withdrawn) return "This supplier has not sent a quote.";
  if (i.quotes.length !== seen) return `Version ${i.quotes.length} arrived in the meantime. Read it first.`;
  if (live(s, id).some((o) => o.vendorId === vendorId)) return "An order was already placed from this quote. Change the order instead.";
  if (wantedOf(i)) return "A changed quote was already asked for.";
  if (!text.trim()) return "Say what should change. The supplier reads this.";
  if (!until || until < today) return "Pick a day that has not passed.";
  return withPurchase(s, log(withInvite(p, { ...i, requests: [...(i.requests ?? []), { n: seen, text: text.trim(), until, ...act }] }), act, `Asked ${vendorById(s, vendorId).name} to change quote version ${seen}`, "them"));
}
/** What is different from the version before, in words. */
export function quoteChanges(p: Pick<Purchase, "lines">, quotes: Quote[], n: number): string[] {
  const now = quotes.find((q) => q.n === n);
  const old = quotes.find((q) => q.n === n - 1);
  if (!now || !old) return [];
  const from = (x: number) => money(x, old.currency), to = (x: number) => money(x, now.currency);
  const freight = (q: Quote) => (q.freight === "included" ? "included in the prices" : money(q.freight, q.currency));
  const day = (d: string | null) => (d ? `${formatDate(d)} ${d.slice(0, 4)}` : "not set");
  const tax = (q: Quote) => `${q.taxRate}% ${q.taxIncluded ? "included" : "added"}`;
  const ids = [...new Set([...old.lines, ...now.lines].map((l) => l.lineId))];
  const [before, after] = [amounts(old), amounts(now)];
  return [
    ...ids.flatMap((id) => {
      const [a, b] = [old, now].map((q) => q.lines.find((l) => l.lineId === id));
      const item = p.lines.find((l) => l.id === id)?.item ?? "Removed line";
      if (!a || !b) return [b ? `${item}: now offered, ${b.quantity} × ${to(b.price)}` : `${item}: no longer offered`];
      return [...(a.quantity !== b.quantity ? [`${item}: ${a.quantity} to ${b.quantity}`] : []), ...(a.price !== b.price || old.currency !== now.currency ? [`${item}: price ${from(a.price)} to ${to(b.price)}`] : [])];
    }),
    ...(freight(old) !== freight(now) ? [`Freight: ${freight(old)} to ${freight(now)}`] : []),
    ...(tax(old) !== tax(now) ? [`Tax: ${tax(old)} to ${tax(now)}`] : []),
    ...(before.total !== after.total || old.currency !== now.currency ? [`Total with tax: ${from(before.total)} to ${to(after.total)}`] : []),
    ...(old.leadDays !== now.leadDays ? [`Delivery: ${old.leadDays ?? "not stated"} to ${now.leadDays ?? "not stated"} days`] : []),
    ...(old.validUntil !== now.validUntil ? [`Valid until: ${day(old.validUntil)} to ${day(now.validUntil)}`] : []),
    ...(old.terms !== now.terms ? [`Payment terms: ${old.terms || "none"} to ${now.terms || "none"}`] : []),
  ];
}
export function ask(s: Purchasing, id: string, vendorId: string, text: string, act: Act): R {
  const p = purchaseById(s, id);
  const i = inviteOf(p, vendorId)!;
  if (!text.trim()) return "Write something first.";
  return withPurchase(s, withInvite(p, { ...i, messages: [...i.messages, { id: `m${i.messages.length + 1}`, ...act, text: text.trim() }] }));
}
export const setRate = (s: Purchasing, id: string, currency: string, rate: number | null): R => {
  if (rate !== null && !(rate > 0)) return "The rate has to be above zero.";
  const p = purchaseById(s, id);
  const { [currency]: _old, ...rest } = p.rates;
  return withPurchase(s, { ...p, rates: rate === null ? rest : { ...rest, [currency]: rate } });
};
export const rateOf = (p: Purchase, currency: string): number | null => (currency === "EUR" ? 1 : p.rates[currency] ?? null);

type Priced = { lines: { quantity: number; price: number }[]; freight: number | "included"; taxIncluded: boolean; taxRate: number };
/** The same sum for quotes, orders and invoices. `net` is before tax, so quotes with and without tax can be compared. */
export function amounts(x: Priced) {
  const factor = 1 + x.taxRate / 100;
  const base = (n: number) => (x.taxIncluded ? n / factor : n);
  const goods = base(x.lines.reduce((a, l) => a + l.quantity * l.price, 0));
  const freight = x.freight === "included" ? 0 : base(x.freight);
  const net = goods + freight;
  return { goods: cents(goods), freight: cents(freight), net: cents(net), tax: cents(net * factor - net), total: cents(net * factor) };
}

export type Compared = { vendorId: string; quote: Quote; goods: number; freight: number; net: number; eur: number | null; missing: string[]; warnings: string[] };
/** Newest quotes side by side. Quotes that cannot be compared fairly say why. */
export function compare(s: Purchasing, p: Purchase, today: string): Compared[] {
  const rows = p.invites.flatMap((i): Compared[] => {
    const quote = i.quotes.at(-1);
    if (!quote || i.withdrawn) return [];
    const a = amounts(quote);
    const rate = rateOf(p, quote.currency);
    const missing = p.lines.filter((l) => (quote.lines.find((q) => q.lineId === l.id)?.quantity ?? 0) < l.quantity).map((l) => l.item);
    const vendor = vendorById(s, i.vendorId);
    const papers = papersOf(vendor, today);
    const warnings = [
      quote.spec < p.spec ? "For an earlier specification" : "",
      today && quote.validUntil! < today ? "No longer valid" : "",
      missing.length ? `Not the full quantity: ${missing.join(", ")}` : "",
      rate === null ? `Enter a rate for ${quote.currency}` : "",
      p.needBy && quote.leadDays !== null && today && Date.parse(today) + quote.leadDays * 86_400_000 > Date.parse(p.needBy) ? "Arrives too late if ordered today" : "",
      papers === "expired" ? "A supplier document has expired" : "",
      returnedPapers(vendor).length ? "A supplier document was returned" : "",
      standingOf(vendor) === "refused" ? "Not approved as a supplier" : "",
      wantedOf(i) ? "A changed quote was asked for" : "",
    ].filter(Boolean);
    return [{ vendorId: i.vendorId, quote, goods: a.goods, freight: a.freight, net: a.net, eur: rate === null ? null : cents(a.net * rate), missing, warnings }];
  });
  return rows.sort((a, b) => (a.eur ?? Infinity) - (b.eur ?? Infinity));
}
/** The lowest price among quotes for the whole, current specification. */
export const cheapest = (rows: Compared[], p: Purchase) => rows.find((r) => r.eur !== null && !r.missing.length && r.quote.spec === p.spec)?.vendorId;

/* ---------- Orders ---------- */

const orderedOf = (s: Purchasing, purchaseId: string, lineId: string) => sum(live(s, purchaseId).flatMap((o) => current(o).lines.filter((l) => l.lineId === lineId).map((l) => l.quantity)));
export const leftToOrder = (s: Purchasing, p: Purchase) => p.lines.map((l) => ({ line: l, left: cents(l.quantity - orderedOf(s, p.id, l.id)) }));
const inEur = (p: Purchase, o: Pick<Order, "currency">, v: Priced) => { const rate = rateOf(p, o.currency); return rate === null ? null : amounts(v).net * rate; };
/** The approved amount covers all orders of the request together. */
function overBudget(s: Purchasing, p: Purchase, except: string | null, currency: string, version: Priced): string {
  const all = [...live(s, p.id).filter((o) => o.id !== except).map((o) => inEur(p, o, current(o))), inEur(p, { currency }, version)];
  if (all.some((n) => n === null)) return `Enter a rate for ${currency} first, so the order can be checked against the budget.`;
  const total = sum(all as number[]);
  return total > p.approved!.budget ? `This makes ${money(total, "EUR")} before tax, and ${money(p.approved!.budget, "EUR")} is approved. Raise the budget and ask for approval again.` : "";
}
export type Award = { vendorId: string; quoteN: number; quantities: Record<string, number>; freight: number; reason: string };
/** Makes one order from one quote version. The rest of the quantity can go to another supplier. */
export function award(s: Purchasing, id: string, input: Award, today: string, act: Act): R {
  const p = purchaseById(s, id);
  if (p.closed) return CLOSED;
  if (p.state !== "approved") return "The request has to be approved first.";
  const i = inviteOf(p, input.vendorId);
  const q = i?.quotes.at(-1);
  if (!q || i!.withdrawn) return "This supplier has not sent a quote.";
  const no = refused(vendorById(s, input.vendorId));
  if (no) return no;
  if (q.n !== input.quoteN) return `Quote version ${q.n} replaced this one. Read that one.`;
  if (live(s, id).some((o) => o.vendorId === input.vendorId)) return "This supplier already has an order here. Change that order instead.";
  if (q.spec !== p.spec) return "This quote is for an earlier specification. Ask for a new one.";
  if (q.validUntil! < today) return "This quote is no longer valid. Ask for a new one.";
  if (!input.reason.trim()) return "Say why this quote was chosen.";
  if (!whole(input.freight)) return "Enter the freight for this order.";
  const picked = q.lines.map((l) => ({ ...l, quantity: input.quantities[l.lineId] ?? 0, offered: l.quantity })).filter((l) => l.quantity > 0);
  if (!picked.length) return "Order at least one line.";
  for (const l of picked) {
    const { line, left } = leftToOrder(s, p).find((x) => x.line.id === l.lineId)!;
    if (l.quantity > l.offered) return `Only ${l.offered} of “${line.item}” were offered.`;
    if (l.quantity > left) return `Only ${left} of “${line.item}” are left to order.`;
  }
  const lines = picked.map(({ offered: _offered, ...l }) => { const x = p.lines.find((y) => y.id === l.lineId)!; return { ...l, item: x.item, unit: x.unit }; });
  const version: OrderVersion = { n: 1, ...act, lines, freight: input.freight, taxIncluded: q.taxIncluded, taxRate: q.taxRate, site: p.site, delivery: p.needBy, terms: q.terms, reason: "", answer: null };
  const over = overBudget(s, p, null, q.currency, version);
  if (over) return over;
  const orderId = nextId("o", s.orders);
  const order: Order = log({ id: orderId, code: codeOf("PO", orderId), purchaseId: id, scope: p.scope, vendorId: input.vendorId, quoteN: q.n, currency: q.currency, reason: input.reason.trim(), versions: [version], receipts: [], problems: [], invoices: [], cancelled: "", history: [] }, act, `Placed the order from quote version ${q.n}`, "them");
  return withPurchase(withOrder(s, order), log(p, act, `Chose ${vendorById(s, input.vendorId).name}, order ${order.code}: ${input.reason.trim()}`));
}
const STOPPED = "This order was cancelled.";
/** A change is a new version, and the supplier has to accept it again. */
export function amendOrder(s: Purchasing, orderId: string, seen: number, change: { lines: { lineId: string; quantity: number; price: number }[]; freight: number; delivery: string | null; site: string; reason: string }, act: Act): R {
  const o = orderById(s, orderId);
  const p = purchaseById(s, o.purchaseId);
  const now = current(o);
  if (o.cancelled) return STOPPED;
  if (now.n !== seen) return `Version ${now.n} was already made. Read it first.`;
  if (!change.reason.trim()) return "Say why the order changes.";
  if (change.lines.some((l) => !whole(l.quantity) || !whole(l.price)) || !whole(change.freight)) return "Quantities and prices cannot be below zero.";
  for (const l of change.lines) {
    const line = now.lines.find((x) => x.lineId === l.lineId)!;
    const done = lineState(o, l.lineId);
    if (l.quantity < cents(done.accepted + done.credited)) return `${cents(done.accepted + done.credited)} of “${line.item}” are already accepted or credited.`;
    const others = orderedOf(s, p.id, l.lineId) - line.quantity;
    const asked = p.lines.find((x) => x.id === l.lineId)!.quantity;
    if (l.quantity + others > asked) return `Only ${asked} of “${line.item}” were requested.`;
  }
  const lines = now.lines.map((l) => ({ ...l, ...change.lines.find((x) => x.lineId === l.lineId) }));
  if (!lines.some((l) => l.quantity > 0)) return "Cancel the order instead.";
  const next: OrderVersion = { ...now, ...act, n: seen + 1, lines, freight: change.freight, delivery: change.delivery, site: change.site, reason: change.reason.trim(), answer: null };
  const over = overBudget(s, p, o.id, o.currency, next);
  if (over && amounts(next).net > amounts(now).net) return over;
  return withOrder(s, log({ ...o, versions: [...o.versions, next] }, act, `Changed the order, version ${next.n}: ${next.reason}`, "them"));
}
/** What is different from the version before, in words. */
export function changesIn(o: Order, n: number): string[] {
  const now = o.versions.find((v) => v.n === n)!;
  const before = o.versions.find((v) => v.n === n - 1);
  if (!before) return [];
  const day = (d: string | null) => (d ? `${formatDate(d)} ${d.slice(0, 4)}` : "no day");
  return [
    ...now.lines.flatMap((l) => {
      const old = before.lines.find((x) => x.lineId === l.lineId)!;
      return [...(old.quantity !== l.quantity ? [`${l.item}: ${old.quantity} to ${l.quantity} ${l.unit}`] : []), ...(old.price !== l.price ? [`${l.item}: price ${money(old.price, o.currency)} to ${money(l.price, o.currency)}`] : [])];
    }),
    ...(now.freight !== before.freight ? [`Freight: ${money(before.freight, o.currency)} to ${money(now.freight, o.currency)}`] : []),
    ...(now.delivery !== before.delivery ? [`Delivery: ${day(before.delivery)} to ${day(now.delivery)}`] : []),
    ...(now.site !== before.site ? [`Delivery to: ${now.site || "to confirm"}`] : []),
  ];
}
export function answerOrder(s: Purchasing, orderId: string, n: number, kind: "accepted" | "exception", note: string, act: Act): R {
  const o = orderById(s, orderId);
  const now = current(o);
  if (o.cancelled) return STOPPED;
  if (now.n !== n) return `Order version ${now.n} replaced this one. Read that one.`;
  if (now.answer) return "This version was already answered.";
  if (kind === "exception" && !note.trim()) return "Say what is wrong with the order.";
  return withOrder(s, log({ ...o, versions: o.versions.with(-1, { ...now, answer: { kind, note: note.trim(), at: act.at } }) }, act, kind === "accepted" ? `Confirmed version ${n}` : `Did not accept version ${n}: ${note.trim()}`, "fon"));
}
export function cancelOrder(s: Purchasing, orderId: string, reason: string, act: Act): R {
  const o = orderById(s, orderId);
  if (o.cancelled) return STOPPED;
  if (!reason.trim()) return "Say why it is cancelled.";
  if (o.receipts.length || liveInvoices(o).length) return "Something was already delivered or invoiced. Lower the quantity instead.";
  return withOrder(s, log({ ...o, cancelled: reason.trim() }, act, `Cancelled the order: ${reason.trim()}`, "them"));
}

/* ---------- Receiving ---------- */

/** Everything about one line. `open` is what the supplier still owes. */
export function lineState(o: Order, lineId: string) {
  const ordered = current(o).lines.find((l) => l.lineId === lineId)?.quantity ?? 0;
  const from = o.receipts.flatMap((r) => r.lines.filter((l) => l.lineId === lineId));
  const accepted = sum(from.map((l) => l.accepted));
  const credited = sum(o.problems.filter((x) => x.lineId === lineId && x.resolution?.kind === "credit").map((x) => x.quantity));
  return { ordered, accepted, damaged: sum(from.map((l) => l.damaged)), rejected: sum(from.map((l) => l.rejected)), credited, open: cents(ordered - accepted - credited) };
}
/** The delivery note number stops one delivery from being counted twice. */
export function receive(s: Purchasing, orderId: string, input: Omit<Receipt, "id" | "by" | "at">, act: Act): R {
  const o = orderById(s, orderId);
  if (o.cancelled) return STOPPED;
  const note = input.note.trim();
  const p = purchaseById(s, o.purchaseId);
  if (!note) return p.kind === "service" ? "Enter the number of the work report." : "Enter the number of the delivery note.";
  if (p.kind === "service" && !input.day) return "Enter the day the work was finished.";
  if (p.kind === "service" && !input.checkedBy) return "Choose who checked the work.";
  if (o.receipts.some((r) => r.note.toLowerCase() === note.toLowerCase())) return `Delivery note ${note} was already recorded. Nothing was counted twice.`;
  const lines = input.lines.filter((l) => l.accepted || l.damaged || l.rejected);
  if (!lines.length) return "Enter what arrived.";
  if (lines.some((l) => ![l.accepted, l.damaged, l.rejected].every(whole))) return "Quantities cannot be below zero.";
  for (const l of lines) {
    const { open } = lineState(o, l.lineId);
    const line = current(o).lines.find((x) => x.lineId === l.lineId)!;
    if (cents(l.accepted + l.damaged + l.rejected) > open) return `Only ${open} of “${line.item}” are still expected. Change the order first if you keep more.`;
  }
  if (lines.some((l) => l.damaged || l.rejected) && !input.remark.trim()) return "Say what is wrong with the damaged or rejected items.";
  const bad = wrongLink(input.link);
  if (bad) return bad;
  let next: Order = { ...o, receipts: [...o.receipts, { ...input, note, lines, id: `c${nextNumber(o.receipts)}`, ...act }] };
  for (const l of lines) for (const kind of ["damaged", "rejected"] as const) {
    if (l[kind]) next = { ...next, problems: [...next.problems, { id: `x${nextNumber(next.problems)}`, lineId: l.lineId, quantity: l[kind], kind, ownerId: p.ownerId, due: null, text: input.remark.trim(), proposal: null, resolution: null }] };
  }
  return withOrder(s, log(next, act, `Recorded delivery note ${note}`, next.problems.length > o.problems.length ? "them" : undefined));
}
const openProblems = (o: Order) => o.problems.filter((x) => !x.resolution);
export function reportMissing(s: Purchasing, orderId: string, input: { lineId: string; quantity: number; text: string; due: string | null }, act: Act): R {
  const o = orderById(s, orderId);
  if (o.cancelled) return STOPPED;
  const free = cents(lineState(o, input.lineId).open - sum(openProblems(o).filter((x) => x.lineId === input.lineId).map((x) => x.quantity)));
  if (!(input.quantity > 0)) return "Enter how many are missing.";
  if (input.quantity > free) return free > 0 ? `Only ${free} can be reported as missing.` : "Everything that is still open was already reported.";
  if (!input.text.trim()) return "Describe the problem. The supplier will read this.";
  return withOrder(s, log({ ...o, problems: [...o.problems, { id: `x${nextNumber(o.problems)}`, lineId: input.lineId, quantity: input.quantity, kind: "missing", ownerId: purchaseById(s, o.purchaseId).ownerId, due: input.due, text: input.text.trim(), proposal: null, resolution: null }] }, act, `Reported ${input.quantity} missing`, "them"));
}
const withProblem = (o: Order, next: Problem): Order => ({ ...o, problems: swap(o.problems, next) });
export function proposeFix(s: Purchasing, orderId: string, problemId: string, kind: Fix, note: string, act: Act): R {
  const o = orderById(s, orderId);
  const x = o.problems.find((y) => y.id === problemId)!;
  if (x.resolution) return "This problem is already closed.";
  return withOrder(s, log(withProblem(o, { ...x, proposal: { kind, note: note.trim(), at: act.at } }), act, `Proposed: ${fixLabel(kind).toLowerCase()}`, "fon"));
}
export const fixLabel = (kind: Fix) => FIXES.find((f) => f.id === kind)!.label;
/** Closing the problem does not hide money: an amount that was invoiced and not accepted stays held until a credit note arrives. */
export function resolveProblem(s: Purchasing, orderId: string, problemId: string, kind: Fix, note: string, act: Act): R {
  const o = orderById(s, orderId);
  const x = o.problems.find((y) => y.id === problemId)!;
  if (x.resolution) return "This problem is already closed.";
  if (kind === "credit" && x.quantity > lineState(o, x.lineId).open) return "These items were delivered in the meantime, so there is nothing to credit.";
  return withOrder(s, log(withProblem(o, { ...x, resolution: { kind, note: note.trim(), ...act } }), act, `Agreed: ${fixLabel(kind).toLowerCase()}`, "them"));
}

/* ---------- Invoices ---------- */

const priced = (o: Order, lines: QuoteLine[], freight: number): Priced => ({ lines, freight, taxIncluded: current(o).taxIncluded, taxRate: current(o).taxRate });
/** Those that count. A corrected one keeps the place of the entry it stands for, so the accepted goods are used up in the same order. */
export function liveInvoices(o: Order): Invoice[] {
  const place = (i: Invoice): number => { const n = o.invoices.findIndex((x) => x.id === i.id), was = o.invoices.slice(0, n).find((x) => x.id === i.replaces); return was ? place(was) : n; };
  return o.invoices.filter((i) => !i.cancelled).toSorted((a, b) => place(a) - place(b));
}
export type InvoiceInput = Pick<Invoice, "number" | "link" | "freight" | "lines">;
/** Prices follow the order: with or without tax, in the currency of the order. */
export function addInvoice(s: Purchasing, orderId: string, input: InvoiceInput, act: Act): R {
  const o = orderById(s, orderId);
  if (o.cancelled) return STOPPED;
  const fresh = readInvoice(s, o, input);
  return typeof fresh === "string" ? fresh : withOrder(s, log({ ...o, invoices: [...o.invoices, { ...fresh, ...act }] }, act, `Recorded invoice ${fresh.number}`));
}
function stopInvoice(o: Order, id: string, reason: string, act: Act): Order | string {
  const i = o.invoices.find((x) => x.id === id);
  if (!i || i.cancelled) return "This invoice was already corrected or cancelled.";
  if (i.credits.length) return "A credit note belongs to this invoice. Record another credit note instead.";
  if (!reason.trim()) return "Say what was wrong.";
  return { ...o, invoices: swap(o.invoices, { ...i, cancelled: { reason: reason.trim(), ...act } }) };
}
/** Entered by mistake. The entry stays, and nothing is paid for it. */
export function cancelInvoice(s: Purchasing, orderId: string, id: string, reason: string, act: Act): R {
  const next = stopInvoice(orderById(s, orderId), id, reason, act);
  return typeof next === "string" ? next : withOrder(s, log(next, act, `Cancelled invoice ${next.invoices.find((x) => x.id === id)!.number}: ${reason.trim()}`));
}
/** The wrong entry stays, and a new one takes its place. */
export function correctInvoice(s: Purchasing, orderId: string, id: string, input: InvoiceInput, reason: string, act: Act): R {
  const o = orderById(s, orderId);
  if (o.cancelled) return STOPPED;
  const next = stopInvoice(o, id, reason, act);
  if (typeof next === "string") return next;
  const fresh = readInvoice(withOrder(s, next), next, input);
  if (typeof fresh === "string") return fresh;
  const old = o.invoices.find((x) => x.id === id)!;
  if (JSON.stringify([old.number, old.link, old.freight, old.lines]) === JSON.stringify([fresh.number, fresh.link, fresh.freight, fresh.lines])) return "Nothing is different.";
  return withOrder(s, log({ ...next, invoices: [...next.invoices, { ...fresh, replaces: id, ...act }] }, act, `Corrected invoice ${fresh.number}: ${reason.trim()}`));
}
function readInvoice(s: Purchasing, o: Order, input: InvoiceInput): Omit<Invoice, "by" | "at"> | string {
  const number = input.number.trim();
  if (!number) return "Enter the invoice number.";
  const twice = s.orders.find((x) => x.vendorId === o.vendorId && liveInvoices(x).some((i) => i.number.toLowerCase() === number.toLowerCase()));
  if (twice) return `Invoice ${number} from this supplier is already on order ${twice.code}. Nothing was added twice.`;
  const lines = input.lines.filter((l) => l.quantity > 0);
  if (!lines.length && !input.freight) return "Enter what was invoiced.";
  if (lines.some((l) => !whole(l.quantity) || !whole(l.price)) || !whole(input.freight)) return "Quantities and prices cannot be below zero.";
  const bad = wrongLink(input.link);
  if (bad) return bad;
  return { id: `i${nextNumber(o.invoices)}`, number, link: input.link.trim(), freight: input.freight, lines, credits: [] };
}
export function addCredit(s: Purchasing, orderId: string, invoiceId: string, number: string, amount: number, act: Act): R {
  const o = orderById(s, orderId);
  const i = o.invoices.find((x) => x.id === invoiceId)!;
  if (i.cancelled) return "This invoice was already corrected or cancelled.";
  if (!number.trim()) return "Enter the number of the credit note.";
  if (s.orders.some((x) => x.vendorId === o.vendorId && x.invoices.some((y) => y.credits.some((c) => c.number.toLowerCase() === number.trim().toLowerCase())))) return `Credit note ${number.trim()} was already recorded.`;
  if (!(amount > 0)) return "Enter the amount.";
  const m = matchOf(o, i);
  if (cents(m.credited + amount) > m.total) return `The invoice has only ${money(cents(m.total - m.credited), o.currency)} left to credit.`;
  return withOrder(s, log({ ...o, invoices: swap(o.invoices, { ...i, credits: [...i.credits, { number: number.trim(), amount: cents(amount), at: act.at }] }) }, act, `Recorded credit note ${number.trim()} for invoice ${i.number}`));
}
export type Match = { total: number; payable: number; held: number; credited: number; why: string[] };
/** Pays for accepted quantities at the ordered price. Earlier invoices use up the accepted quantity first. */
export function matchOf(o: Order, invoice: Invoice): Match {
  const used: Record<string, number> = {};
  let freightLeft = current(o).freight;
  for (const i of liveInvoices(o)) {
    const why: string[] = [];
    const ok = i.lines.map((l) => {
      const line = current(o).lines.find((x) => x.lineId === l.lineId)!;
      const free = cents(lineState(o, l.lineId).accepted - (used[l.lineId] ?? 0));
      const quantity = Math.max(0, Math.min(l.quantity, free));
      used[l.lineId] = (used[l.lineId] ?? 0) + quantity;
      if (quantity < l.quantity) why.push(`${line.item}: ${l.quantity} invoiced, ${quantity} accepted and not yet invoiced`);
      if (l.price > line.price) why.push(`${line.item}: the price is ${money(l.price, o.currency)}, and ${money(line.price, o.currency)} was ordered`);
      return { ...l, quantity, price: Math.min(l.price, line.price) };
    });
    const freight = Math.min(i.freight, freightLeft);
    freightLeft = cents(freightLeft - freight);
    if (freight < i.freight) why.push("Freight is higher than ordered");
    const total = amounts(priced(o, i.lines, i.freight)).total;
    const credited = sum(i.credits.map((c) => c.amount));
    const payable = Math.min(amounts(priced(o, ok, freight)).total, cents(total - credited));
    const held = cents(total - credited - payable);
    if (i.id === invoice.id) return { total, credited, payable, held, why: held ? why : [] };
  }
  return { total: 0, credited: 0, payable: 0, held: 0, why: [] };
}
/** What Finance needs from an order. It is always read, so a change can never post it twice. */
export function commitment(o: Order) {
  const matches = liveInvoices(o).map((i) => matchOf(o, i));
  return { ordered: o.cancelled ? 0 : amounts(current(o)).total, payable: sum(matches.map((m) => m.payable)), held: sum(matches.map((m) => m.held)) };
}

export type OrderStatus = "sent" | "exception" | "confirmed" | "partly" | "received" | "complete" | "cancelled";
export const ORDER_STATUS: Record<OrderStatus, string> = { sent: "Waiting for the supplier", exception: "Supplier disagrees", confirmed: "Confirmed", partly: "Partly received", received: "Received", complete: "Complete", cancelled: "Cancelled" };
export function orderStatus(o: Order): OrderStatus {
  if (o.cancelled) return "cancelled";
  const now = current(o);
  if (now.answer?.kind === "exception") return "exception";
  const states = now.lines.map((l) => lineState(o, l.lineId));
  const got = states.some((x) => x.accepted > 0);
  if (states.every((x) => x.open <= 0)) {
    const invoiced = (id: string) => sum(liveInvoices(o).flatMap((i) => i.lines.filter((l) => l.lineId === id).map((l) => l.quantity)));
    if (noMoney(o)) return !openProblems(o).length && now.lines.every((l) => invoiced(l.lineId) >= lineState(o, l.lineId).accepted) ? "complete" : "received";
    const { held, payable } = commitment(o);
    // Complete means nothing is open: no problem, no held money, and everything accepted has an invoice.
    const due = amounts(priced(o, now.lines.map((l) => ({ ...l, quantity: lineState(o, l.lineId).accepted })), now.freight)).total;
    const credits = sum(liveInvoices(o).flatMap((i) => i.credits.map((c) => c.amount)));
    return !openProblems(o).length && !held && payable + credits >= due - 0.05 ? "complete" : "received";
  }
  if (got || o.receipts.length) return "partly";
  return now.answer ? "confirmed" : "sent";
}

export type PurchaseStatus = "draft" | "submitted" | "returned" | "approved" | "quotes" | "ordered" | "complete" | "closed";
export const PURCHASE_STATUS: Record<PurchaseStatus, string> = { draft: "Draft", submitted: "Waiting for approval", returned: "Returned", approved: "Approved", quotes: "Comparing quotes", ordered: "Ordered", complete: "Complete", closed: "Closed" };
export function purchaseStatus(s: Purchasing, p: Purchase): PurchaseStatus {
  if (p.closed) return "closed";
  const orders = live(s, p.id);
  const all = leftToOrder(s, p).every((x) => x.left <= 0);
  if (orders.length && all) return orders.every((o) => orderStatus(o) === "complete") ? "complete" : "ordered";
  if (p.state !== "approved") return p.state;
  return p.invites.length ? "quotes" : "approved";
}

/* ---------- What the supplier sees ---------- */

/** One supplier only. Budget, reasons, other suppliers and staff names other than the buyer never appear. */
export function vendorView(s: Purchasing, p: Purchase, vendorId: string) {
  const i = inviteOf(p, vendorId)!;
  const orders = ordersOf(s, p.id).filter((o) => o.vendorId === vendorId);
  const active = orders.find((o) => !o.cancelled);
  const decided = !!p.closed || (!active && live(s, p.id).length > 0 && leftToOrder(s, p).every((x) => x.left <= 0));
  return {
    title: p.title, code: p.code, buyer: personName(p.ownerId), site: p.site, needBy: p.needBy, link: p.link, deadline: i.deadline, spec: p.spec, lines: p.lines,
    quote: i.quotes.at(-1) ?? null, changed: quoteChanges(p, i.quotes, i.quotes.length), versions: i.quotes.length, messages: i.messages.map((m) => ({ id: m.id, at: m.at, text: m.text, us: m.by === PARTY })),
    outcome: active ? "You have an order." : decided ? "Another offer was chosen. Thank you for your quote." : i.quotes.length ? "FoN is comparing the quotes." : "Waiting for your quote.",
    wanted: (() => { const r = !active && !decided ? wantedOf(i) : null; return r && { text: r.text, until: r.until }; })(),
    mayQuote: !active && !decided && !i.withdrawn,
    orders: orders.map((o) => {
      const v = current(o);
      return {
        id: o.id, code: o.code, currency: o.currency, n: v.n, answer: v.answer, cancelled: !!o.cancelled, lines: v.lines, freight: v.freight, total: amounts(v).total, delivery: v.delivery, site: v.site, terms: v.terms, changes: changesIn(o, v.n),
        problems: o.problems.map((x) => ({ id: x.id, item: v.lines.find((l) => l.lineId === x.lineId)!.item, quantity: x.quantity, kind: x.kind, text: x.text, due: x.due, proposal: x.proposal, resolution: x.resolution && { kind: x.resolution.kind, note: x.resolution.note } })),
        receipts: o.receipts.map((r) => ({ id: r.id, note: r.note, day: r.day ?? r.at.slice(0, 10), remark: r.remark, lines: r.lines.map((l) => ({ ...l, item: v.lines.find((x) => x.lineId === l.lineId)!.item })) })),
        invoices: liveInvoices(o).map((inv) => { const m = matchOf(o, inv); return { id: inv.id, number: inv.number, total: m.total, payable: m.payable, held: m.held, credited: m.credited, why: m.why }; }),
      };
    }),
  };
}

/* ---------- What waits ---------- */

export type PurchaseStep = { id: string; purchaseId: string; scope: Scope; title: string; text: string; tab: string; ownerId: string };
export function purchaseSteps(s: Purchasing, today: string, personId: string): PurchaseStep[] {
  return s.purchases.filter((p) => !p.closed).flatMap((p) => {
    const step = (text: string, tab: string, ownerId = p.ownerId, key = ""): PurchaseStep => ({ id: `${p.id} ${text} ${key}`, purchaseId: p.id, scope: p.scope, title: p.title, text, tab, ownerId });
    const asked = p.invites.filter((i) => !i.withdrawn);
    const ready = asked.length > 0 && (asked.every((i) => i.quotes.length && !wantedOf(i)) || (!!today && asked.every((i) => (wantedOf(i) ? wantedOf(i)!.until < today : i.quotes.length || i.deadline < today)))) && asked.some((i) => i.quotes.length);
    return [
      ...(p.state === "submitted" ? [step("Approve the purchase", "request", p.approverId)] : []),
      ...(p.state === "returned" ? [step("Change the request", "request")] : []),
      ...(p.state === "approved" && !asked.length && !live(s, p.id).length ? [step("Ask suppliers for quotes", "quotes")] : []),
      ...(p.state === "approved" && ready && leftToOrder(s, p).some((x) => x.left > 0) ? [step("Choose a quote", "quotes")] : []),
      ...asked.filter((i) => returnedPapers(vendorById(s, i.vendorId)).length).map((i) => step("Get a corrected supplier document", "quotes", p.ownerId, i.vendorId)),
      ...live(s, p.id).flatMap((o) => [
        ...(orderStatus(o) === "exception" ? [step("Answer the supplier about the order", "orders", p.ownerId, o.id)] : []),
        ...openProblems(o).map((x) => step(x.proposal ? "Decide on the supplier's proposal" : "Solve a delivery problem", "orders", x.ownerId, `${o.id} ${x.id}`)),
        ...(commitment(o).held > 0 ? [step("Check a held invoice", "orders", p.ownerId, `${o.id} held`)] : []),
      ]),
    ];
  }).filter((x) => !personId || x.ownerId === personId);
}

/* ---------- Sample: invented suppliers, built with the same rules ---------- */

function sample(): Purchasing {
  let s: Purchasing = { vendors: [], purchases: [], orders: [] };
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const day = (d: number, by = "production-lead"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const today = "2026-12-10";
  const vendor = (name: string, category: string, city: string, until: string | null) => {
    ok(saveVendor(s, { ...emptyVendor(), name, category, city, contact: "Sales desk", email: `sales@${name.toLowerCase().replaceAll(" ", "-")}.example` }));
    if (until) ok(addVendorDocument(s, s.vendors.at(-1)!.id, { title: "Liability insurance", link: "https://example.com/insurance", until }));
  };
  vendor("Riverside Sound Hire", "Sound and light", "Lisbon", "2027-12-31");
  vendor("Bright Rig", "Sound and light", "Porto", "2027-06-30");
  vendor("Paper Tide Print", "Print and signage", "Lisbon", "2027-01-10");
  vendor("Oak & Canvas", "Merchandise", "Leeds", null);
  const line = (id: string, item: string, quantity: number, unit: string, spec = "", criteria = ""): Line => ({ id, item, quantity, unit, spec, criteria });
  const request = (d: number, input: Partial<PurchaseInput> & Pick<PurchaseInput, "title" | "lines">) =>
    ok(savePurchase(s, null, { scope: "s2-e03", kind: "goods", department: "Production", ownerId: "production-lead", approverId: "finance-lead", site: "Main stage, loading bay", needBy: "2027-03-10", budget: 5000, link: "", ...input }, day(d)));
  const approve = (id: string, d: number) => { ok(submitPurchase(s, id, day(d))); const p = purchaseById(s, id); ok(decidePurchase(s, id, p.spec, p.budget, true, "", day(d, "finance-lead"))); };
  const quote = (id: string, vendorId: string, d: number, lines: QuoteLine[], more: Partial<Terms> = {}) => {
    ok(sendQuote(s, id, vendorId, inviteOf(purchaseById(s, id), vendorId)!.quotes.length, { currency: "EUR", freight: "included", taxIncluded: false, taxRate: 23, leadDays: 10, validUntil: "2027-01-31", terms: "30 days after the invoice", note: "", link: "", ...more, lines }, day(d, PARTY)));
  };

  request(8, { title: "Wedge monitors and mixer", lines: [line("l1", "Wedge monitor", 8, "piece", "12 inch, matched pairs"), line("l2", "Monitor mixer", 1, "piece", "At least 24 channels")] });
  approve("r1", 9);
  ok(invite(s, "r1", ["v1", "v2"], "2026-12-20", today, day(10)));
  quote("r1", "v1", 14, [{ lineId: "l1", quantity: 8, price: 160 }, { lineId: "l2", quantity: 1, price: 900 }], { leadDays: 5 });
  quote("r1", "v2", 15, [{ lineId: "l1", quantity: 8, price: 150 }, { lineId: "l2", quantity: 1, price: 860 }], { freight: 240 });
  quote("r1", "v2", 18, [{ lineId: "l1", quantity: 8, price: 145 }, { lineId: "l2", quantity: 1, price: 860 }], { freight: 240, note: "Lower price after a call. Freight is one van, both ways." });

  request(9, { title: "Entrance and direction signs", department: "Creative", ownerId: "creative-lead", site: "Entrance A", budget: 900, lines: [line("l1", "Foam board sign", 10, "piece", "100 × 70 cm, both sides", "No scratches, colours as in the proof")] });
  approve("r2", 10);
  ok(invite(s, "r2", ["v3"], "2026-12-14", today, day(10, "creative-lead")));
  quote("r2", "v3", 12, [{ lineId: "l1", quantity: 10, price: 48 }], { freight: 30 });
  ok(award(s, "r2", { vendorId: "v3", quoteN: 1, quantities: { l1: 10 }, freight: 30, reason: "The only local printer with this size in stock." }, "2026-12-13", day(13, "creative-lead")));
  ok(answerOrder(s, "o1", 1, "accepted", "", day(14, PARTY)));
  ok(receive(s, "o1", { note: "DN-118", carrier: "Own van", link: "", remark: "Two boards have broken corners.", lines: [{ lineId: "l1", accepted: 8, damaged: 2, rejected: 0 }] }, day(20)));
  ok(addInvoice(s, "o1", { number: "PT-2041", link: "", freight: 30, lines: [{ lineId: "l1", quantity: 10, price: 48 }] }, day(21, "finance-lead")));
  ok(proposeFix(s, "o1", "x1", "replacement", "New boards by 8 January.", day(22, PARTY)));

  request(21, { title: "Crew T-shirts", department: "Merchandise", ownerId: "commercial-lead", approverId: "creative-lead", site: "FoN office", needBy: "2027-02-20", budget: 1400, lines: [line("l1", "T-shirt, black", 120, "piece", "Sizes S to XXL, print on the back")] });
  ok(submitPurchase(s, "r3", day(21, "commercial-lead")));
  return s;
}
export const SAMPLE_PURCHASING: Purchasing = sample();
