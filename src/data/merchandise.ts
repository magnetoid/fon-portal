/**
 * Merchandise: products, places, movements, till sales, counts and closing.
 * Stock is never typed in. It is the sum of movements, and a movement is only added, never changed.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import { money } from "./artists";
import type { Act } from "./cases";
import { toCsv } from "./csv";
import { providers, type Finance, type Sale } from "./finance";
import { cents, sum } from "./obligations";
import { isSignedIn } from "./me";
import { BATCH, batched, codeOf, isSharedId, nextId, tag } from "./numbering";
import { CURRENCIES } from "./plan";
import { current, type Purchasing } from "./purchases";
import { formatDate, safeLink, type Scope } from "./work";

export type Variant = { id: string; sku: string; size: string; colour: string; barcode: string };
export type Product = { id: string; name: string; status: "draft" | "active" | "archived"; artwork: string; unit: string; cost: number | null; currency: string; variants: Variant[];
  /** One approved version of a file in the Media Library. `artwork` is a plain link, for files that are not there. */
  art?: { assetId: string; pin: number } | null;
  /** What was left out for this person: the cost. */
  hidden?: string;
};
/** One price list for each episode. Sales keep the price they were made at. */
export type Price = { id?: string; scope: Scope; productId: string; price: number; currency: string; taxRate: number; by: string; at: string };
/** Warehouses and online fulfilment belong to the company. A stand belongs to one episode. */
export type Place = { id: string; name: string; kind: "warehouse" | "online" | "stand"; scope: Scope; ownerId: string };
export type Condition = "good" | "damaged";
type Spot = { placeId: string; condition: Condition } | null;
export type MovementKind = "receipt" | "sent" | "arrived" | "returned-transfer" | "lost" | "sale" | "return" | "damage" | "repair" | "write-off" | "count" | "reversal";
export const KINDS: Record<MovementKind, string> = { receipt: "Received", sent: "Sent", arrived: "Arrived", "returned-transfer": "Came back", lost: "Lost on the way", sale: "Sold", return: "Returned", damage: "Damaged", repair: "Fit to sell again", "write-off": "Written off", count: "Corrected after a count", reversal: "Reversed" };
/** `when` is the time it happened, `at` the time somebody recorded it. A late till line has an earlier `when`. */
export type Movement = { id: string; kind: MovementKind; scope: Scope; variantId: string; quantity: number; from: Spot; to: Spot; ref: string; reason: string; reverses: string; when: string; by: string; at: string;
  /** What was recorded in one step, and the till list, transfer or count it comes from. Goods and record are saved together. */
  batch?: string; source?: string };
export type Lines = { variantId: string; quantity: number }[];
export type TransferReceipt = { note: string; lines: { variantId: string; good: number; damaged: number }[]; by: string; at: string };
export type Transfer = { id: string; code: string; scope: Scope; from: string; to: string; ownerId: string; note: string; lines: Lines; state: "planned" | "sent" | "cancelled"; receipts: TransferReceipt[]; by: string; at: string };
export type Hold = { id: string; scope: Scope; placeId: string; variantId: string; quantity: number; purpose: string; until: string; released: boolean };
/** A line as the till reported it. Its value counts at once. Stock moves when both the item and the place are known. */
export type TillLine = {
  scope: Scope; provider: string; order: string; line: string; kind: "sale" | "return"; of: string; item: string; place: string; when: string; quantity: number; price: number; discount: number; tax: number; fee: number;
  method: string; currency: string; condition: Condition; reason: string; variantId: string; placeId: string; by: string; at: string;
  /** The list it came with. */
  batch?: string;
  /** What was left out for this person: the money. */
  hidden?: string;
};
/** What the till calls an item or a place. `id` is the item or place, and `key` the match itself. */
export type Match = { key?: string; provider: string; kind: "item" | "place"; code: string; id: string; scope: Scope };
export type Fix = { variantId: string; quantity: number; reason: string; ownerId: string; approved: Act | null } & Act;
/** `at` is the frozen moment. Everything later is not part of the count. */
export type Count = { id: string; scope: Scope; placeId: string; at: string; by: string; sheet: string; lines: { variantId: string; counted: number }[] | null; fixes: Fix[] };
export type Closing = { scope: Scope; n: number; report: Report; accepted: { text: string; reason: string }[]; by: string; at: string; reopened: null | (Act & { reason: string }) };
/** How many of an item a stand should have at hand. */
export type Level = { placeId: string; variantId: string; quantity: number };
/** Cash and card slips counted when a shift ends. `at` is the frozen moment. The expected amounts are worked out from the till each time. */
export type Shift = {
  id: string; scope: Scope; placeId: string; currency: string; float: number; cash: number; card: number; note: string;
  answer: null | (Act & { reason: string; ownerId: string }); review: null | (Act & { cash: number; card: number });
  /** What was left out for this person: the money. Then it only says whether something is still "off". */
  hidden?: string;
} & Act;
export type Merchandise = { products: Product[]; prices: Price[]; places: Place[]; movements: Movement[]; transfers: Transfer[]; holds: Hold[]; till: TillLine[]; matches: Match[]; counts: Count[]; closings: Closing[]; levels?: Level[]; shifts?: Shift[] };
// `levels` and `shifts` are missing in what a browser saved earlier.
export const EMPTY_MERCHANDISE: Merchandise = { products: [], prices: [], places: [], movements: [], transfers: [], holds: [], till: [], matches: [], counts: [], closings: [] };
export type R = Merchandise | string;

const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;
const known = (c: string) => (CURRENCIES as readonly string[]).includes(c);
export const LEAD = "commercial-lead";
const TRANSIT = "transit:";
const total = (list: { quantity: number }[]) => list.reduce((n, x) => n + x.quantity, 0);

export const closingOf = (s: Merchandise, scope: Scope) => s.closings.findLast((c) => c.scope === scope);
export const isClosed = (s: Merchandise, scope: Scope) => { const c = closingOf(s, scope); return !!c && !c.reopened; };
const CLOSED = "Merchandise is closed for this episode. Reopen it first.";
export const variants = (s: Merchandise) => s.products.flatMap((product) => product.variants.map((v) => ({ ...v, product })));
export function variantName(s: Merchandise, id: string): string {
  const v = variants(s).find((x) => x.id === id);
  return v ? [v.product.name, v.colour, v.size].filter(Boolean).join(", ") : "Unknown item";
}
export const placeName = (s: Merchandise, id: string) => (id.startsWith(TRANSIT) ? "On the way" : (s.places.find((p) => p.id === id)?.name ?? "Unknown place"));
/** The places one episode works with: its own stands, and the shared ones. */
export const placesOf = (s: Merchandise, scope: Scope) => s.places.filter((p) => p.scope === scope || p.scope === "company");

/* ---------- Products, prices and places ---------- */

