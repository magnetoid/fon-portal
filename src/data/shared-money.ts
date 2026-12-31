/**
 * Finance and merchandise between the portal and its database. shared-growth.ts puts them together with everything else.
 * Rows of one list, such as an import of sales, travel together in one record.
 */
import { act, amount, day, FIXED, hidden, link, list, LONG, maybe, maybeDay, name, oneOf, orNull, realLink, same, shape, text, time, who, whole, without, yes, type changeRules, type Check } from "./checks";
import type { Expense, Settlement } from "./finance";
import { KINDS, type Count, type Shift, type Transfer } from "./merchandise";
import { isSharedId } from "./numbering";
import { CURRENCIES, HOLDERS, STREAMS } from "./plan";
import { isRecord } from "./shared-work";

/** Where each kind is kept, in the order in which they are saved. */
export const MONEY_LISTS = {
  product: ["merchandise", "products"], location: ["merchandise", "places"], price: ["merchandise", "prices"], match: ["merchandise", "matches"], transfer: ["merchandise", "transfers"], till: ["merchandise", "till"], stockcount: ["merchandise", "counts"], posting: ["merchandise", "movements"],
  hold: ["merchandise", "holds"], level: ["merchandise", "levels"], cashcount: ["merchandise", "shifts"], stockclose: ["merchandise", "closings"],
  expense: ["finance", "expenses"], coding: ["finance", "links"], rate: ["finance", "rates"], budget: ["finance", "budgets"], sales: ["finance", "sales"], payout: ["finance", "payouts"], settlement: ["finance", "settlements"], payment: ["finance", "payments"], watch: ["finance", "watch"], books: ["finance", "closings"], ledgernote: ["finance", "log"],
} as const;
export type MoneyKind = keyof typeof MONEY_LISTS;
export const MONEY_KINDS = Object.keys(MONEY_LISTS) as MoneyKind[];
export const isMoneyKind = (kind: string): kind is MoneyKind => Object.hasOwn(MONEY_LISTS, kind);
type Any = Record<string, unknown>;
type Wire = { id: string } & Any;

/* ---------- How a record travels ---------- */

/** The key of a payment names the record it is for: expense:e…, sponsor:o…:m1, commission:m…:EUR. */
const codingId = (key: unknown) => `k-${String(key).replaceAll(":", "-").toLowerCase()}`;
const GROUPS: Partial<Record<MoneyKind, { rows: string; head: string[] }>> = {
  sales: { rows: "rows", head: ["scope", "provider"] }, till: { rows: "lines", head: ["scope", "provider", "by", "at"] }, posting: { rows: "moves", head: ["scope", "source", "by", "at"] },
};
export const isGrouped = (kind: string) => Object.hasOwn(GROUPS, kind);
/** For a row as the screens keep it, and for a record as it travels. */
export function moneyId(kind: MoneyKind, r: Any): string {
  const group = GROUPS[kind];
  if (group) return String(group.rows in r ? r.id : r.batch ?? `sample-${r.scope}-${r.provider ?? r.id}-${r.ref ?? `${r.order}-${r.line}`}`);
  if (kind === "coding") return codingId(r.key);
  if (kind === "budget") return `b-${r.scope}-${r.n}`;
  if (kind === "books" || kind === "stockclose") return `x-${r.scope}-${r.n}`;
  if (kind === "level") return `y-${r.placeId}-${r.variantId}`;
  if (kind === "match") return String("target" in r ? r.id : r.key ?? `sample-${r.scope}-${r.provider}-${r.kind}-${r.code}`);
  return String(r.id ?? `sample-${r.scope}-${r.productId ?? r.currency ?? r.ref ?? ""}-${r.at}`);
}
/** Null when the record travels as it is. */
export function packMoney(kind: MoneyKind, r: Any): Wire | null {
  const id = moneyId(kind, r);
  if (kind === "match") { const { id: target, key: _own, ...rest } = r; return { ...rest, target, id }; }
  return "id" in r ? null : { ...r, id };
}
export function unpackMoney(kind: MoneyKind, wire: Wire): object | null {
  const { id, ...rest } = wire;
  if (kind === "match") { const { target, ...match } = rest; return { ...match, id: target, ...(id.startsWith("sample-") ? {} : { key: id }) }; }
  return ["coding", "budget", "books", "stockclose", "level"].includes(kind) || id.startsWith("sample-") ? rest : null;
}
const only = (r: Any, keys: string[]) => Object.fromEntries(keys.filter((k) => r[k] !== undefined).map((k) => [k, r[k]]));
export function packRows(kind: MoneyKind, rows: Any[]): Wire {
  const { head, rows: key } = GROUPS[kind]!, first = rows[0];
  return { id: moneyId(kind, first), ...only(first, [...head, "hidden"]), [key]: rows.map((x) => without(x, ...head, "batch", "hidden")) };
}
export function unpackRows(kind: MoneyKind, wire: Wire): object[] {
  const { head, rows: key } = GROUPS[kind]!, more = { ...only(wire, [...head, "hidden"]), ...(wire.id.startsWith("sample-") ? {} : { batch: wire.id }) };
  return (wire[key] as Any[]).map((x) => ({ ...x, ...more }));
}

