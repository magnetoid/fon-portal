/**
 * Who brought a sale. Attribution shares the value of an order between the known steps before it, to compare campaigns.
 * Commission is a different question: one order pays one promoter, under the signed terms. Neither changes what Finance has.
 */
import type { Act } from "./cases";
import type { Finance, Sale, TypePart } from "./finance";
import { cents, sum } from "./money";
import { dealOn, rateFor, typeMatters, type Marketing, type Model, type ModelId, type Promoter, type R, type Touch } from "./marketing";
import { addDays, type Scope } from "./work";

export const MODELS: { id: ModelId; label: string; note: string }[] = [
  { id: "first", label: "First step", note: "The first known step gets everything" }, { id: "last", label: "Last step", note: "The last known step gets everything" }, { id: "even", label: "Equal parts", note: "All known steps share equally" },
];
export const DEFAULT_MODEL: Pick<Model, "id" | "days" | "n"> = { n: 0, id: "last", days: 30 };
export const modelOf = (s: Marketing, scope: Scope) => s.models.findLast((x) => x.scope === scope) ?? DEFAULT_MODEL;
export type Order = { ref: string; provider: string; date: string; currency: string; tickets: number; sold: number; refunded: number; value: number };
export type SoldOrder = Order & { pieces: Piece[] };
/** One ticket type inside an order, without tax. `type` is empty when the shop did not say. */
export type Piece = { type: string; sold: number; refunded: number };
const net = (x: Sale) => cents(x.gross - x.discount - x.tax);
/** Shares an amount by weight, to the cent, so the parts always add up. */
function portion(amount: number, weights: number[]): number[] {
  const all = sum(weights);
  let [weight, given] = [0, 0];
  return weights.map((w, i) => { weight += w; const to = i === weights.length - 1 ? amount : all ? cents((amount * weight) / all) : 0; const part = cents(to - given); given = to; return part; });
}
/** A refund that does not name its types is taken from all of them alike. */
function piecesOf(x: Sale, back: Sale[]): Piece[] {
  const types: TypePart[] = x.types ?? [{ type: "", gross: x.gross }];
  const sold = portion(net(x), types.map((t) => t.gross));
  const taken = back.map((y) => portion(net(y), types.map((t) => (y.types && x.types ? y.types.find((z) => z.type.toLowerCase() === t.type.toLowerCase())?.gross ?? 0 : t.gross))));
  return types.map((t, i) => ({ type: t.type, sold: sold[i], refunded: sum(taken.map((p) => p[i])) }));
}
/** Ticket orders without tax, each with its refunds. The sum is the same as in Finance. */
export function ordersOf(sales: Sale[], scope: Scope): SoldOrder[] {
  const mine = sales.filter((x) => x.scope === scope && x.stream === "tickets");
  return mine.filter((x) => x.kind === "sale").map((x) => {
    const back = mine.filter((y) => y.kind === "refund" && y.of === x.ref && y.provider.toLowerCase() === x.provider.toLowerCase());
    const refunded = sum(back.map(net));
    return { ref: x.ref, provider: x.provider, date: x.date, currency: x.currency, tickets: x.quantity - back.reduce((n, y) => n + y.quantity, 0), sold: net(x), refunded, value: cents(net(x) - refunded), pieces: piecesOf(x, back) };
  });
}
export const orderKeys = (f: Finance, scope: Scope) => ordersOf(f.sales, scope).map((o) => o.ref);
const near = (o: Order, t: Touch, days: number) => t.at.slice(0, 10) <= o.date && t.at.slice(0, 10) >= addDays(o.date, -days);
/** Splits to the cent. What cannot be divided goes to the earliest, so the parts always add up. */
export function split(amount: number, parts: number): number[] {
  const all = Math.round(Math.abs(amount) * 100);
  return Array.from({ length: parts }, (_, i) => ((Math.floor(all / parts) + (i < all % parts ? 1 : 0)) / 100) * (amount < 0 ? -1 : 1));
}
export type Credit = { order: Order; touches: Touch[]; shares: { placementId: string; value: number }[] };
export function credits(s: Marketing, sales: Sale[], scope: Scope, model: Pick<Model, "id" | "days">): Credit[] {
  return ordersOf(sales, scope).map((order) => {
    const touches = s.touches.filter((t) => t.scope === scope && t.order === order.ref).toSorted((a, b) => a.at.localeCompare(b.at));
    const fit = touches.filter((t) => near(order, t, model.days));
    const edge = model.id === "first" ? fit[0]?.at : fit.at(-1)?.at;
    // Two steps at the same moment share, because nobody knows which one was first.
    const winners = [...new Set((model.id === "even" ? fit : fit.filter((t) => t.at === edge)).map((t) => t.placementId))];
    const parts = split(order.value, winners.length);
    return { order, touches, shares: winners.map((placementId, i) => ({ placementId, value: parts[i] })) };
  });
}
/** One line for each placement and currency. The empty placement holds the orders nobody can explain. */
export function creditTable(list: Credit[]) {
  const rows = new Map<string, { placementId: string; currency: string; orders: number; value: number }>();
  for (const c of list) for (const x of c.shares.length ? c.shares : [{ placementId: "", value: c.order.value }]) {
    const key = `${x.placementId}|${c.order.currency}`;
    const old = rows.get(key) ?? { placementId: x.placementId, currency: c.order.currency, orders: 0, value: 0 };
    rows.set(key, { ...old, orders: old.orders + 1, value: cents(old.value + x.value) });
  }
  return [...rows.values()].toSorted((a, b) => Number(!a.placementId) - Number(!b.placementId) || b.value - a.value);
}