export const emptyProduct = (): Product => ({ id: "", name: "", status: "draft", artwork: "", unit: "piece", cost: null, currency: "EUR", variants: [] });
const used = (s: Merchandise, variantId: string) => s.movements.some((m) => m.variantId === variantId) || s.till.some((x) => x.variantId === variantId) || s.transfers.some((t) => t.lines.some((l) => l.variantId === variantId)) || s.matches.some((m) => m.id === variantId);
export function saveProduct(s: Merchandise, input: Product): R {
  const old = s.products.find((p) => p.id === input.id);
  const name = input.name.trim();
  if (!name) return "Enter the name of the product.";
  if (s.products.some((p) => p.id !== input.id && same(p.name, name))) return `${name} already exists.`;
  if (input.cost !== null && !(input.cost >= 0)) return "The cost cannot be below zero.";
  if (input.artwork.trim() && !safeLink(input.artwork)) return "Paste a full link that starts with https://";
  if (input.status === "active" && !input.variants.length) return "Add at least one size or colour before it is active.";
  if (input.variants.some((v) => !v.sku.trim())) return "Every line needs its own code (SKU).";
  const others = variants(s).filter((v) => v.product.id !== input.id);
  for (const [i, v] of input.variants.entries()) {
    const rest = [...others, ...input.variants.slice(0, i)];
    if (rest.some((x) => same(x.sku, v.sku))) return `The code ${v.sku.trim()} is already used.`;
    if (v.barcode.trim() && rest.some((x) => same(x.barcode, v.barcode))) return `The barcode ${v.barcode.trim()} is already used.`;
  }
  const gone = old?.variants.find((v) => !input.variants.some((x) => x.id === v.id) && used(s, v.id));
  if (gone) return `${gone.sku} already has stock or sales, so it cannot be removed.`;
  const left = input.status === "archived" && old ? old.variants.reduce((n, v) => n + stockEverywhere(s, v.id), 0) : 0;
  if (left) return `${left} of these are still in stock.`;
  const taken: { id: string }[] = [...variants(s)];
  const newId = () => { const id = nextId("v", taken); taken.push({ id }); return id; };
  const list = input.variants.map((v) => ({ id: v.id || newId(), sku: v.sku.trim(), size: v.size.trim(), colour: v.colour.trim(), barcode: v.barcode.trim() }));
  return { ...s, products: swap(s.products, { ...input, name, artwork: input.artwork.trim(), unit: input.unit.trim() || "piece", variants: list, id: input.id || nextId("p", s.products) }) };
}
export const priceOf = (s: Merchandise, scope: Scope, productId: string) => s.prices.findLast((p) => p.scope === scope && p.productId === productId);
export function setPrice(s: Merchandise, input: { scope: Scope; productId: string; price: number | null; currency: string; taxRate: number | null }, act: Act): R {
  if (isClosed(s, input.scope)) return CLOSED;
  if (input.price === null || !(input.price >= 0)) return "Enter the price.";
  if (input.taxRate === null || !(input.taxRate >= 0) || input.taxRate > 100) return "Enter the tax rate, from 0 to 100.";
  if (!known(input.currency)) return "Choose the currency.";
  return { ...s, prices: [...s.prices, { ...input, price: cents(input.price), taxRate: input.taxRate, ...act, ...tag("r", s.prices) }] };
}
export function savePlace(s: Merchandise, input: Place): R {
  const old = s.places.find((p) => p.id === input.id);
  const name = input.name.trim();
  const scope = input.kind === "stand" ? input.scope : "company";
  if (!name) return "Enter the name of the place.";
  if (input.kind === "stand" && (scope === "company" || !scope)) return "Choose the episode of this stand.";
  if (s.places.some((p) => p.id !== input.id && p.scope === scope && same(p.name, name))) return `${name} already exists.`;
  if (old && (old.kind !== input.kind || old.scope !== scope) && s.movements.some((m) => m.from?.placeId === old.id || m.to?.placeId === old.id)) return "This place already has movements, so its kind stays.";
  return { ...s, places: swap(s.places, { ...input, name, scope, id: input.id || nextId("l", s.places) }) };
}

/* ---------- Stock ---------- */

/** Up to and including the moment `until`, by the time things happened. */
export function balance(s: Merchandise, placeId: string, variantId: string, condition: Condition = "good", until = ""): number {
  let n = 0;
  for (const m of s.movements) {
    if (m.variantId !== variantId || (until && m.when > until)) continue;
    if (m.to?.placeId === placeId && m.to.condition === condition) n += m.quantity;
    if (m.from?.placeId === placeId && m.from.condition === condition) n -= m.quantity;
  }
  return n;
}
/** Everything the company still has, also damaged and on the way. */
export const stockEverywhere = (s: Merchandise, variantId: string) => s.movements.reduce((n, m) => (m.variantId === variantId ? n + (m.to ? m.quantity : 0) - (m.from ? m.quantity : 0) : n), 0);
const activeHolds = (s: Merchandise, today: string) => s.holds.filter((h) => !h.released && (!today || h.until >= today));
export function stockAt(s: Merchandise, placeId: string, variantId: string, today: string) {
  const good = balance(s, placeId, variantId);
  const held = total(activeHolds(s, today).filter((h) => h.placeId === placeId && h.variantId === variantId)) + total(s.transfers.filter((t) => t.state === "planned" && t.from === placeId).flatMap((t) => t.lines.filter((l) => l.variantId === variantId)));
  const coming = s.transfers.filter((t) => t.state === "sent" && t.to === placeId).reduce((n, t) => n + openIn(s, t, variantId), 0);
  return { good, held, free: good - held, coming, damaged: balance(s, placeId, variantId, "damaged") };
}
type NewMove = Omit<Movement, "id" | "by" | "at" | "reverses" | "when" | "reason"> & Partial<Pick<Movement, "reverses" | "when" | "reason" | "source">>;
/** Only for somebody who is signed in. The samples do not need it. */
const from = (source: string) => (isSignedIn() ? { source } : {});
function post(s: Merchandise, moves: NewMove[], act: Act): Merchandise {
  const real = moves.filter((m) => m.quantity > 0), n = isSignedIn() ? 0 : Number(nextId("m", s.movements).slice(1));
  const next = real.map((m, i): Movement => ({ reason: "", reverses: "", when: act.at, ...m, id: n ? `m${n + i}` : nextId("m", []), by: act.by, at: act.at }));
  if (n) return { ...s, movements: [...s.movements, ...next] };
  // One record for each event and source, because each is saved together with what it comes from.
  return { ...s, movements: [...s.movements, ...[...Map.groupBy(next, (m) => `${m.scope}|${m.source ?? ""}`).values()].flatMap((part) => batched("g", part, s.movements))] };
}
const good = (placeId: string): Spot => ({ placeId, condition: "good" });
const damaged = (placeId: string): Spot => ({ placeId, condition: "damaged" });
function checkLines(lines: Lines): string {
  if (!lines.length || !lines.some((l) => l.quantity)) return "Enter how many.";
  return lines.every((l) => l.variantId && whole(l.quantity)) ? "" : "Enter whole numbers, not below zero.";
}