/* ---------- What belongs together ---------- */

export type MoneyNeed = [MoneyKind | "variant" | "case" | "order" | "booking" | "application" | "opportunity" | "deal" | "promoter", string];
const TARGETS: Record<string, MoneyNeed[0]> = { expense: "expense", settlement: "settlement", order: "order", artist: "booking", crew: "application", sponsor: "opportunity", plot: "deal", commission: "promoter" };
const paidFor = (key: unknown): MoneyNeed[] => { const [what, id] = String(key).split(":"); return TARGETS[what] ? [[TARGETS[what], id]] : []; };
const TRANSIT = "transit:";
const at = (place: unknown): MoneyNeed[] => (!place ? [] : String(place).startsWith(TRANSIT) ? [["transfer", String(place).slice(TRANSIT.length)]] : [["location", String(place)]]);
const item = (id: unknown): MoneyNeed[] => (id ? [["variant", String(id)]] : []);
/** Everything that has to be saved before this record. */
export function moneyNeeds(kind: MoneyKind, r: Any): MoneyNeed[] {
  const group = GROUPS[kind], rows = (group ? r[group.rows] ?? [r] : r.lines ?? []) as Any[];
  if (kind === "payment" || kind === "coding") return paidFor(r.key);
  if (kind === "settlement") return [["case", String(r.caseId)]];
  if (kind === "price") return [["product", String(r.productId)]];
  if (kind === "match") return r.kind === "item" ? item(r.target ?? r.id) : at(r.target ?? r.id);
  if (kind === "till") return rows.flatMap((x) => [...item(x.variantId), ...at(x.placeId)]);
  if (kind === "posting") {
    const [from, id] = String(r.source ?? "").split(":");
    return [...rows.flatMap((x) => [...item(x.variantId), ...at((x.from as Any | null)?.placeId), ...at((x.to as Any | null)?.placeId)]), ...(id && isMoneyKind(from) ? [[from, id] as MoneyNeed] : [])];
  }
  if (kind === "transfer") return [...at(r.from), ...at(r.to), ...rows.flatMap((x) => item(x.variantId))];
  if (kind === "hold" || kind === "level") return [...at(r.placeId), ...item(r.variantId)];
  if (kind === "stockcount") return [...at(r.placeId), ...rows.flatMap((x) => item(x.variantId))];
  // A line of the history is shared together with what it is about.
  if (kind === "ledgernote") return ((r.of ?? []) as string[]).flatMap((x): MoneyNeed[] => { const [what, about] = x.split(":"); return what === "coding" ? paidFor(about.split("-").slice(1).join(":")) : isMoneyKind(what) && !["budget", "books"].includes(what) ? [[what, about]] : []; });
  return kind === "cashcount" ? at(r.placeId) : [];
}
/** Whether somebody made it while signed in. Some have no mark of their own, and follow what they belong to. */
export const madeSignedIn = (kind: MoneyKind, r: Any, isPerson: (x: unknown) => boolean): boolean => (["budget", "books", "stockclose"].includes(kind) ? isPerson(r.by) : ["coding", "level"].includes(kind) ? true : isSharedId(moneyId(kind, r)));