/* ---------- Commission ---------- */

export const CLAIM_DAYS = 7;
export type Claim = { order: SoldOrder; promoterIds: string[]; promoterId: string; disputed: boolean; why: string; /** The code that won, or empty for a link. */ code: string };
/** A valid code wins. Without one, the last promoter link within seven days. When two are equal, a person decides. */
export function claimOf(s: Marketing, order: SoldOrder, scope: Scope): Claim | null {
  const mine = s.touches.filter((t) => t.scope === scope && t.order === order.ref).flatMap((t) => {
    const p = s.promoters.find((x) => x.id === s.placements.find((y) => y.id === t.placementId)?.promoterId);
    return p && dealOn(p, order.date) && near(order, t, t.via === "code" ? 90 : CLAIM_DAYS) ? [{ t, id: p.id, code: t.via === "code" ? s.placements.find((y) => y.id === t.placementId)!.code : "" }] : [];
  });
  if (!mine.length) return null;
  const codes = mine.filter((x) => x.t.via === "code");
  const last = mine.map((x) => x.t.at).toSorted().at(-1);
  const best = [...new Set((codes.length ? codes : mine.filter((x) => x.t.at === last)).map((x) => x.id))];
  const ruling = s.rulings.find((r) => r.scope === scope && r.order === order.ref && best.includes(r.promoterId));
  const promoterId = ruling?.promoterId ?? (best.length === 1 ? best[0] : "");
  // One promoter may have several codes. The one entered last counts.
  const code = codes.filter((x) => x.id === promoterId).toSorted((a, b) => a.t.at.localeCompare(b.t.at)).at(-1)?.code ?? "";
  return { order, promoterIds: best, promoterId, disputed: best.length > 1 && !ruling, code, why: ruling ? `Decided: ${ruling.reason}` : codes.length ? `Code ${code}`.trim() : "Last link" };
}
export type Commission = { promoterId: string; currency: string; earned: number; back: number; due: number; approved: number; lines: CommissionLine[]; /** Orders that earn nothing until somebody says which tickets they were. */ waiting: { order: Order; why: string }[] };
/** One order, or one ticket type of it when the types have their own rates. */
export type CommissionLine = { order: Order; code: string; type: string; sold: number; rate: number; earned: number; back: number; why: string };
const share = (n: number, rate: number) => cents((n * rate) / 100);
/** Worked out from the orders each time, so a refund lowers it once and a repeated report changes nothing. */
export function commissions(s: Marketing, sales: Sale[], scope: Scope): { list: Commission[]; disputed: Claim[] } {
  const claims = ordersOf(sales, scope).flatMap((o) => claimOf(s, o, scope) ?? []);
  const list = s.promoters.filter((p) => p.scope === scope).flatMap((p) => {
    const mine = claims.filter((c) => c.promoterId === p.id);
    const kinds = [...new Set([...mine.map((c) => c.order.currency), ...p.approved.map((a) => a.currency)])];
    return kinds.map((currency): Commission => {
      const waiting: Commission["waiting"] = [];
      const lines = mine.filter((c) => c.order.currency === currency).flatMap((c): CommissionLine[] => {
        const deal = dealOn(p, c.order.date)!;
        const line = (type: string, tierId: string, sold: number, refunded: number): CommissionLine => { const rate = rateFor(deal, c.code, tierId); return { order: c.order, code: c.code, type, sold, rate, earned: share(sold, rate), back: share(refunded, rate), why: c.why }; };
        if (!typeMatters(deal, c.code)) return [line("", "", c.order.sold, c.order.refunded)];
        return c.order.pieces.flatMap((x) => {
          const tier = s.tiers.find((t) => t.scope === scope && t.type.toLowerCase() === x.type.toLowerCase());
          if (tier) return [line(tier.name, tier.id, x.sold, x.refunded)];
          waiting.push({ order: c.order, why: x.type ? `${x.type} is not one of the ticket types` : "The sales list does not say which tickets" });
          return [];
        });
      });
      const [earned, back] = [sum(lines.map((l) => l.earned)), sum(lines.map((l) => l.back))];
      return { promoterId: p.id, currency, earned, back, due: cents(earned - back), approved: p.approved.findLast((a) => a.currency === currency)?.amount ?? 0, lines, waiting };
    });
  });
  return { list, disputed: claims.filter((c) => c.disputed) };
}
/** What each code brought, and all links together. */
export function bySource(lines: CommissionLine[]) {
  return [...new Set(lines.map((l) => l.code))].toSorted((a, b) => Number(!a) - Number(!b) || a.localeCompare(b)).map((code) => {
    const mine = lines.filter((l) => l.code === code);
    return { code, orders: new Set(mine.map((l) => l.order)).size, sold: sum(mine.map((l) => l.sold)), due: cents(sum(mine.map((l) => l.earned)) - sum(mine.map((l) => l.back))) };
  });
}
/** `seen` is the amount on the screen, so nobody approves a figure that has changed since. */
export function approveCommission(s: Marketing, sales: Sale[], p: Promoter, currency: string, seen: number, act: Act): R {
  const c = commissions(s, sales, p.scope).list.find((x) => x.promoterId === p.id && x.currency === currency);
  if (!c || c.due !== seen) return "The amount has changed. Look at it again.";
  if (c.approved === c.due) return "This amount is already approved.";
  return { ...s, promoters: s.promoters.map((x) => (x.id === p.id ? { ...x, approved: [...x.approved, { currency, amount: c.due, ...act }] } : x)) };
}