/** Goods that arrive without an order in the portal. The document number stops a second entry. */
export function receiveGoods(s: Merchandise, scope: Scope, placeId: string, lines: Lines, ref: string, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  if (!placeId) return "Choose the place.";
  if (!ref.trim()) return "Enter the number of the delivery note.";
  if (s.movements.some((m) => m.kind === "receipt" && same(m.ref, ref) && !reversed(s, m))) return `Delivery note ${ref.trim()} was already recorded. Nothing was counted twice.`;
  return checkLines(lines) || post(s, lines.map((l) => ({ ...l, kind: "receipt", scope, from: null, to: good(placeId), ref: ref.trim() })), act);
}
export type Delivery = { key: string; scope: Scope; order: string; note: string; item: string; quantity: number };
/** Accepted order lines for Merchandise that are not in stock yet. Each one can be booked once. */
export function deliveries(s: Merchandise, p: Purchasing): Delivery[] {
  return p.orders.filter((o) => p.purchases.find((x) => x.id === o.purchaseId)?.department === "Merchandise").flatMap((o) => o.receipts.flatMap((r) => r.lines.filter((l) => l.accepted > 0).map((l): Delivery => ({ key: `${o.code} ${r.note} ${l.lineId}`, scope: o.scope, order: o.code, note: r.note, item: current(o).lines.find((x) => x.lineId === l.lineId) ? (p.purchases.find((x) => x.id === o.purchaseId)!.lines.find((x) => x.id === l.lineId)?.item ?? "Item") : "Item", quantity: l.accepted }))))
    .filter((d) => !s.movements.some((m) => m.kind === "receipt" && m.ref === d.key && !reversed(s, m)));
}
export function bookDelivery(s: Merchandise, p: Purchasing, key: string, placeId: string, lines: Lines, act: Act): R {
  const d = deliveries(s, p).find((x) => x.key === key);
  if (!d) return "This delivery is already in stock. Nothing was counted twice.";
  if (isClosed(s, d.scope)) return CLOSED;
  if (!placeId) return "Choose the place.";
  const bad = checkLines(lines);
  if (bad) return bad;
  if (total(lines) !== d.quantity) return `${d.quantity} were accepted, and you divided ${total(lines)}.`;
  return post(s, lines.map((l) => ({ ...l, kind: "receipt", scope: d.scope, from: null, to: good(placeId), ref: key })), act);
}
/** Damage, repair and write-off. A write-off takes only damaged goods, so nothing good disappears in one step. */
export function changeCondition(s: Merchandise, scope: Scope, kind: "damage" | "repair" | "write-off", placeId: string, variantId: string, quantity: number | null, reason: string, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  if (!placeId || !variantId) return "Choose the place and the item.";
  if (!whole(quantity) || !quantity) return "Enter how many.";
  if (!reason.trim()) return "Say why.";
  const from = kind === "damage" ? good(placeId) : damaged(placeId);
  const have = balance(s, placeId, variantId, from!.condition);
  if (quantity > have) return `Only ${have} ${from!.condition === "good" ? "in good condition" : "damaged"} here.`;
  return post(s, [{ kind, scope, variantId, quantity, from, to: kind === "damage" ? damaged(placeId) : kind === "repair" ? good(placeId) : null, ref: "", reason: reason.trim() }], act);
}
export const reversed = (s: Merchandise, m: Movement) => s.movements.some((x) => x.reverses === m.id);
/** Sales are corrected with a return, transfers when they arrive, counts with a new count. */
export const canReverse = (s: Merchandise, m: Movement) => ["receipt", "damage", "repair", "write-off"].includes(m.kind) && !reversed(s, m);
export function reverseMovement(s: Merchandise, id: string, reason: string, act: Act): R {
  const m = s.movements.find((x) => x.id === id)!;
  if (isClosed(s, m.scope)) return CLOSED;
  if (!canReverse(s, m)) return reversed(s, m) ? "This movement was already reversed." : "Only received, damaged, repaired and written-off goods can be reversed here.";
  if (!reason.trim()) return "Say what was wrong.";
  if (m.to && balance(s, m.to.placeId, m.variantId, m.to.condition) < m.quantity) return `Some of these already left ${placeName(s, m.to.placeId)}.`;
  return post(s, [{ kind: "reversal", scope: m.scope, variantId: m.variantId, quantity: m.quantity, from: m.to, to: m.from, ref: m.ref, reason: reason.trim(), reverses: m.id }], act);
}

/* ---------- Holds ---------- */

export function addHold(s: Merchandise, input: Omit<Hold, "id" | "released" | "until" | "quantity"> & { until: string | null; quantity: number | null }, today: string): R {
  if (isClosed(s, input.scope)) return CLOSED;
  if (!input.placeId || !input.variantId) return "Choose the place and the item.";
  if (!whole(input.quantity) || !input.quantity) return "Enter how many.";
  if (!input.purpose.trim()) return "Say who or what it is kept for.";
  if (!input.until || input.until < today) return "Pick a day that has not passed.";
  const { free } = stockAt(s, input.placeId, input.variantId, today);
  if (input.quantity > free) return `Only ${Math.max(0, free)} are free here.`;
  return { ...s, holds: [...s.holds, { ...input, quantity: input.quantity, until: input.until, purpose: input.purpose.trim(), id: nextId("h", s.holds), released: false }] };
}
export const releaseHold = (s: Merchandise, id: string): Merchandise => ({ ...s, holds: s.holds.map((h) => (h.id === id ? { ...h, released: true } : h)) });
export const holdsOf = (s: Merchandise, scope: Scope, today: string) => activeHolds(s, today).filter((h) => h.scope === scope);

/* ---------- Transfers ---------- */

const transferById = (s: Merchandise, id: string) => s.transfers.find((t) => t.id === id)!;
/** What was sent and neither arrived, came back nor was written off. */
export const openIn = (s: Merchandise, t: Transfer, variantId: string) => balance(s, TRANSIT + t.id, variantId);
export const openOf = (s: Merchandise, t: Transfer) => (t.state === "sent" ? t.lines.reduce((n, l) => n + openIn(s, t, l.variantId), 0) : 0);
export type TransferInput = { from: string; to: string; ownerId: string; note: string; lines: Lines };
/** A planned transfer already keeps its goods, so nobody promises them twice. */
export function planTransfer(s: Merchandise, input: TransferInput, scope: Scope, today: string, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  const from = s.places.find((p) => p.id === input.from);
  const to = s.places.find((p) => p.id === input.to);
  if (!from || !to) return "Choose where the goods go from and to.";
  if (from.id === to.id) return "Choose two different places.";
  if (to.scope !== "company" && isClosed(s, to.scope)) return CLOSED;
  const lines = input.lines.filter((l) => l.quantity);
  const bad = checkLines(lines);
  if (bad) return bad;
  if (new Set(lines.map((l) => l.variantId)).size !== lines.length) return "Use each item once.";
  for (const l of lines) { const { free } = stockAt(s, from.id, l.variantId, today); if (l.quantity > free) return `Only ${Math.max(0, free)} × ${variantName(s, l.variantId)} are free at ${from.name}.`; }
  const id = nextId("t", s.transfers);
  return { ...s, transfers: [...s.transfers, { id, code: codeOf("TR", id), scope, from: from.id, to: to.id, ownerId: input.ownerId, note: input.note.trim(), lines, state: "planned", receipts: [], ...act }] };
}
export function sendTransfer(s: Merchandise, id: string, act: Act): R {
  const t = transferById(s, id);
  if (isClosed(s, t.scope)) return CLOSED;
  if (t.state !== "planned") return "This transfer was already sent or cancelled.";
  const short = t.lines.find((l) => balance(s, t.from, l.variantId) < l.quantity);
  if (short) return `Only ${balance(s, t.from, short.variantId)} × ${variantName(s, short.variantId)} are left at ${placeName(s, t.from)}.`;
  return post({ ...s, transfers: swap(s.transfers, { ...t, state: "sent" }) }, t.lines.map((l) => ({ ...l, kind: "sent", scope: t.scope, from: good(t.from), to: good(TRANSIT + t.id), ref: t.code, ...from(`transfer:${t.id}`) })), act);
}
export function cancelTransfer(s: Merchandise, id: string): R {
  const t = transferById(s, id);
  return t.state === "planned" ? { ...s, transfers: swap(s.transfers, { ...t, state: "cancelled" }) } : "The goods are already on the way. Receive them, or record that they came back.";
}
/** Only what was really counted at the door. The rest stays open until somebody finds out what happened. */
export function receiveTransfer(s: Merchandise, id: string, input: Omit<TransferReceipt, "by" | "at">, act: Act): R {
  const t = transferById(s, id);
  if (isClosed(s, t.scope)) return CLOSED;
  if (t.state !== "sent") return "This transfer was not sent yet.";
  if (!input.note.trim()) return "Enter the number of the delivery note.";
  if (t.receipts.some((r) => same(r.note, input.note))) return `Delivery note ${input.note.trim()} was already recorded. Nothing was counted twice.`;
  if (input.lines.some((l) => !whole(l.good) || !whole(l.damaged))) return "Enter whole numbers, not below zero.";
  const lines = input.lines.filter((l) => l.good + l.damaged);
  if (!lines.length) return "Enter what arrived.";
  const over = lines.find((l) => l.good + l.damaged > openIn(s, t, l.variantId));
  if (over) return `Only ${openIn(s, t, over.variantId)} × ${variantName(s, over.variantId)} are still on the way.`;
  return post({ ...s, transfers: swap(s.transfers, { ...t, receipts: [...t.receipts, { note: input.note.trim(), lines, ...act }] }) }, lines.flatMap((l) => ([[l.good, good(t.to)], [l.damaged, damaged(t.to)]] as const).map(([quantity, to]) => ({ kind: "arrived" as const, scope: t.scope, variantId: l.variantId, quantity, from: good(TRANSIT + t.id), to, ref: t.code, ...from(`transfer:${t.id}`) }))), act);
}
export function settleMissing(s: Merchandise, id: string, variantId: string, kind: "returned-transfer" | "lost", quantity: number | null, reason: string, act: Act): R {
  const t = transferById(s, id);
  if (isClosed(s, t.scope)) return CLOSED;
  if (!whole(quantity) || !quantity) return "Enter how many.";
  if (quantity > openIn(s, t, variantId)) return `Only ${openIn(s, t, variantId)} are still open.`;
  if (!reason.trim()) return "Say what happened.";
  return post(s, [{ kind, scope: t.scope, variantId, quantity, from: good(TRANSIT + t.id), to: kind === "lost" ? null : good(t.from), ref: t.code, reason: reason.trim(), ...from(`transfer:${t.id}`) }], act);
}