/* ---------- What the portal's server accepts ---------- */

const id = isSharedId as Check, scope = text(80), currency = oneOf(CURRENCIES), label = text(200), stamp = orNull(shape(act));
const real: Check = (x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) < 1e12;
const count: Check = (x) => whole(x) && x !== 0;
const days: Check = (x) => x === null || (Number.isInteger(x) && Math.abs(x as number) < 100_000);
const percent: Check = (x) => amount(x) && (x as number) <= 100;
const itemId: Check = (x) => x === "" || isSharedId(x);
const spot = orNull(shape({ placeId: (x) => isSharedId(x) || (typeof x === "string" && x.startsWith(TRANSIT) && isSharedId(x.slice(TRANSIT.length))), condition: oneOf(["good", "damaged"]) }));
const saleStreams = ["tickets", "bar", "merchandise"], dir = oneOf(["out", "in"]);
const terms = { streams: list(oneOf(saleStreams), 3), feesOff: yes, deductions: list(shape({ label: name, amount }), 200), share: percent };
const budgetLines = list(shape({ lineId: label, amount }), 500);
const plan = shape({
  id: label, name: text(), capacity: amount, attendance: amount, fee: amount, opening: real, streams: (x) => isRecord(x) && STREAMS.every((s) => streamShape(x[s.id])) && Object.keys(x).length === STREAMS.length,
  advances: list(shape({ id: label, stream: oneOf(STREAMS.map((s) => s.id)), amount, day: days }), 500),
  costs: list(shape({ id: label, name: text(), amount, currency, rate: orNull(amount), terms: LONG, instalments: list(shape({ label: text(), amount, day: days, weight: maybe(amount) }), 200) }), 500),
});
const streamShape = shape({ holder: oneOf(["", ...HOLDERS]), value: amount, share: orNull(percent), payDay: days });
const reportLine = list(shape({ id: label, label: text(), first: orNull(real), now: orNull(real), committed: real, paid: real, open: real }), 2000);
const reopened = orNull(shape({ ...act, reason: LONG }));
const quantities = list(shape({ variantId: id, quantity: count }), 1000);

