/** Accounts we publish from, figures for a part of the time, and the three rules of attribution next to each other. */
import type { Finance } from "./finance";
import { creditTable, credits, MODELS, ordersOf, type Credit } from "./credit";
import { same, swap, type AdDay, type Marketing, type ModelId, type Placement, type R } from "./marketing";
import { cents, sum } from "./money";
import { nextId } from "./numbering";
import type { Scope } from "./work";

export type Account = { id: string; name: string; channel: string; kind: "social" | "ads"; ownerId: string; /** What may go out from it, like pictures or stories. */ formats: string; /** Who answers what people write there. */ inboxId: string; /** What its reports cover. */ covers: string; currency: string; zone: string };
export const ACCOUNT_KINDS = [{ id: "social", label: "Social profile" }, { id: "ads", label: "Ad account" }];
export const accountsOf = (s: Marketing): Account[] => s.accounts ?? [];
const uses = (s: Marketing, x: Pick<Account, "name" | "channel">) => s.placements.filter((p) => p.channel === x.channel && same(p.account, x.name));
export function saveAccount(s: Marketing, input: Account): R {
  const name = input.name.trim();
  if (!name) return "Enter the name of the account.";
  if (!input.ownerId) return "Choose who is responsible for it.";
  if (input.kind === "ads" && (!input.currency || !input.zone.trim())) return "An ad account needs its currency and time zone, or its reports cannot be read.";
  if (accountsOf(s).some((x) => x.id !== input.id && x.channel === input.channel && same(x.name, name))) return `${name} is already on the list.`;
  const old = accountsOf(s).find((x) => x.id === input.id);
  if (old && (old.channel !== input.channel || !same(old.name, name)) && uses(s, old).length) return `${uses(s, old).length} posts or ads use ${old.name}. Add the new account next to it.`;
  return { ...s, accounts: swap(accountsOf(s), { ...input, name, formats: input.formats.trim(), covers: input.covers.trim(), zone: input.zone.trim(), id: input.id || nextId("k", accountsOf(s)) }) };
}
export function removeAccount(s: Marketing, id: string): R {
  const x = accountsOf(s).find((y) => y.id === id);
  if (!x) return s;
  const n = uses(s, x).length;
  return n ? `${n} posts or ads use ${x.name}, so it stays on the list.` : { ...s, accounts: accountsOf(s).filter((y) => y.id !== id) };
}
/** Accounts that posts and ads already name, although nobody wrote down who owns them. */
export const unlisted = (s: Marketing): Pick<Account, "name" | "channel" | "kind">[] =>
  [...new Map(s.placements.filter((p) => p.account.trim() && !accountsOf(s).some((x) => x.channel === p.channel && same(x.name, p.account))).map((p) => [`${p.channel}|${p.account.trim().toLowerCase()}`, { name: p.account.trim(), channel: p.channel, kind: p.kind === "ad" ? "ads" as const : "social" as const }])).values()];

/* ---------- Part of the time ---------- */

export type Period = { from: string | null; to: string | null };
const within = (day: string, p: Period) => (!p.from || day >= p.from) && (!p.to || day <= p.to);
/** The same state with only the reported days of the period, so every sum stays the usual one. */
export const during = (s: Marketing, p: Period): Marketing => (p.from || p.to ? { ...s, ads: s.ads.filter((x) => within(x.day, p)) } : s);
export const creditsDuring = (list: Credit[], p: Period) => list.filter((c) => within(c.order.date, p));

export type ChannelRow = { channel: string; currency: string; places: number; silent: number; spend: number | null; seen: number | null; clicks: number | null; results: number | null; sales: { value: number; currency: string }[] };
/** One line for each channel and currency. `silent` counts the ads without any reported day. */
export function byChannel(s: Marketing, list: Placement[], credit: ReturnType<typeof creditTable>): ChannelRow[] {
  const total = (days: AdDay[], k: "spend" | "seen" | "clicks" | "results") => { const known = days.map((x) => x[k]).filter((n) => n !== null); return known.length ? cents(sum(known)) : null; };
  return [...new Set(list.map((p) => p.channel))].sort().flatMap((channel) => {
    const mine = list.filter((p) => p.channel === channel), ids = mine.map((p) => p.id);
    const days = s.ads.filter((x) => ids.includes(x.placementId));
    const got = credit.filter((c) => ids.includes(c.placementId));
    const sales = [...new Set(got.map((c) => c.currency))].map((currency) => ({ currency, value: cents(sum(got.filter((c) => c.currency === currency).map((c) => c.value))) }));
    const kinds = [...new Set(days.map((x) => x.currency))];
    // Sales belong to the channel once, so they stand on its first line only.
    return (kinds.length ? kinds : [""]).map((currency, i) => {
      const part = days.filter((x) => x.currency === currency || !currency);
      return { channel, currency, places: mine.length, silent: mine.filter((p) => p.kind === "ad" && !days.some((x) => x.placementId === p.id)).length, spend: total(part, "spend"), seen: total(part, "seen"), clicks: total(part, "clicks"), results: total(part, "results"), sales: i ? [] : sales };
    });
  });
}

/* ---------- The rules side by side ---------- */

export type Compared = { placementId: string; currency: string; values: Record<ModelId, number> };
/** The same orders under every rule. Each column adds up to all ticket sales of its currency. */
export function compareModels(s: Marketing, sales: Finance["sales"], scope: Scope, days: number): { rows: Compared[]; totals: { currency: string; values: Record<ModelId, number>; sales: number }[] } {
  const tables = MODELS.map((m) => ({ id: m.id, table: creditTable(credits(s, sales, scope, { id: m.id, days })) }));
  const keys = [...new Map(tables.flatMap((t) => t.table).map((r) => [`${r.placementId}|${r.currency}`, r])).values()].toSorted((a, b) => Number(!a.placementId) - Number(!b.placementId));
  const rows = keys.map((k) => ({ placementId: k.placementId, currency: k.currency, values: Object.fromEntries(tables.map((t) => [t.id, t.table.find((r) => r.placementId === k.placementId && r.currency === k.currency)?.value ?? 0])) as Record<ModelId, number> }));
  const orders = ordersOf(sales, scope);
  return { rows, totals: [...new Set(orders.map((o) => o.currency))].map((currency) => ({ currency, sales: cents(sum(orders.filter((o) => o.currency === currency).map((o) => o.value))), values: Object.fromEntries(MODELS.map((m) => [m.id, cents(sum(rows.filter((r) => r.currency === currency).map((r) => r.values[m.id])))])) as Record<ModelId, number> })) };
}