/* ---------- Filling the stands ---------- */

const standsOf = (s: Merchandise, scope: Scope) => s.places.filter((p) => p.kind === "stand" && p.scope === scope);
export const levelOf = (s: Merchandise, placeId: string, variantId: string) => s.levels?.find((l) => l.placeId === placeId && l.variantId === variantId)?.quantity ?? 0;
/** An empty or zero level means that nobody has to bring this item. */
export function setLevels(s: Merchandise, placeId: string, amounts: Record<string, number | null>): R {
  const place = s.places.find((p) => p.id === placeId);
  if (!place || place.kind !== "stand") return "Choose the stand.";
  if (isClosed(s, place.scope)) return CLOSED;
  if (Object.values(amounts).some((n) => n !== null && !whole(n))) return "Enter whole numbers, not below zero.";
  // What others see goes to zero. It does not disappear.
  const next = Object.entries(amounts).filter(([variantId, n]) => n || (isSignedIn() && levelOf(s, placeId, variantId))).map(([variantId, n]) => ({ placeId, variantId, quantity: n ?? 0 }));
  return { ...s, levels: [...(s.levels ?? []).filter((l) => l.placeId !== placeId || !(l.variantId in amounts)), ...next] };
}
/** What is below its level, after everything that is planned or on the way. */
export function restock(s: Merchandise, scope: Scope, today: string) {
  const places = placesOf(s, scope);
  return standsOf(s, scope).flatMap((p) => (s.levels ?? []).filter((l) => l.placeId === p.id && l.quantity).flatMap((l) => {
    const { free, coming } = stockAt(s, p.id, l.variantId, today);
    const planned = total(s.transfers.filter((t) => t.state === "planned" && t.to === p.id).flatMap((t) => t.lines.filter((x) => x.variantId === l.variantId)));
    const need = l.quantity - Math.max(0, free) - coming - planned;
    if (need <= 0) return [];
    // Goods at another stand are the last choice.
    const from = places.filter((x) => x.id !== p.id).map((x) => ({ placeId: x.id, stand: x.kind === "stand", free: stockAt(s, x.id, l.variantId, today).free })).filter((x) => x.free > 0).toSorted((a, b) => Number(a.stand) - Number(b.stand) || b.free - a.free);
    return [{ placeId: p.id, ownerId: p.ownerId, variantId: l.variantId, level: l.quantity, free, coming: coming + planned, need, from }];
  }));
}

/* ---------- The till ---------- */

export const lineKey = (x: Pick<TillLine, "order" | "line">) => `${x.order}/${x.line}`;
const matchOf = (s: Merchandise, x: Pick<TillLine, "provider">, kind: Match["kind"], code: string, scope: Scope) => s.matches.find((m) => m.kind === kind && same(m.provider, x.provider) && same(m.code, code) && (kind === "item" || m.scope === scope))?.id ?? "";
const unmatched = (x: TillLine) => !x.variantId || !x.placeId;
export const waiting = (s: Merchandise, scope: Scope) => s.till.filter((x) => x.scope === scope && unmatched(x));
const moveOf = (x: TillLine): NewMove => ({ kind: x.kind, scope: x.scope, variantId: x.variantId, quantity: x.quantity, from: x.kind === "sale" ? good(x.placeId) : null, to: x.kind === "return" ? { placeId: x.placeId, condition: x.condition } : null, ref: `${x.provider} ${lineKey(x)}`, reason: x.reason, when: x.when, ...(x.batch ? { source: `till:${x.batch}` } : {}) });
/** A till is never refused because of low stock: the goods are already gone. */
function addLines(s: Merchandise, lines: TillLine[], act: Act): Merchandise {
  const kept = batched("q", lines.map(({ batch: _batch, ...x }): TillLine => x), s.till);
  return post({ ...s, till: [...s.till, ...kept] }, kept.filter((x) => !unmatched(x)).map(moveOf), act);
}
export const returnsOf = (s: Merchandise, x: TillLine) => s.till.filter((y) => y.kind === "return" && same(y.provider, x.provider) && y.of === lineKey(x));
export const openToReturn = (s: Merchandise, x: TillLine) => x.quantity - total(returnsOf(s, x));