export const MONEY_CHECKS: Record<MoneyKind, Check> = {
  product: shape({
    id, name, status: oneOf(["draft", "active", "archived"]), artwork: link, unit: text(80), cost: orNull(amount), currency, hidden, art: maybe(orNull(shape({ assetId: label, pin: whole }))),
    variants: list(shape({ id, sku: name, size: text(80), colour: text(80), barcode: text(80) }), 500),
  }),
  location: shape({ id, name, kind: oneOf(["warehouse", "online", "stand"]), scope, ownerId: who }),
  price: shape({ id, scope, productId: id, price: amount, currency, taxRate: percent, ...act }),
  match: shape({ id, target: id, scope, provider: name, kind: oneOf(["item", "place"]), code: name }),
  transfer: shape({
    id, code: text(20), scope, from: id, to: id, ownerId: who, note: LONG, lines: quantities, state: oneOf(["planned", "sent", "cancelled"]), ...act,
    receipts: list(shape({ note: name, lines: list(shape({ variantId: id, good: whole, damaged: whole }), 1000), ...act }), 500),
  }),
  till: shape({
    id, scope, provider: name, hidden, ...act,
    lines: list(shape({
      order: name, line: name, kind: oneOf(["sale", "return"]), of: text(), item: name, place: text(), when: time, quantity: count, price: amount, discount: amount, tax: amount, fee: amount,
      method: label, currency, condition: oneOf(["good", "damaged"]), reason: LONG, variantId: itemId, placeId: itemId,
    }), 500),
  }),
  stockcount: shape({
    id, scope, placeId: id, sheet: link, ...act, lines: orNull(list(shape({ variantId: id, counted: whole }), 1000)),
    fixes: list(shape({ variantId: id, quantity: (x) => Number.isInteger(x) && x !== 0 && Math.abs(x as number) < 1e6, reason: LONG, ownerId: who, approved: stamp, ...act }), 2000),
  }),
  posting: shape({
    id, scope, source: maybe(text(40)), ...act,
    moves: list(shape({ id, kind: oneOf(Object.keys(KINDS)), variantId: id, quantity: count, from: spot, to: spot, ref: text(1500), reason: LONG, reverses: itemId, when: time }), 1000),
  }),
  hold: shape({ id, scope, placeId: id, variantId: id, quantity: count, purpose: name, until: day, released: yes }),
  level: shape({ id: text(80), placeId: id, variantId: id, quantity: whole }),
  cashcount: shape({ id, scope, placeId: id, currency, float: amount, cash: amount, card: amount, note: LONG, hidden, ...act, answer: orNull(shape({ reason: LONG, ownerId: who, ...act })), review: orNull(shape({ cash: real, card: real, ...act })) }),
  stockclose: shape({
    id: text(120), scope, n: count, ...act, reopened, hidden, accepted: list(shape({ text: LONG, reason: LONG }), 2000),
    report: shape({
      items: list(shape({ variantId: id, name: text(1600), sku: text(), arrived: real, sold: real, returned: real, returnedDamaged: real, writtenOff: real, corrected: real, left: real, damaged: real }), 5000),
      money: list(shape({ provider: text(), currency, gross: real, discount: real, refunds: real, tax: real, fees: real, net: real, payout: real, open: real }), 500),
    }),
  }),
  expense: shape({
    id, scope, dir, party: name, category: label, title: name, amount: (x) => amount(x) && x !== 0, currency, terms: LONG, parts: list(shape({ label: text(), amount, day: days, date: maybeDay }), 200),
    invoiced: yes, ref: text(), link, stream: orNull(oneOf(STREAMS.map((s) => s.id))), approved: stamp, cancelled: LONG, ownerId: maybe(who), ...act,
  }),
  coding: shape({ id: text(120), key: text(100), scope, lines: budgetLines, due: maybeDay }),
  rate: shape({ id, scope, currency, rate: (x) => amount(x) && x !== 0, ...act }),
  budget: shape({ id: text(120), scope, n: count, plan, date: maybeDay, note: LONG, ...act }),
  sales: shape({
    id, scope, provider: name, hidden,
    rows: list(shape({
      ref: name, kind: oneOf(["sale", "refund"]), of: text(), stream: oneOf(["tickets", "bar"]), date: day, quantity: amount, gross: amount, discount: amount, tax: amount, fee: amount, currency,
      types: maybe(list(shape({ type: name, gross: amount }), 100)),
    }), 500),
  }),
  payout: shape({ id, scope, provider: name, ref: name, date: day, amount, currency, ...act }),
  settlement: shape({
    id, scope, party: name, caseId: id, agreementN: count, currency, ...terms,
    versions: list(shape({ ...terms, n: count, base: amount, due: amount, agreementN: count, sales: whole, checks: maybe(list(text(), 50)), note: maybe(LONG), ...act }), 500),
    disputes: maybe(list(shape({ id: label, text: LONG, amount, link, ownerId: who, ...act, closed: orNull(shape({ ...act, text: LONG })) }), 500)),
  }),
  payment: shape({ id, scope, key: text(100), dir, party: name, title: text(), amount: (x) => real(x) && x !== 0, currency, date: day, ref: name, failed: LONG, corrects: itemId, link: maybe(realLink), nth: whole, ...act }),
  watch: shape({ id, scope, provider: name, currency, ownerId: who, note: LONG, ...act }),
  books: shape({
    id: text(120), scope, n: count, cutoff: day, ...act, reopened, exceptions: list(shape({ key: text(1500), text: LONG, ownerId: who, reason: LONG }), 5000),
    report: shape({
      lines: reportLine, income: reportLine, fees: real, tax: real, result: real, noRate: list(currency, 10),
      groups: list(shape({ currency, dir, category: label, committed: real, invoiced: real, paid: real, open: real }), 1000),
    }),
  }),
  ledgernote: shape({ id, scope, text: LONG, of: maybe(list(text(200), 100)), ...act }),
};
export const MONEY_CODES: Partial<Record<MoneyKind, string>> = { transfer: "TR" };