export const PORTAL = "Portal";
export const METHODS = ["Card", "Cash", "Online"].map((m) => ({ id: m, label: m }));
export function sellByHand(s: Merchandise, scope: Scope, input: { variantId: string; placeId: string; quantity: number | null; discount: number | null; method: string }, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  const v = variants(s).find((x) => x.id === input.variantId);
  if (!v || !input.placeId) return "Choose the place and the item.";
  const price = priceOf(s, scope, v.product.id);
  if (!price) return `${v.product.name} has no price for this episode yet.`;
  if (!whole(input.quantity) || !input.quantity) return "Enter how many.";
  const have = balance(s, input.placeId, v.id);
  if (input.quantity > have) return `Only ${Math.max(0, have)} are here.`;
  const gross = cents(input.quantity * price.price);
  const discount = cents(input.discount ?? 0);
  if (!(discount >= 0) || discount > gross) return "The discount is more than the price.";
  const order = isSignedIn() ? codeOf("S", nextId("s", [])) : `S-${s.till.filter((x) => x.provider === PORTAL && x.kind === "sale").length + 1}`;
  return addLines(s, [{ scope, provider: PORTAL, order, line: "1", kind: "sale", of: "", item: v.sku, place: "", when: act.at, quantity: input.quantity, price: price.price, discount, tax: cents(((gross - discount) * price.taxRate) / (100 + price.taxRate)), fee: 0, method: input.method, currency: price.currency, condition: "good", reason: "", variantId: v.id, placeId: input.placeId, ...act }], act);
}
/** Against the original sale, so nobody gets back more than they paid. */
export function returnByHand(s: Merchandise, key: { provider: string; order: string; line: string }, input: { quantity: number | null; refund: number | null; reason: string; condition: Condition; placeId: string }, act: Act): R {
  const x = s.till.find((y) => y.kind === "sale" && y.provider === key.provider && y.order === key.order && y.line === key.line)!;
  if (isClosed(s, x.scope)) return CLOSED;
  const open = openToReturn(s, x);
  if (x.hidden) return "Your role does not see what was paid, so somebody else has to record this return.";
  if (!x.variantId) return "Match this item first.";
  if (!whole(input.quantity) || !input.quantity) return "Enter how many.";
  if (input.quantity > open) return open ? `Only ${open} of this sale can still be returned.` : "All of this sale was already returned.";
  const back = returnsOf(s, x);
  const left = cents(x.quantity * x.price - x.discount - sum(back.map((y) => y.quantity * y.price)));
  if (input.refund === null || !(input.refund >= 0) || cents(input.refund) > left) return `The refund can be up to ${money(left, x.currency)}.`;
  if (!input.reason.trim()) return "Say why.";
  if (!input.placeId) return "Choose the place.";
  const paid = x.quantity * x.price - x.discount;
  return addLines(s, [{ ...x, kind: "return", order: x.order, line: `${x.line}-R${back.length + 1}`, of: lineKey(x), when: act.at, quantity: input.quantity, price: input.refund / input.quantity, discount: 0, tax: paid ? cents((x.tax * input.refund) / paid) : 0, fee: 0, condition: input.condition, reason: input.reason.trim(), placeId: input.placeId, ...act }], act);
}

export const TILL_COLUMNS = ["kind", "order", "line", "of", "item", "place", "time", "quantity", "price", "discount", "tax", "fee", "method", "currency", "condition", "reason"];
const NUMBERS = ["quantity", "price", "discount", "tax", "fee"] as const;
const splitRow = (line: string) => [...line.matchAll(/(?:^|[,;\t])(?:"((?:[^"]|"")*)"|([^,;\t]*))/g)].map((m) => (m[1]?.replaceAll('""', '"') ?? m[2] ?? "").trim());
const figures = (x: TillLine) => JSON.stringify([x.kind, x.of, x.item, x.place, x.when, x.quantity, x.price, x.discount, x.tax, x.fee, x.method, x.currency, x.condition]);
/** An offline till sends the same batch again. A known line is skipped, and one bad row stops the whole list. */
export function readTill(s: Merchandise, scope: Scope, provider: string, text: string, act: Act): { fresh: TillLine[]; known: number; errors: string[] } {
  const fresh: TillLine[] = [];
  const errors: string[] = [];
  let count = 0;
  if (!provider.trim()) return { fresh, known: 0, errors: ["Enter the name of the till."] };
  if (same(provider, PORTAL)) return { fresh, known: 0, errors: ["This name is kept for sales entered by hand."] };
  const rows = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim());
  const head = splitRow(rows[0] ?? "").map((h) => h.toLowerCase());
  const missing = TILL_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { fresh, known: 0, errors: [`Missing columns: ${missing.join(", ")}.`] };
  rows.slice(1).forEach((row, i) => {
    const cells = splitRow(row);
    const at = (c: string) => cells[head.indexOf(c)] ?? "";
    const bad = (why: string) => { errors.push(`Row ${i + 2}: ${why}`); };
    const n = Object.fromEntries(NUMBERS.map((c) => [c, at(c) === "" ? 0 : Number(at(c))])) as Pick<TillLine, (typeof NUMBERS)[number]>;
    const kind = at("kind").toLowerCase() as TillLine["kind"];
    const time = new Date(at("time"));
    if (kind !== "sale" && kind !== "return") return bad("kind has to be sale or return.");
    if (!at("order") || !at("line")) return bad("the order or the line is empty.");
    if (!at("item") || !at("place")) return bad("the item or the place is empty.");
    if (Number.isNaN(time.getTime())) return bad("write the time as 2027-03-13T21:40.");
    if (!Object.values(n).every((v) => v >= 0)) return bad("numbers cannot be below zero.");
    if (!whole(n.quantity) || !n.quantity) return bad("the quantity has to be a whole number.");
    if (n.discount + n.tax > cents(n.quantity * n.price)) return bad("discount and tax are more than the price.");
    if (!known(at("currency").toUpperCase())) return bad(`the currency ${at("currency") || "is missing"}${at("currency") ? " is not supported" : ""}.`);
    const condition = (at("condition").toLowerCase() || "good") as Condition;
    if (condition !== "good" && condition !== "damaged") return bad("condition has to be good or damaged.");
    const x: TillLine = { scope, provider: provider.trim(), order: at("order"), line: at("line"), kind, of: kind === "return" ? at("of") : "", item: at("item"), place: at("place"), when: time.toISOString(), ...n, method: at("method") || "Card", currency: at("currency").toUpperCase(), condition, reason: at("reason"), variantId: "", placeId: "", ...act };
    x.variantId = matchOf(s, x, "item", x.item, scope) || (variants(s).find((v) => same(v.sku, x.item) || (v.barcode && same(v.barcode, x.item)))?.id ?? "");
    x.placeId = matchOf(s, x, "place", x.place, scope);
    const all = [...s.till, ...fresh].filter((y) => same(y.provider, x.provider));
    const old = all.find((y) => lineKey(y) === lineKey(x));
    if (old) { if (figures(old) !== figures(x)) return bad(`${lineKey(x)} is already here with other figures.`); count++; return; }
    if (kind === "return") {
      const from = all.find((y) => y.kind === "sale" && lineKey(y) === x.of);
      if (!from) return bad(`the sale ${x.of || "it belongs to"} is not here.`);
      if (isSignedIn() && !from.batch && s.till.includes(from)) return bad(`${x.of} is a sample, so a return cannot be shared.`);
      if (from.scope !== scope || !same(from.item, x.item) || from.currency !== x.currency) return bad(`${x.of} is another item, currency or episode.`);
      const back = all.filter((y) => y.kind === "return" && y.of === x.of);
      if (total(back) + x.quantity > from.quantity) return bad(`more is returned than was sold in ${x.of}.`);
      if (cents(sum(back.map((y) => y.quantity * y.price)) + x.quantity * x.price) > cents(from.quantity * from.price - from.discount)) return bad(`the refund is more than was paid in ${x.of}.`);
    }
    fresh.push(x);
  });
  return { fresh, known: count, errors };
}
/** More lines than this do not fit in one step with their stock. */
const MOST = 2 * BATCH;
export function importTill(s: Merchandise, scope: Scope, provider: string, text: string, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  const r = readTill(s, scope, provider, text, act);
  if (r.errors.length) return `Nothing was added. ${r.errors[0]}`;
  if (!r.fresh.length) return r.known ? "All of these are already here. Nothing was added twice." : "There is nothing in this list.";
  if (isSignedIn() && r.fresh.length > MOST) return `Add at most ${MOST} new lines at once. This list has ${r.fresh.length}.`;
  return addLines(s, r.fresh, act);
}
/** One answer settles every waiting line with the same name, and later lists too. */
export function saveMatch(s: Merchandise, input: Match, act: Act): R {
  if (isClosed(s, input.scope)) return CLOSED;
  if (!input.id) return input.kind === "item" ? "Choose the item." : "Choose the place.";
  if (input.kind === "place" && !placesOf(s, input.scope).some((p) => p.id === input.id)) return "Choose a place of this episode.";
  if (s.matches.some((m) => m.kind === input.kind && same(m.provider, input.provider) && same(m.code, input.code) && (input.kind === "item" || m.scope === input.scope))) return `${input.code} is already matched.`;
  const next = { ...s, matches: [...s.matches, isSignedIn() ? { ...input, key: nextId("k", s.matches.map((m) => ({ id: m.key ?? "" }))) } : input] };
  const done: TillLine[] = [];
  const till = s.till.map((x) => {
    if (!unmatched(x) || !same(x.provider, input.provider) || isClosed(s, x.scope)) return x;
    const y = { ...x, variantId: x.variantId || matchOf(next, x, "item", x.item, x.scope), placeId: x.placeId || matchOf(next, x, "place", x.place, x.scope) };
    // A sale from the samples takes nothing out of real stock.
    if (isSignedIn() && !x.batch && isSharedId(input.id)) return x;
    if (!unmatched(y)) done.push(y);
    return y;
  });
  return post({ ...next, till }, done.map(moveOf), act);
}
/** Finance reads these and stores none of them. Cash is held by the stand, so it is a separate line there. */
export const financeSales = (s: Merchandise): Sale[] => s.till.map((x) => ({ scope: x.scope, provider: x.method.toLowerCase() === "cash" ? `${x.provider}, cash` : x.provider, ref: lineKey(x), kind: x.kind === "sale" ? "sale" : "refund", of: x.of, stream: "merchandise", date: x.when.slice(0, 10), quantity: x.quantity, gross: cents(x.quantity * x.price), discount: x.discount, tax: x.tax, fee: x.fee, currency: x.currency }));

/* ---------- Counts ---------- */

export const countReasons = ["Missing or stolen", "Given away", "Damaged and thrown away", "Mistake in an earlier entry", "Sale not in the till"].map((r) => ({ id: r, label: r }));
export function startCount(s: Merchandise, scope: Scope, placeId: string, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  if (!placeId) return "Choose the place.";
  if (s.counts.some((c) => c.placeId === placeId && !c.lines)) return "A count of this place is already open.";
  return { ...s, counts: [...s.counts, { id: nextId("c", s.counts), scope, placeId, ...act, sheet: "", lines: null, fixes: [] }] };
}
/** Items that were ever at this place before the frozen moment. */
export const toCount = (s: Merchandise, c: Count) => [...new Set(s.movements.filter((m) => m.when <= c.at && (m.to?.placeId === c.placeId || m.from?.placeId === c.placeId)).map((m) => m.variantId))];
export function saveCount(s: Merchandise, id: string, lines: { variantId: string; counted: number | null }[], sheet: string): R {
  const c = s.counts.find((x) => x.id === id)!;
  if (isClosed(s, c.scope)) return CLOSED;
  if (c.lines) return "This count is finished. Count again to correct it.";
  if (!lines.length) return "There is nothing to count here.";
  const empty = lines.find((l) => !whole(l.counted));
  if (empty) return `Enter how many × ${variantName(s, empty.variantId)} you counted. Enter 0 when there are none.`;
  if (sheet.trim() && !safeLink(sheet)) return "Paste a full link that starts with https://";
  return { ...s, counts: swap(s.counts, { ...c, sheet: sheet.trim(), lines: lines.map((l) => ({ variantId: l.variantId, counted: l.counted! })) }) };
}
/** Worked out again each time, so a late sale from an offline till explains its own difference. */
export function compare(s: Merchandise, c: Count) {
  return [...new Set([...(c.lines ?? []).map((l) => l.variantId), ...toCount(s, c)])].map((variantId) => {
    const mine = s.movements.filter((m) => m.variantId === variantId && m.when <= c.at);
    const put = (kinds: MovementKind[], way: "to" | "from") => total(mine.filter((m) => kinds.includes(m.kind) && m[way]?.placeId === c.placeId && m[way]!.condition === "good"));
    const expected = balance(s, c.placeId, variantId, "good", c.at);
    const sold = put(["sale"], "from");
    const back = put(["return"], "to");
    const arrived = put(["receipt", "arrived", "returned-transfer"], "to");
    const sent = put(["sent"], "from");
    const counted = c.lines?.find((l) => l.variantId === variantId)?.counted ?? null;
    return { variantId, arrived, sent, sold, back, other: expected - (arrived - sent - sold + back), expected, counted, difference: counted === null ? 0 : counted - expected, fix: c.fixes.findLast((f) => f.variantId === variantId) };
  });
}
export const afterCount = (s: Merchandise, c: Count) => s.movements.filter((m) => m.when > c.at && (m.to?.placeId === c.placeId || m.from?.placeId === c.placeId));
export function proposeFix(s: Merchandise, countId: string, variantId: string, reason: string, ownerId: string, act: Act): R {
  const c = s.counts.find((x) => x.id === countId)!;
  if (isClosed(s, c.scope)) return CLOSED;
  const row = compare(s, c).find((x) => x.variantId === variantId);
  if (!row?.difference) return "There is no difference.";
  if (!reason) return "Choose the reason.";
  if (!ownerId) return "Choose who finds out what happened.";
  return { ...s, counts: swap(s.counts, { ...c, fixes: [...c.fixes.filter((f) => f.variantId !== variantId || f.approved), { variantId, quantity: row.difference, reason, ownerId, approved: null, ...act }] }) };
}
export function approveFix(s: Merchandise, countId: string, variantId: string, act: Act): R {
  const c = s.counts.find((x) => x.id === countId)!;
  if (isClosed(s, c.scope)) return CLOSED;
  const row = compare(s, c).find((x) => x.variantId === variantId);
  const fix = c.fixes.find((f) => f.variantId === variantId && !f.approved);
  if (!fix) return "There is nothing to approve.";
  if (row?.difference !== fix.quantity) return "The difference changed in the meantime. Look at it again.";
  const next = { ...s, counts: swap(s.counts, { ...c, fixes: c.fixes.map((f) => (f === fix ? { ...f, approved: act } : f)) }) };
  return post(next, [{ kind: "count", scope: c.scope, variantId, quantity: Math.abs(fix.quantity), from: fix.quantity < 0 ? good(c.placeId) : null, to: fix.quantity > 0 ? good(c.placeId) : null, ref: `Count ${c.id.slice(1)}`, reason: fix.reason, when: c.at, ...from(`stockcount:${c.id}`) }], act);
}
const lastCount = (s: Merchandise, scope: Scope, placeId: string) => s.counts.findLast((c) => c.scope === scope && c.placeId === placeId && c.lines);

/* ---------- Cash and card at the end of a shift ---------- */