/* ---------- What may change ---------- */

type By = { by: string } | null | undefined;
export type Helpers = ReturnType<typeof changeRules> & { mine: (x: By) => void; stamp: (a: By, b: By) => void; renewed: (a: By, b: By) => void; only: (...parts: string[]) => void; made: () => void };
/** As whyGrowthNotSaved. Rights, stock and what has to be true between two records are checked by the database. */
export function moneyRules(kind: MoneyKind, before: unknown, after: unknown, { need, kept, numbered, once, mine, stamp, renewed, only, made }: Helpers) {
  const old = before as Any | null, x = after as Any;
  if (["rate", "budget", "payout", "watch", "price", "ledgernote", "posting"].includes(kind)) { only(); made(); }
  else if (kind === "match") only();
  else if (kind === "level") only("quantity");
  else if (kind === "coding") only("lines", "due");
  else if (kind === "payment") { only("link"); made(); once(old?.link, x.link); }
  else if (kind === "books" || kind === "stockclose") { only("reopened"); made(); stamp(old?.reopened as By, x.reopened as By); }
  else if (kind === "hold") { only("released"); need(!old?.released || !!x.released, FIXED); }
  else if (kind === "sales" || kind === "till") {
    // An order stays as it was reported. Its ticket types, or its item and place, may become known later. Once they are, they stay.
    const [key, later] = kind === "sales" ? ["rows", ["types"]] : ["lines", ["variantId", "placeId"]], was = old?.[key] as Any[] | undefined, now = x[key] as Any[];
    only(key); if (kind === "till") made();
    if (was) need(now.length === was.length && was.every((a, i) => same(without(a, ...later), without(now[i], ...later)) && later.every((k) => !a[k] || same(a[k], now[i][k]))), FIXED);
  } else if (kind === "expense") {
    const a = before as Expense | null, b = after as Expense, material = (e: Expense) => [e.party, e.amount, e.currency, e.dir];
    made(); once(a?.cancelled || null, b.cancelled); renewed(a?.approved, b.approved); need(!a || a.scope === b.scope, FIXED);
    need(!b.approved || !a?.approved || !same(a.approved, b.approved) || same(material(a), material(b)), "Another amount or party needs a new approval.");
  } else if (kind === "settlement") {
    const a = before as Settlement | null, b = after as Settlement;
    need(!a || (a.scope === b.scope && a.caseId === b.caseId), FIXED); numbered(b.versions); kept(a?.versions, b.versions);
    kept(a?.disputes, b.disputes ?? [], (p, q) => { stamp(p.closed, q.closed); return same(without(p, "closed"), without(q, "closed")); }, (q) => mine(q.closed));
  } else if (kind === "transfer") {
    const a = before as Transfer | null, b = after as Transfer;
    only("state", "receipts"); made(); kept(a?.receipts, b.receipts); need(!a || a.state === b.state || a.state === "planned", FIXED);
  } else if (kind === "stockcount") {
    const a = before as Count | null, b = after as Count, was = a?.fixes ?? [];
    only("sheet", "lines", "fixes"); made(); once(a?.lines, b.lines); need(!a?.lines || a.sheet === b.sheet, FIXED);
    need(was.every((f) => !f.approved || b.fixes.some((g) => same(f, g))), FIXED);
    b.fixes.filter((f) => !was.some((g) => same(f, g))).forEach((f) => { const asked = was.some((g) => !g.approved && same(g, { ...f, approved: null })); if (!asked) mine(f); mine(f.approved); });
  } else if (kind === "cashcount") {
    const a = before as Shift | null, b = after as Shift; only("answer", "review"); made(); renewed(a?.answer, b.answer); renewed(a?.review, b.review);
  }
}