export const shiftReasons = ["Wrong change given", "Sale not in the till", "Cash taken out for a purchase", "Card slip missing", "Counted or typed wrong", "Not known"].map((r) => ({ id: r, label: r }));
const isCash = (x: TillLine) => same(x.method, "cash");
/** Paid at this stand. Online payments never pass through it. */
const taken = (s: Merchandise, scope: Scope, placeId: string, currency: string, after: string, until = "") => s.till.filter((x) => x.scope === scope && x.placeId === placeId && x.currency === currency && !same(x.method, "online") && x.when > after && (!until || x.when <= until));
const value = (list: TillLine[]) => sum(list.map((x) => (x.kind === "sale" ? 1 : -1) * cents(x.quantity * x.price - x.discount)));
const earlier = (s: Merchandise, x: { scope: Scope; placeId: string; currency: string; at: string }) => (s.shifts ?? []).findLast((y) => y.scope === x.scope && y.placeId === x.placeId && y.currency === x.currency && y.at < x.at)?.at ?? "";
/** A late line from an offline till belongs to the shift in which it was sold, so the difference can still change. */
export function shiftResult(s: Merchandise, x: Shift) {
  // Without the amounts, the database says whether something is still open.
  if (x.hidden) return { expected: { cash: 0, card: 0 }, cash: 0, card: 0, state: !x.hidden.includes("off") ? (x.review ? "reviewed" as const : "matches" as const) : x.answer ? "review" as const : "explain" as const };
  const lines = taken(s, x.scope, x.placeId, x.currency, earlier(s, x), x.at);
  const expected = { cash: cents(x.float + value(lines.filter(isCash))), card: value(lines.filter((y) => !isCash(y))) };
  const cash = cents(x.cash - expected.cash), card = cents(x.card - expected.card);
  const done = !!x.review && x.review.cash === cash && x.review.card === card;
  return { expected, cash, card, state: done ? "reviewed" as const : !cash && !card ? "matches" as const : x.answer ? "review" as const : "explain" as const };
}
/** Sales at a stand that no count covers yet. */
export const uncounted = (s: Merchandise, scope: Scope) => standsOf(s, scope).flatMap((p) => [...new Set(s.till.filter((x) => x.scope === scope && x.placeId === p.id).map((x) => x.currency))].map((currency) => ({ placeId: p.id, currency, lines: taken(s, scope, p.id, currency, earlier(s, { scope, placeId: p.id, currency, at: "9" })).length }))).filter((x) => x.lines);
export function closeShift(s: Merchandise, scope: Scope, input: { placeId: string; currency: string; float: number | null; cash: number | null; card: number | null; note: string }, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  if (!standsOf(s, scope).some((p) => p.id === input.placeId)) return "Choose the stand.";
  if (!known(input.currency)) return "Choose the currency.";
  const { float, cash, card } = input;
  if (float === null || cash === null || card === null) return "Enter all three amounts. Enter 0 when there was none.";
  if (![float, cash, card].every((n) => n >= 0)) return "Amounts cannot be below zero.";
  return { ...s, shifts: [...(s.shifts ?? []), { id: nextId("z", s.shifts ?? []), scope, placeId: input.placeId, currency: input.currency, float: cents(float), cash: cents(cash), card: cents(card), note: input.note.trim(), answer: null, review: null, ...act }] };
}
function onShift(s: Merchandise, id: string, change: (x: Shift, r: ReturnType<typeof shiftResult>) => Shift | string): R {
  const x = s.shifts!.find((y) => y.id === id)!;
  if (isClosed(s, x.scope)) return CLOSED;
  const next = change(x, shiftResult(s, x));
  return typeof next === "string" ? next : { ...s, shifts: swap(s.shifts!, next) };
}
export const explainShift = (s: Merchandise, id: string, reason: string, ownerId: string, act: Act) => onShift(s, id, (x, r) =>
  r.state === "matches" || r.state === "reviewed" ? "There is nothing to explain." : !reason ? "Choose the reason." : !ownerId ? "Choose who finds out what happened." : { ...x, answer: { reason, ownerId, ...act } });
/** `seen` are the differences the reviewer looked at. They stay on record. */
export const reviewShift = (s: Merchandise, id: string, seen: { cash: number; card: number }, act: Act) => onShift(s, id, (x, r) =>
  r.state === "explain" ? "Somebody has to explain the difference first." : r.state !== "review" ? "There is nothing to accept." : seen.cash !== r.cash || seen.card !== r.card ? "The difference changed in the meantime. Look at it again." : { ...x, review: { cash: r.cash, card: r.card, ...act } });
const openShifts = (s: Merchandise, scope: Scope) => (s.shifts ?? []).filter((x) => x.scope === scope).map((x) => ({ x, r: shiftResult(s, x) })).filter(({ r }) => r.state === "explain" || r.state === "review");

/* ---------- Closing an episode ---------- */

export type Report = {
  items: { variantId: string; name: string; sku: string; arrived: number; sold: number; returned: number; returnedDamaged: number; writtenOff: number; corrected: number; left: number; damaged: number }[];
  money: { provider: string; currency: string; gross: number; discount: number; refunds: number; tax: number; fees: number; net: number; payout: number; open: number }[];
};
/** Stock of the stands of one episode. Money comes from Finance, so both show the same figures. */
export function reportOf(s: Merchandise, f: Finance, scope: Scope): Report {
  const stands = s.places.filter((p) => p.kind === "stand" && p.scope === scope).map((p) => p.id);
  const here = (x: Spot) => !!x && stands.includes(x.placeId);
  const mine = s.movements.filter((m) => m.scope === scope && (here(m.from) || here(m.to) || m.kind === "sale" || m.kind === "return"));
  const items = [...new Set(mine.map((m) => m.variantId))].map((variantId) => {
    const all = mine.filter((m) => m.variantId === variantId);
    const by = (...kinds: MovementKind[]) => all.filter((m) => kinds.includes(m.kind));
    const v = variants(s).find((x) => x.id === variantId)!;
    const at = (c: Condition) => stands.reduce((n, id) => n + balance(s, id, variantId, c), 0);
    const outside = (list: Movement[], way: "to" | "from") => total(list.filter((m) => here(m[way]) && !here(m[way === "to" ? "from" : "to"])));
    const inTransit = by("arrived").filter((m) => s.transfers.some((t) => t.code === m.ref && !stands.includes(t.from)));
    return { variantId, name: variantName(s, variantId), sku: v.sku, arrived: outside(by("receipt"), "to") + total(inTransit), sold: total(by("sale")), returned: total(by("return").filter((m) => m.to?.condition === "good")), returnedDamaged: total(by("return").filter((m) => m.to?.condition === "damaged")), writtenOff: total(by("write-off")), corrected: total(by("count").filter((m) => m.to)) - total(by("count").filter((m) => m.from)), left: at("good"), damaged: at("damaged") };
  });
  const sales = financeSales(s).filter((x) => x.scope === scope);
  const money = providers({ ...f, sales }, scope).filter((p) => sales.some((x) => same(x.provider, p.provider) && x.currency === p.currency)).map((p) => ({ provider: p.provider, currency: p.currency, gross: p.gross, discount: p.discount, refunds: p.refunds, tax: p.tax, fees: p.fees, net: p.earned, payout: p.received, open: p.balance }));
  return { items, money };
}
export function openPoints(s: Merchandise, f: Finance, scope: Scope, today: string): { key: string; text: string; href: string }[] {
  const at = (path: string) => `/${path}?episode=${scope}`;
  const stands = s.places.filter((p) => p.kind === "stand" && p.scope === scope);
  const lines = waiting(s, scope);
  return [
    ...(lines.length ? [{ key: `till ${lines.length}`, text: `${lines.length} till ${lines.length === 1 ? "line waits" : "lines wait"} for a match`, href: at("stand-sales") }] : []),
    ...s.transfers.filter((t) => t.scope === scope && (t.state === "planned" || openOf(s, t))).map((t) => ({ key: `transfer ${t.id} ${openOf(s, t)}`, text: t.state === "planned" ? `${t.code} was planned and not sent` : `${t.code}: ${openOf(s, t)} did not arrive`, href: at("transfers") })),
    ...stands.flatMap((p) => {
      const c = lastCount(s, scope, p.id);
      const items = variants(s).map((v) => ({ v, left: balance(s, p.id, v.id), bad: balance(s, p.id, v.id, "damaged") }));
      const left = items.reduce((n, x) => n + Math.abs(x.left), 0);
      const bad = items.reduce((n, x) => n + x.bad, 0);
      const moved = s.movements.some((m) => m.from?.placeId === p.id || m.to?.placeId === p.id);
      return [
        ...(!c && moved ? [{ key: `count ${p.id}`, text: `${p.name} was not counted`, href: at("stock-counts") }] : []),
        ...(c ? compare(s, c).filter((x) => x.difference).map((x) => ({ key: `difference ${c.id} ${x.variantId} ${x.difference}`, text: `${p.name}: ${variantName(s, x.variantId)}, ${x.difference > 0 ? `${x.difference} too many` : `${-x.difference} missing`}`, href: at("stock-counts") })) : []),
        ...(left ? [{ key: `left ${p.id} ${left}`, text: `${p.name}: ${left} unsold ${left === 1 ? "item is" : "items are"} still there`, href: at("transfers") }] : []),
        ...(bad ? [{ key: `damaged ${p.id} ${bad}`, text: `${p.name}: ${bad} damaged to decide on`, href: at("merchandise") }] : []),
      ];
    }),
    // Amounts stay out of the text, because not everybody may read them.
    ...openShifts(s, scope).map(({ x, r }) => ({ key: `shift ${x.id} ${r.cash} ${r.card}`, text: `${placeName(s, x.placeId)}: cash or card does not match on ${formatDate(x.at.slice(0, 10))}`, href: at("stock-counts") })),
    ...reportOf(s, f, scope).money.filter((m) => m.open).map((m) => ({ key: `money ${m.provider} ${m.currency} ${m.open}`, text: `${m.provider}: payouts and sales differ by ${money(Math.abs(m.open), m.currency)}`, href: at("sales") })),
  ];
}
export function closeMerchandise(s: Merchandise, f: Finance, scope: Scope, reasons: Record<string, string>, date: string | null, today: string, act: Act): R {
  if (isClosed(s, scope)) return "Merchandise is already closed for this episode.";
  if (date && today && date > today) return `The event is on ${formatDate(date)}. Close it afterwards.`;
  if (s.till.some((x) => x.scope === scope && x.hidden)) return "Your role does not see the amounts, so somebody else has to close this.";
  const open = openPoints(s, f, scope, today);
  const missing = open.filter((p) => !reasons[p.key]?.trim());
  if (missing.length) return `Settle this, or say why it may stay open: ${missing[0].text}${missing.length > 1 ? `, and ${missing.length - 1} more` : ""}.`;
  return { ...s, closings: [...s.closings, { scope, n: s.closings.filter((c) => c.scope === scope).length + 1, report: reportOf(s, f, scope), accepted: open.map((p) => ({ text: p.text, reason: reasons[p.key].trim() })), ...act, reopened: null }] };
}
export function reopenMerchandise(s: Merchandise, scope: Scope, reason: string, act: Act): R {
  if (!isClosed(s, scope)) return "Merchandise is open.";
  if (!reason.trim()) return "Say why it opens again.";
  const last = closingOf(s, scope)!;
  return { ...s, closings: s.closings.map((c) => (c === last ? { ...c, reopened: { ...act, reason: reason.trim() } } : c)) };
}

/* ---------- Spreadsheets ---------- */

export const stockCsv = (s: Merchandise, scope: Scope, today: string) => toCsv([["Place", "SKU", "Item", "Good", "Kept", "Free", "On the way here", "Damaged"], ...placesOf(s, scope).flatMap((p) => variants(s).map((v) => ({ v, x: stockAt(s, p.id, v.id, today) })).filter(({ x }) => x.good || x.held || x.coming || x.damaged).map(({ v, x }) => [p.name, v.sku, variantName(s, v.id), x.good, x.held, x.free, x.coming, x.damaged]))]);
export const reportCsv = (r: Report) => toCsv([["SKU", "Item", "Arrived", "Sold", "Returned", "Returned damaged", "Written off", "Corrected after a count", "Left", "Damaged"], ...r.items.map((i) => [i.sku, i.name, i.arrived, i.sold, i.returned, i.returnedDamaged, i.writtenOff, i.corrected, i.left, i.damaged]), [], ["Till", "Currency", "Sold", "Discounts", "Refunds", "Tax", "Fees", "Net sales", "Paid out", "Open"], ...r.money.map((m) => [m.provider, m.currency, m.gross, m.discount, m.refunds, m.tax, m.fees, m.net, m.payout, m.open])]);

/* ---------- What waits for somebody ---------- */

export type MerchStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; href: string; right: "edit" | "approve" };
export function merchSteps(s: Merchandise, personId: string): MerchStep[] {
  const scopes = [...new Set([...s.transfers, ...s.till, ...s.counts, ...(s.shifts ?? []), ...s.places.filter((p) => s.levels?.some((l) => l.placeId === p.id))].map((x) => x.scope))].filter((x) => !isClosed(s, x));
  return scopes.flatMap((scope): MerchStep[] => {
    const lines = waiting(s, scope);
    const at = (path: string) => `/${path}?episode=${scope}`;
    return [
      ...s.transfers.filter((t) => t.scope === scope && openOf(s, t)).map((t): MerchStep => (t.receipts.length
        ? { id: `missing ${t.id}`, text: "Find missing goods", title: `${openOf(s, t)} of ${t.code}`, scope, ownerId: t.ownerId, href: at("transfers"), right: "edit" }
        : { id: `receive ${t.id}`, text: "Receive goods", title: `${t.code} to ${placeName(s, t.to)}`, scope, ownerId: s.places.find((p) => p.id === t.to)!.ownerId, href: at("transfers"), right: "edit" })),
      ...(lines.length ? [{ id: `till ${scope}`, text: "Match till lines", title: `${lines.length} waiting`, scope, ownerId: LEAD, href: at("stand-sales"), right: "edit" } as MerchStep] : []),
      ...s.places.flatMap((p) => { const c = lastCount(s, scope, p.id); return c ? compare(s, c).filter((x) => x.difference).map((x): MerchStep => {
        const waits = x.fix && !x.fix.approved && x.fix.quantity === x.difference;
        return { id: `count ${c.id} ${x.variantId}`, text: waits ? "Approve a stock correction" : "Explain a difference", title: `${variantName(s, x.variantId)}, ${p.name}`, scope, ownerId: waits ? LEAD : (x.fix?.ownerId ?? p.ownerId), href: at("stock-counts"), right: waits ? "approve" : "edit" };
      }) : []; }),
      ...standsOf(s, scope).flatMap((p) => { const n = restock(s, scope, "").filter((x) => x.placeId === p.id).length; return n ? [{ id: `restock ${p.id}`, text: "Bring goods to a stand", title: `${p.name}, ${n} ${n === 1 ? "item is" : "items are"} low`, scope, ownerId: p.ownerId, href: at("transfers"), right: "edit" } as MerchStep] : []; }),
      ...openShifts(s, scope).map(({ x, r }): MerchStep => ({ id: `shift ${x.id}`, text: r.state === "review" ? "Review a cash difference" : "Explain a cash difference", title: `${placeName(s, x.placeId)}, ${formatDate(x.at.slice(0, 10))}`, scope, ownerId: r.state === "review" ? LEAD : s.places.find((p) => p.id === x.placeId)!.ownerId, href: at("stock-counts"), right: r.state === "review" ? "approve" : "edit" })),
    ];
  }).filter((x) => !personId || x.ownerId === personId);
}
