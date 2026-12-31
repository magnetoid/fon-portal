/**
 * Finance: payments, extra costs, sales, partner settlements and closing. What was agreed elsewhere is read by obligations.ts.
 * Payments, sales, accepted budgets and closing reports are only added, never changed.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import { money } from "./artists";
import type { Act } from "./cases";
import { same as alike } from "./checks";
import { agreementOf, type Commercial } from "./commercial";
import { toCsv } from "./csv";
import { cents, entryHref, ledgerState, LEDGER, mayMove, openDisputes, openParts, obligations, sum, type Obligation, type Sources } from "./obligations";
import { isSignedIn } from "./me";
import { batched, nextId, tag } from "./numbering";
import { CURRENCIES, evaluate, newCost, parseTerms, STREAMS, type Plan, type StreamId } from "./plan";
import { planOf } from "./setup";
import { addDays, formatDate, personName, safeLink, type Scope } from "./work";

export type ExpensePart = { label: string; amount: number; day: number | null; date: string | null };
export type Expense = {
  id: string; scope: Scope; dir: "out" | "in"; party: string; category: string; title: string; amount: number; currency: string; terms: string; parts: ExpensePart[];
  invoiced: boolean; ref: string; link: string; stream: StreamId | null; approved: Act | null; cancelled: string; by: string; at: string;
  /** Who answers for it. Older entries do not say. */
  ownerId?: string;
};
export type PaymentEntry = { id: string; scope: Scope; key: string; dir: "out" | "in"; party: string; title: string; amount: number; currency: string; date: string; ref: string; failed: string; corrects: string; by: string; at: string;
  /** The bank's confirmation. */ link?: string;
  /** How many entries this record had before, so that two people cannot pay it in the same moment. */ nth?: number };
export type Link = { key: string; scope: Scope; lines: { lineId: string; amount: number }[]; due: string | null };
/** EUR for one unit, agreed for one episode. */
export type Rate = { id?: string; scope: Scope; currency: string; rate: number; by: string; at: string };
export type Budget = { scope: Scope; n: number; plan: Plan; date: string | null; note: string; by: string; at: string };
export type SaleStream = "tickets" | "bar" | "merchandise";
/** One order, batch or refund as the provider reported it. `gross` includes tax. A refund points to its sale and has positive amounts too. */
export type Sale = { scope: Scope; provider: string; ref: string; kind: "sale" | "refund"; of: string; stream: SaleStream; date: string; quantity: number; gross: number; discount: number; tax: number; fee: number; currency: string;
  /** The ticket types in the order as the shop names them, each with its part of `gross`. Older lists do not say. */ types?: TypePart[];
  /** The list it came with. */ batch?: string; /** What was left out for this person: the money. */ hidden?: string };
export type TypePart = { type: string; gross: number };
export type Payout = { id?: string; scope: Scope; provider: string; ref: string; date: string; amount: number; currency: string; by: string; at: string };
export type Deduction = { label: string; amount: number };
export type SettlementTerms = { streams: SaleStream[]; feesOff: boolean; deductions: Deduction[]; share: number };
export type Settlement = SettlementTerms & { id: string; scope: Scope; party: string; caseId: string; agreementN: number; currency: string; versions: (SettlementTerms & { n: number; base: number; due: number; agreementN: number; sales: number; by: string; at: string; checks?: string[]; note?: string })[]; disputes?: Dispute[] };
/** The partner or FoN does not agree with a part of the approved share. That part is not paid until it is closed. */
export type Dispute = { id: string; text: string; amount: number; link: string; ownerId: string; by: string; at: string; closed: null | (Act & { text: string }) };
/** Somebody finds out why the payouts of a provider do not match its sales. The last one counts. */
export type Watch = { id?: string; scope: Scope; provider: string; currency: string; ownerId: string; note: string } & Act;
export type Exception = { key: string; text: string; ownerId: string; reason: string };
export type Closing = { scope: Scope; n: number; cutoff: string; report: Report; exceptions: Exception[]; by: string; at: string; reopened: null | (Act & { reason: string }) };
/** What somebody did. `of` names the records it is about. */
export type Note = Act & { id?: string; scope: Scope; text: string; of?: string[] };
export type Finance = { expenses: Expense[]; payments: PaymentEntry[]; links: Link[]; rates: Rate[]; budgets: Budget[]; sales: Sale[]; payouts: Payout[]; settlements: Settlement[]; closings: Closing[]; log: Note[]; watch?: Watch[] };
// `watch` is missing in what a browser saved earlier.
export const EMPTY_FINANCE: Finance = { expenses: [], payments: [], links: [], rates: [], budgets: [], sales: [], payouts: [], settlements: [], closings: [], log: [] };
export type R = Finance | string;

const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
const log = (s: Finance, scope: Scope, act: Act, text: string): Finance => ({ ...s, log: [...s.log, { scope, ...act, text, ...tag("n", s.log) }] });
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** How many entries a record has. Only kept for somebody who is signed in. */
const nth = (s: Finance, key: string) => (isSignedIn() ? { nth: s.payments.filter((p) => p.key === key).length } : {});
const known = (currency: string) => (CURRENCIES as readonly string[]).includes(currency);
export const CATEGORIES = ["Venue", "Artists", "Staff", "Sound and light", "Staging", "Print and signage", "Marketing", "Photo and video", "Travel", "Food and drinks", "Insurance", "Merchandise", "Security", "Transport", "Other"];

/* ---------- Closing guards every change ---------- */

export const closingOf = (s: Finance, scope: Scope) => s.closings.findLast((c) => c.scope === scope);
export const isClosed = (s: Finance, scope: Scope) => { const c = closingOf(s, scope); return !!c && !c.reopened; };
const CLOSED = "This episode is closed. Reopen it first.";

/* ---------- Extra costs and other income ---------- */

export type ExpenseInput = Omit<Expense, "id" | "approved" | "cancelled" | "by" | "at">;
export const emptyExpense = (scope: Scope): ExpenseInput => ({ scope, dir: "out", party: "", category: "Other", title: "", amount: 0, currency: "EUR", terms: "", parts: [{ label: "Full amount", amount: 0, day: null, date: null }], invoiced: false, ref: "", link: "", stream: null });
/** Reads "50% now, 50% after the event". Days it does not state stay open. */
export const partsFromTerms = (terms: string, amount: number): ExpensePart[] | null => parseTerms(terms, amount)?.map((p) => ({ label: p.label, amount: p.amount, day: p.day, date: null })) ?? null;
const material = (e: ExpenseInput) => JSON.stringify([e.party, e.amount, e.currency, e.dir]);
export function saveExpense(s: Finance, id: string | null, input: ExpenseInput, act: Act): R {
  if (isClosed(s, input.scope)) return CLOSED;
  const old = s.expenses.find((e) => e.id === id);
  if (old?.cancelled) return "This entry was cancelled.";
  if (!input.party.trim()) return input.dir === "out" ? "Enter the supplier." : "Enter who pays.";
  if (!input.title.trim()) return "Say what it is for.";
  if (!(input.amount > 0)) return "Enter the amount.";
  if (!known(input.currency)) return "Choose the currency.";
  if (input.parts.some((p) => !(p.amount > 0)) || sum(input.parts.map((p) => p.amount)) !== cents(input.amount)) return `The payments have to add up to ${money(input.amount, input.currency)}.`;
  if (input.invoiced && !input.ref.trim()) return "Enter the invoice number.";
  if (input.link.trim() && !safeLink(input.link)) return "Paste a full link that starts with https://";
  const twice = input.ref.trim() && s.expenses.find((e) => e.id !== id && !e.cancelled && e.dir === input.dir && same(e.party, input.party) && same(e.ref, input.ref));
  if (twice) return `Invoice ${input.ref.trim()} from ${twice.party} is already in the ledger. Nothing was added twice.`;
  if (old && s.payments.some((p) => p.key === `expense:${old.id}`) && old.currency !== input.currency) return "A payment was already made in the old currency.";
  // An approval belongs to the supplier and the amount it was given for.
  const approved = old && material(old) === material(input) ? old.approved : null;
  const next: Expense = { ...input, party: input.party.trim(), title: input.title.trim(), ref: input.ref.trim(), link: input.link.trim(), amount: cents(input.amount), stream: input.dir === "in" ? input.stream : null, id: old?.id ?? nextId("e", s.expenses), approved, cancelled: "", by: old?.by ?? act.by, at: old?.at ?? act.at };
  return log({ ...s, expenses: swap(s.expenses, next) }, input.scope, act, !old ? `Added ${next.party}, ${next.title}: ${money(next.amount, next.currency)}` : `Changed ${next.party}, ${next.title}${old.amount !== next.amount ? `: ${money(old.amount, old.currency)} to ${money(next.amount, next.currency)}` : ""}${old.approved && !approved ? ". It needs approval again" : ""}`);
}
export function approveExpense(s: Finance, id: string, amount: number, act: Act): R {
  const e = s.expenses.find((x) => x.id === id)!;
  if (isClosed(s, e.scope)) return CLOSED;
  if (e.cancelled) return "This entry was cancelled.";
  if (e.amount !== amount) return "The amount changed in the meantime. Read it again.";
  return e.approved ? "This entry is already approved." : log({ ...s, expenses: swap(s.expenses, { ...e, approved: act }) }, e.scope, act, `Approved ${e.party}, ${e.title}`);
}
export function cancelExpense(s: Finance, id: string, reason: string, act: Act): R {
  const e = s.expenses.find((x) => x.id === id)!;
  if (isClosed(s, e.scope)) return CLOSED;
  if (e.cancelled) return "This entry was cancelled.";
  if (!reason.trim()) return "Say why it is cancelled.";
  return log({ ...s, expenses: swap(s.expenses, { ...e, cancelled: reason.trim() }) }, e.scope, act, `Cancelled ${e.party}, ${e.title}: ${reason.trim()}`);
}

/* ---------- Payments ---------- */

export type PaymentInput = { amount: number | null; date: string | null; ref: string; failed: string; link?: string };
/** Records money that already moved at the bank. The portal pays nothing. */
export function recordPayment(s: Finance, o: Obligation, input: PaymentInput, today: string, act: Act): R {
  if (isClosed(s, o.scope)) return CLOSED;
  if (!input.amount || !(input.amount > 0)) return "Enter the amount.";
  if (!input.date) return "Enter the day.";
  if (today && input.date > today) return "This day has not come yet. Record only money that has moved.";
  if (!input.ref.trim()) return "Enter the bank reference.";
  const twice = s.payments.find((p) => p.dir === o.dir && same(p.ref, input.ref) && same(p.party, o.party) && !p.corrects);
  if (twice) return `Reference ${input.ref.trim()} was already recorded for ${twice.party}. Nothing was added twice.`;
  if (input.link?.trim() && !safeLink(input.link)) return "Paste a full link that starts with https://";
  const most = mayMove(o);
  if (!input.failed.trim() && cents(input.amount) > most) return most ? `Only ${money(most, o.currency)} may be ${o.dir === "out" ? "paid" : "received"} now.` : o.note ? `${o.note}.` : "Nothing is open here.";
  const share = s.settlements.find((x) => `settlement:${x.id}` === o.key);
  if (share && !input.failed.trim() && cents(o.paid + input.amount) > calculate(s, share).due) return `The sales changed, and the share is now ${money(calculate(s, share).due, o.currency)}. Approve it first.`;
  const entry: PaymentEntry = { id: nextId("m", s.payments), scope: o.scope, key: o.key, dir: o.dir, party: o.party, title: o.title, amount: cents(input.amount), currency: o.currency, date: input.date, ref: input.ref.trim(), failed: input.failed.trim(), corrects: "", ...(input.link?.trim() ? { link: input.link.trim() } : {}), ...nth(s, o.key), ...act };
  return log({ ...s, payments: [...s.payments, entry] }, o.scope, act, `${entry.failed ? "A transfer failed" : o.dir === "out" ? "Paid" : "Received"}: ${o.party}, ${money(entry.amount, o.currency)}`);
}
/** For a confirmation that arrives later. Once it is there, it stays. */
export function addPaymentLink(s: Finance, id: string, address: string, act: Act): R {
  const p = s.payments.find((x) => x.id === id)!;
  const link = safeLink(address);
  if (p.link) return "This payment already has a confirmation.";
  if (!link) return "Paste a full link that starts with https://";
  return log({ ...s, payments: s.payments.map((x) => (x.id === id ? { ...x, link } : x)) }, p.scope, act, `Added the confirmation of ${money(p.amount, p.currency)}, ${p.party}`);
}
/** Money that came back, or a mistake. The first entry stays as it was. */
export function correctPayment(s: Finance, id: string, amount: number | null, date: string | null, reason: string, today: string, act: Act): R {
  const p = s.payments.find((x) => x.id === id)!;
  if (isClosed(s, p.scope)) return CLOSED;
  if (p.failed || p.corrects) return "Only a completed payment can be corrected.";
  if (!reason.trim()) return "Say why.";
  if (!date || (today && date > today)) return "Enter a day that has come.";
  const left = cents(p.amount + sum(s.payments.filter((x) => x.corrects === id).map((x) => x.amount)));
  if (!amount || !(amount > 0) || cents(amount) > left) return left ? `Up to ${money(left, p.currency)} of this payment can be taken back.` : "All of this payment was already taken back.";
  return log({ ...s, payments: [...s.payments, { ...p, link: undefined, id: nextId("m", s.payments), amount: -cents(amount), date, ref: reason.trim(), corrects: id, ...nth(s, p.key), ...act }] }, p.scope, act, `Took back ${money(amount, p.currency)} from ${p.party}: ${reason.trim()}`);
}

/* ---------- Budget lines, days and rates ---------- */

export function linkTo(s: Finance, o: Obligation, input: Pick<Link, "lines" | "due">, plan: Plan, act: Act): R {
  if (isClosed(s, o.scope)) return CLOSED;
  const lines = input.lines.filter((l) => l.lineId && l.amount > 0);
  if (lines.some((l) => !plan.costs.some((c) => c.id === l.lineId))) return "Choose a line of the budget.";
  if (new Set(lines.map((l) => l.lineId)).size !== lines.length) return "Use each line of the budget once.";
  if (sum(lines.map((l) => l.amount)) > o.amount) return `The parts are more than ${money(o.amount, o.currency)}.`;
  return log({ ...s, links: [...s.links.filter((l) => l.key !== o.key), { key: o.key, scope: o.scope, lines, due: input.due }] }, o.scope, act, `Placed ${o.party}, ${o.title} in ${lines.map((l) => plan.costs.find((c) => c.id === l.lineId)!.name).join(", ") || "no budget line"}`);
}
export const rateOf = (s: Finance, scope: Scope, currency: string) => (currency === "EUR" ? 1 : (s.rates.findLast((r) => r.scope === scope && r.currency === currency)?.rate ?? null));
export function setRate(s: Finance, scope: Scope, currency: string, rate: number | null, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  if (!rate || !(rate > 0)) return "Enter how many EUR one unit is worth.";
  return log({ ...s, rates: [...s.rates, { scope, currency, rate, ...act, ...tag("r", s.rates) }] }, scope, act, `1 ${currency} counts as ${rate} EUR`);
}

/* ---------- Accepted budgets ---------- */

export const budgetsOf = (s: Finance, scope: Scope) => s.budgets.filter((b) => b.scope === scope);
/** The first accepted budget is the one everything is measured against. Later ones are forecasts. */
export function acceptBudget(s: Finance, scope: Scope, plan: Plan, date: string | null, seen: number, note: string, act: Act): R {
  const all = budgetsOf(s, scope);
  if (isClosed(s, scope)) return CLOSED;
  if (all.length !== seen) return "Another version was accepted in the meantime. Read it first.";
  if (!plan.costs.length) return "The plan in Setup has no costs yet.";
  if (all.length && !note.trim()) return "Say what changed since the last version.";
  const last = all.at(-1);
  if (last && alike([last.plan, last.date], JSON.parse(JSON.stringify([plan, date])))) return "Nothing changed since the last version.";
  return log({ ...s, budgets: [...s.budgets, { scope: scope, n: seen + 1, plan: structuredClone(plan), date, note: note.trim(), ...act }] }, scope, act, all.length ? `Accepted forecast ${seen + 1}: ${note.trim()}` : "Accepted the first budget");
}

/* ---------- Sales and payouts ---------- */

/** Without tax: what was earned. With tax, without fees: what the provider owes. */
export const earned = (x: Sale) => cents((x.gross - x.discount - x.tax) * (x.kind === "refund" ? -1 : 1));
export const owedBy = (x: Sale) => cents((x.gross - x.discount - x.fee) * (x.kind === "refund" ? -1 : 1));
const feeOf = (x: Sale) => (x.kind === "refund" ? -x.fee : x.fee);
export const SALE_COLUMNS = ["kind", "ref", "of", "stream", "date", "quantity", "gross", "discount", "tax", "fee", "currency"];
/** May be missing. One type is enough by its name, more need their amounts: "EARLY 80 + STD 40". */
export const TYPE_COLUMN = "types";
export function readTypes(text: string, gross: number): TypePart[] | string {
  const parts = text.split(/\s\+\s/).map((x) => x.trim()).filter(Boolean);
  const read = parts.map((x) => { const m = x.match(/^(.+?)\s+(\d+(?:\.\d+)?)$/); return m ? { type: m[1], gross: Number(m[2]) } : { type: x, gross: NaN }; });
  if (parts.length === 1) return [{ type: read[0].gross === gross ? read[0].type : parts[0], gross }];
  if (read.some((x) => Number.isNaN(x.gross))) return "write each ticket type with its amount, like EARLY 80 + STD 40.";
  if (cents(sum(read.map((x) => x.gross))) !== cents(gross)) return "the ticket types do not add up to gross.";
  return [...new Set(read.map((x) => x.type.toLowerCase()))].map((t) => { const all = read.filter((x) => same(x.type, t)); return { type: all[0].type, gross: cents(sum(all.map((x) => x.gross))) }; });
}
/** More rows than this do not fit in one step. */
const MOST = 3000;
export const splitRow = (line: string) => [...line.matchAll(/(?:^|[,;\t])(?:"((?:[^"]|"")*)"|([^,;\t]*))/g)].map((m) => (m[1]?.replaceAll('""', '"') ?? m[2] ?? "").trim());
/** `typed` are rows that were here without ticket types and get them now. */
export type Import = { fresh: Sale[]; typed: Sale[]; known: number; errors: string[] };
/** Reads a provider's list. A row that is already here is skipped, and one bad row stops the whole list. */
export function readSales(s: Finance, scope: Scope, provider: string, text: string): Import {
  const errors: string[] = [];
  if (!provider.trim()) return { fresh: [], typed: [], known: 0, errors: ["Enter the provider."] };
  const rows = text.replace(/^\ufeff/, "").split(/\r?\n/).filter((l) => l.trim());
  const head = splitRow(rows[0] ?? "").map((h) => h.toLowerCase());
  const missing = SALE_COLUMNS.filter((c) => !head.includes(c));
  if (missing.length) return { fresh: [], typed: [], known: 0, errors: [`Missing columns: ${missing.join(", ")}.`] };
  const mine = s.sales.filter((x) => same(x.provider, provider));
  const fresh: Sale[] = [];
  const typed: Sale[] = [];
  const here = () => [...mine.map((x) => typed.find((y) => y.ref === x.ref) ?? x), ...fresh];
  let count = 0;
  rows.slice(1).forEach((line, i) => {
    const cells = splitRow(line);
    const at = (c: string) => cells[head.indexOf(c)] ?? "";
    const bad = (why: string) => errors.push(`Row ${i + 2}: ${why}`);
    const n = Object.fromEntries(["quantity", "gross", "discount", "tax", "fee"].map((c) => [c, at(c) === "" ? 0 : Number(at(c))])) as Pick<Sale, "quantity" | "gross" | "discount" | "tax" | "fee">;
    const kind = at("kind").toLowerCase() as Sale["kind"];
    const x: Sale = { scope, provider: provider.trim(), ref: at("ref"), kind, of: at("of"), stream: at("stream").toLowerCase() as SaleStream, date: at("date"), ...n, currency: at("currency").toUpperCase() };
    if (!x.ref) return bad("the ref is empty.");
    if (kind !== "sale" && kind !== "refund") return bad("kind has to be sale or refund.");
    // The same shirt must not come in from two lists.
    if (same(x.stream, "merchandise")) return bad("shop sales are added in Merchandise, and show here by themselves.");
    if (!["tickets", "bar"].includes(x.stream)) return bad("stream has to be tickets or bar.");
    if (!/^\d{4}-\d\d-\d\d$/.test(x.date) || Number.isNaN(Date.parse(x.date))) return bad("write the date as 2027-03-13.");
    if (Object.values(n).some((v) => !(v >= 0))) return bad("amounts have to be numbers, not below zero.");
    if (x.discount + x.tax > x.gross) return bad("discount and tax are more than gross.");
    if (!known(x.currency)) return bad(`the currency ${x.currency || "is missing"}${x.currency ? " is not supported" : ""}.`);
    const types = x.stream === "tickets" && at(TYPE_COLUMN) ? readTypes(at(TYPE_COLUMN), x.gross) : undefined;
    if (typeof types === "string") return bad(types);
    const origin = kind === "refund" ? here().find((y) => y.ref === x.of && y.kind === "sale") : undefined;
    const extra = origin?.types && types?.find((t) => t.gross > (origin.types!.find((y) => same(y.type, t.type))?.gross ?? 0));
    if (extra) return bad(`the refund has more ${extra.type} than ${x.of}.`);
    const old = here().find((y) => y.ref === x.ref);
    if (old) {
      const { types: before, batch: _batch, ...plain } = old;
      if (!alike(plain, { ...x, provider: old.provider })) return bad(`${x.ref} is already here with other figures. Record the change as a refund with its own ref.`);
      if (types && before && !alike(types, before)) return bad(`${x.ref} is already here with other ticket types.`);
      if (types && !before) typed.push({ ...old, types }); else count++;
      return;
    }
    if (kind === "refund") {
      const all = here();
      const sale = all.find((y) => y.ref === x.of && y.kind === "sale");
      if (!sale) return bad(`the sale ${x.of || "it belongs to"} is not here.`);
      if (sale.scope !== scope || sale.currency !== x.currency || sale.stream !== x.stream) return bad(`${x.of} belongs to another episode, currency or stream.`);
      if (isSignedIn() && !sale.batch && mine.includes(sale)) return bad(`${x.of} is a sample, so a refund cannot be shared.`);
      const back = all.filter((y) => y.of === x.of && y.kind === "refund");
      if (cents(sum(back.map((y) => y.gross)) + x.gross) > sale.gross) return bad(`the refunds are more than ${x.of}.`);
    }
    fresh.push(types ? { ...x, types } : x);
  });
  return { fresh, typed, known: count, errors };
}
export function importSales(s: Finance, scope: Scope, provider: string, text: string, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  const r = readSales(s, scope, provider, text);
  if (r.errors.length) return `Nothing was added. ${r.errors[0]}`;
  if (!r.fresh.length && !r.typed.length) return r.known ? "All of these are already here. Nothing was added twice." : "There is nothing in this list.";
  if (isSignedIn() && r.fresh.length > MOST) return `Add at most ${MOST} new rows at once. This list has ${r.fresh.length}.`;
  return log({ ...s, sales: [...s.sales.map((x) => r.typed.find((y) => y.ref === x.ref && y.provider === x.provider) ?? x), ...batched("q", r.fresh, s.sales)] }, scope, act, `Added ${r.fresh.length} sales entries from ${provider.trim()}${r.typed.length ? `, and ticket types for ${r.typed.length}` : ""}`);
}
export type PayoutInput = { provider: string; ref: string; date: string | null; amount: number | null; currency: string };
export function addPayout(s: Finance, scope: Scope, input: PayoutInput, today: string, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  if (!input.provider.trim()) return "Choose the provider.";
  if (!input.ref.trim()) return "Enter the bank reference.";
  if (!input.date || (today && input.date > today)) return "Enter a day that has come.";
  if (!input.amount || !(input.amount > 0)) return "Enter the amount.";
  if (s.payouts.some((p) => same(p.provider, input.provider) && same(p.ref, input.ref))) return `Payout ${input.ref.trim()} was already recorded. Nothing was added twice.`;
  return log({ ...s, payouts: [...s.payouts, { scope, provider: input.provider.trim(), ref: input.ref.trim(), date: input.date, amount: cents(input.amount), currency: input.currency, ...act, ...tag("o", s.payouts) }] }, scope, act, `Payout from ${input.provider.trim()}: ${money(input.amount, input.currency)}`);
}
/** One line for each provider and currency. The balance stays open until the payouts match the sales. */
export function providers(s: Finance, scope: Scope) {
  const sales = s.sales.filter((x) => x.scope === scope);
  const payouts = s.payouts.filter((x) => x.scope === scope);
  const key = (x: { provider: string; currency: string }) => `${x.provider.toLowerCase()}|${x.currency}`;
  return [...new Map([...sales, ...payouts].map((x) => [key(x), x])).entries()].map(([k, x]) => {
    const mine = sales.filter((y) => key(y) === k);
    const by = (kind: Sale["kind"], f: (y: Sale) => number) => sum(mine.filter((y) => y.kind === kind).map(f));
    const owed = sum(mine.map(owedBy));
    const received = sum(payouts.filter((y) => key(y) === k).map((y) => y.amount));
    return { provider: x.provider, currency: x.currency, gross: by("sale", (y) => y.gross), discount: by("sale", (y) => y.discount), refunds: by("refund", (y) => y.gross - y.discount), tax: sum(mine.map((y) => (y.kind === "refund" ? -y.tax : y.tax))), fees: sum(mine.map(feeOf)), earned: sum(mine.map(earned)), owed, received, balance: cents(owed - received) };
  });
}

export const watchOf = (s: Finance, scope: Scope, p: { provider: string; currency: string }) => (s.watch ?? []).findLast((x) => x.scope === scope && same(x.provider, p.provider) && x.currency === p.currency);
export function assignBalance(s: Finance, scope: Scope, provider: string, currency: string, ownerId: string, note: string, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  const p = providers(s, scope).find((x) => same(x.provider, provider) && x.currency === currency);
  if (!p?.balance) return "Payouts and sales match here.";
  if (!ownerId) return "Choose who finds out what happened.";
  return log({ ...s, watch: [...(s.watch ?? []), { scope, provider: p.provider, currency, ownerId, note: note.trim(), ...act, ...tag("w", s.watch ?? []) }] }, scope, act, `Asked ${personName(ownerId)} to explain ${money(Math.abs(p.balance), currency)} at ${p.provider}`);
}

/* ---------- Partner settlements ---------- */

export type SettlementInput = SettlementTerms & { caseId: string; party: string; currency: string };
/** The percentage belongs to one version of the agreement, so the settlement remembers which. */
export function saveSettlement(s: Finance, c: Commercial, scope: Scope, id: string | null, input: SettlementInput, act: Act): R {
  if (isClosed(s, scope)) return CLOSED;
  const agreed = agreementOf(c, input.caseId)?.versions.at(-1);
  if (!input.caseId) return "Choose the partner.";
  if (!agreed) return "Write the scope of this partner first, with their share.";
  if (agreed.share === null) return "The agreement with this partner has no share of revenue.";
  if (input.share !== agreed.share) return `The agreement says ${agreed.share}%. Change the agreement first.`;
  if (!input.streams.length) return "Choose what the share is counted from.";
  if (input.deductions.some((d) => !d.label.trim() || !(d.amount > 0))) return "Every deduction needs a name and an amount.";
  if (s.settlements.some((x) => x.id !== id && x.scope === scope && x.caseId === input.caseId && x.currency === input.currency)) return "This partner already has a settlement in this currency.";
  const old = s.settlements.find((x) => x.id === id);
  if (old && old.currency !== input.currency && old.versions.length) return "An approved settlement keeps its currency.";
  return log({ ...s, settlements: swap(s.settlements, { ...input, scope, agreementN: agreed.n, id: old?.id ?? nextId("t", s.settlements), versions: old?.versions ?? [], ...(old?.disputes ? { disputes: old.disputes } : {}) }) }, scope, act, `${old ? "Changed" : "Started"} the settlement for ${input.party}`);
}
export function calculate(s: Finance, x: SettlementTerms & Pick<Settlement, "scope" | "currency">) {
  const sales = s.sales.filter((y) => y.scope === x.scope && y.currency === x.currency && x.streams.includes(y.stream));
  const revenue = sum(sales.map(earned));
  const fees = x.feesOff ? sum(sales.map(feeOf)) : 0;
  const off = sum(x.deductions.map((d) => d.amount));
  const base = Math.max(0, cents(revenue - fees - off));
  return { sales, revenue, fees, off, base, due: cents((base * x.share) / 100) };
}
/** Different sales, terms or agreement since the last approval. */
export function settlementMoved(s: Finance, c: Commercial, x: Settlement): string {
  const v = x.versions.at(-1);
  const agreed = agreementOf(c, x.caseId)?.versions.at(-1);
  if (agreed && agreed.n !== x.agreementN) return `The agreement is now version ${agreed.n}, with ${agreed.share ?? 0}%. Save the settlement again to use it.`;
  const now = calculate(s, x).due;
  return !v ? "" : now !== v.due ? `The share is now ${money(now, x.currency)}, and ${money(v.due, x.currency)} was approved.` : "";
}
export const SETTLEMENT_CHECKS = ["Refunds are taken off", "The share and what it is counted from follow the agreement", "Fees and tax match the provider's statement", "Every deduction has evidence", "Payouts match the bank"];
/** `review` is what the person checked, and why a later version differs. The screen always asks for it. */
export function approveSettlement(s: Finance, c: Commercial, id: string, due: number, act: Act, review?: { checks: string[]; note: string }): R {
  const x = s.settlements.find((y) => y.id === id)!;
  if (isClosed(s, x.scope)) return CLOSED;
  const agreed = agreementOf(c, x.caseId)?.versions.at(-1);
  if (agreed?.n !== x.agreementN) return "The agreement changed. Save the settlement again first.";
  const now = calculate(s, x);
  if (now.due !== due) return "The sales changed in the meantime. Read the figures again.";
  if (!now.sales.length) return "There are no sales yet.";
  const last = x.versions.at(-1);
  const left = review ? SETTLEMENT_CHECKS.filter((y) => !review.checks.includes(y)) : [];
  if (left.length) return `Not checked yet: ${left.join(", ")}.`;
  if (review && last && !review.note.trim()) return "Say why this version is different.";
  const { streams, feesOff, deductions, share, agreementN } = x;
  const terms = { streams, feesOff, deductions, share, agreementN, base: now.base, due: now.due, sales: now.sales.length };
  if (last && alike(terms, { streams: last.streams, feesOff: last.feesOff, deductions: last.deductions, share: last.share, agreementN: last.agreementN, base: last.base, due: last.due, sales: last.sales })) return "Nothing changed since the last approval.";
  return log({ ...s, settlements: swap(s.settlements, { ...x, versions: [...x.versions, { ...terms, n: (last?.n ?? 0) + 1, ...(review ? { checks: review.checks, note: review.note.trim() } : {}), ...act }] }) }, x.scope, act, `Approved ${money(now.due, x.currency)} for ${x.party}${last ? `, before it was ${money(last.due, x.currency)}` : ""}`);
}

export function openDispute(s: Finance, id: string, input: { text: string; amount: number | null; link: string; ownerId: string }, act: Act): R {
  const x = s.settlements.find((y) => y.id === id)!;
  if (isClosed(s, x.scope)) return CLOSED;
  const last = x.versions.at(-1);
  if (!last) return "Nothing is approved yet. Change the settlement instead.";
  if (!input.text.trim()) return "Say what is disputed.";
  const free = cents(last.due - sum(openDisputes(x).map((d) => d.amount)));
  if (!input.amount || !(input.amount > 0) || cents(input.amount) > free) return free > 0 ? `Enter an amount up to ${money(free, x.currency)}.` : "All of the share is already in dispute.";
  if (input.link.trim() && !safeLink(input.link)) return "Paste a full link that starts with https://";
  if (!input.ownerId) return "Choose who settles it.";
  const all = x.disputes ?? [];
  return log({ ...s, settlements: swap(s.settlements, { ...x, disputes: [...all, { id: `d${all.length + 1}`, text: input.text.trim(), amount: cents(input.amount), link: input.link.trim(), ownerId: input.ownerId, ...act, closed: null }] }) }, x.scope, act, `${money(input.amount, x.currency)} of the share of ${x.party} is in dispute: ${input.text.trim()}`);
}
/** The approved amount changes only with a new version. */
export function closeDispute(s: Finance, id: string, disputeId: string, text: string, act: Act): R {
  const x = s.settlements.find((y) => y.id === id)!;
  const d = x.disputes?.find((y) => y.id === disputeId);
  if (isClosed(s, x.scope)) return CLOSED;
  if (!d || d.closed) return "This dispute is already closed.";
  if (!text.trim()) return "Say what was agreed.";
  return log({ ...s, settlements: swap(s.settlements, { ...x, disputes: x.disputes!.map((y) => (y === d ? { ...d, closed: { ...act, text: text.trim() } } : y)) }) }, x.scope, act, `Closed a dispute with ${x.party}: ${text.trim()}`);
}

/* ---------- Break-even ---------- */

/** Tickets the plan needs, and what it takes when more was agreed than was planned. */
export function breakEven(s: Finance, scope: Scope, plan: Plan, report: Report) {
  const over = sum(report.lines.map((l) => Math.max(0, cents(l.committed - (l.now ?? 0)))));
  const extra: Plan = { ...plan, costs: [...plan.costs, { ...newCost("over"), amount: over }] };
  const sold = s.sales.filter((x) => x.scope === scope && x.stream === "tickets").reduce((n, x) => n + (x.kind === "refund" ? -x.quantity : x.quantity), 0);
  return { planned: evaluate(plan).breakeven, now: evaluate(extra).breakeven, over, sold, capacity: plan.capacity };
}

/* ---------- Cash by day ---------- */

type Move = { date: string | null; label: string; amount: number; kind: "done" | "agreed" | "plan" };
/** Takes what is already known off the earliest planned payments, so the plan and the real record never count twice. */
export function consume<T extends { day: number | null; amount: number }>(moves: T[], used: number): T[] {
  let left = Math.max(0, used);
  return moves.toSorted((a, b) => (a.day ?? 1e9) - (b.day ?? 1e9)).flatMap((m) => { const taken = Math.min(left, m.amount); left = cents(left - taken); return m.amount > taken ? [{ ...m, amount: cents(m.amount - taken) }] : []; });
}
export function cashOf(s: Finance, src: Sources, scope: Scope, today: string, withPlan: boolean) {
  const e = src.episodes.find((x) => x.id === scope)!;
  const plan = planOf(e);
  const list = obligations(s, src, scope, today);
  const noRate = new Set<string>();
  const eur = (amount: number, currency: string) => { const r = rateOf(s, scope, currency); if (r === null) noRate.add(currency); return cents(amount * (r ?? 0)); };
  const moves: Move[] = [];
  for (const p of s.payments) if (p.scope === scope && !p.failed) moves.push({ date: p.date, label: `${p.party}${p.corrects ? ", taken back" : ""}`, amount: eur(p.dir === "out" ? -p.amount : p.amount, p.currency), kind: "done" });
  for (const p of s.payouts) if (p.scope === scope) moves.push({ date: p.date, label: `Payout, ${p.provider}`, amount: eur(p.amount, p.currency), kind: "done" });
  for (const o of list) {
    const sign = o.dir === "out" ? -1 : 1;
    if (o.open < 0) moves.push({ date: null, label: `To recover from ${o.party}`, amount: eur(o.open * sign, o.currency), kind: "agreed" });
    for (const p of openParts(o)) moves.push({ date: p.due, label: `${o.party}: ${p.label}`, amount: eur(p.amount * sign, o.currency), kind: "agreed" });
  }
  for (const p of providers(s, scope)) if (p.balance) moves.push({ date: null, label: `Still with ${p.provider}`, amount: eur(p.balance, p.currency), kind: "agreed" });
  if (withPlan) {
    const place = (day: number | null) => (day !== null && e.date ? addDays(e.date, day) : null);
    const used = (lineId: string) => sum(list.flatMap((o) => o.lines.filter((l) => l.lineId === lineId).map((l) => eur(l.amount, o.currency))));
    const { income } = evaluate(plan);
    for (const c of plan.costs) {
      const rate = c.currency === "EUR" ? 1 : (c.rate ?? 0);
      for (const m of consume(c.instalments.map((i) => ({ day: i.day, amount: cents(i.amount * rate), label: i.label })), used(c.id))) moves.push({ date: place(m.day), label: `${c.name || "Cost"}: ${m.label}`, amount: -m.amount, kind: "plan" });
    }
    for (const st of STREAMS) {
      const real = sum([...list.filter((o) => o.dir === "in" && o.stream === st.id).map((o) => eur(o.amount, o.currency)), ...s.sales.filter((x) => x.scope === scope && x.stream === st.id).map((x) => eur(cents(earned(x) - feeOf(x)), x.currency))]);
      const early = plan.advances.filter((a) => a.stream === st.id).map((a) => ({ day: a.day, amount: a.amount }));
      const rest = { day: plan.streams[st.id].payDay, amount: Math.max(0, cents(income[st.id] - sum(early.map((a) => a.amount)))) };
      for (const m of consume([...early, rest], real)) moves.push({ date: place(m.day), label: st.label, amount: m.amount, kind: "plan" });
    }
  }
  const real = moves.filter((m) => m.amount);
  // Something late still has to be paid, so it counts from today.
  const dated = real.filter((m) => m.date).map((m) => ({ ...m, late: m.kind !== "done" && !!today && m.date! < today, date: m.kind !== "done" && today && m.date! < today ? today : m.date! }));
  let balance = plan.opening;
  const days = [...new Set(dated.map((m) => m.date))].sort().map((date) => {
    const items = dated.filter((m) => m.date === date);
    const change = sum(items.map((m) => m.amount));
    balance = cents(balance + change);
    return { date, items, change, balance };
  });
  const low = days.reduce((a, d) => (d.balance < a.balance ? { date: d.date as string | null, balance: d.balance } : a), { date: null as string | null, balance: plan.opening });
  return { opening: plan.opening, days, undated: real.filter((m) => !m.date), end: balance, need: Math.max(0, -low.balance), needDate: low.date, noRate: [...noRate].sort(), noDate: withPlan && !e.date && plan.costs.length > 0 };
}

/* ---------- The report ---------- */

export type ReportLine = { id: string; label: string; first: number | null; now: number | null; committed: number; paid: number; open: number };
export type Report = {
  lines: ReportLine[]; income: ReportLine[]; fees: number; tax: number; result: number;
  groups: { currency: string; dir: "out" | "in"; category: string; committed: number; invoiced: number; paid: number; open: number }[]; noRate: string[];
};
/** Everything in EUR at the rates of the episode. The groups keep the original currency. */
export function reportOf(s: Finance, src: Sources, scope: Scope, today: string): Report {
  const plan = planOf(src.episodes.find((x) => x.id === scope)!);
  const list = obligations(s, src, scope, today);
  const first = budgetsOf(s, scope)[0]?.plan;
  const noRate = new Set<string>();
  const eur = (amount: number, currency: string) => { const r = rateOf(s, scope, currency); if (r === null && amount) noRate.add(currency); return cents(amount * (r ?? 0)); };
  const planned = (p: Plan | undefined, id: string) => { const c = p?.costs.find((x) => x.id === id); return c ? cents(c.amount * (c.currency === "EUR" ? 1 : (c.rate ?? 0))) : p ? 0 : null; };
  const costs = list.filter((o) => o.dir === "out");
  const names = new Map([...(first?.costs ?? []), ...plan.costs].map((c) => [c.id, c.name || "Unnamed cost"]));
  // Payments follow the split of the amount they belong to. The last bucket takes what has no line.
  const share = (o: Obligation, part: number) => (o.amount ? cents((o.paid * part) / o.amount) : 0);
  const lines: ReportLine[] = [...names].map(([id, label]) => {
    const mine = costs.flatMap((o) => o.lines.filter((l) => l.lineId === id).map((l) => ({ o, l })));
    const committed = sum(mine.map(({ o, l }) => eur(l.amount, o.currency)));
    const paid = sum(mine.map(({ o, l }) => eur(share(o, l.amount), o.currency)));
    return { id, label, first: planned(first, id), now: planned(plan, id), committed, paid, open: cents(committed - paid) };
  });
  const loose = costs.map((o) => { const part = cents(o.amount - sum(o.lines.map((l) => l.amount))); return { o, part, paid: cents(o.paid - sum(o.lines.map((l) => share(o, l.amount)))) }; }).filter((x) => x.part || x.paid);
  if (loose.length) { const committed = sum(loose.map((x) => eur(x.part, x.o.currency))); const paid = sum(loose.map((x) => eur(x.paid, x.o.currency))); lines.push({ id: "", label: "Without a budget line", first: null, now: null, committed, paid, open: cents(committed - paid) }); }
  const sales = s.sales.filter((x) => x.scope === scope);
  const was = first && evaluate(first).income;
  const will = evaluate(plan).income;
  const providerList = providers(s, scope);
  const income: ReportLine[] = STREAMS.map((st) => {
    const owed = list.filter((o) => o.dir === "in" && o.stream === st.id);
    const committed = sum([...owed.map((o) => eur(o.amount, o.currency)), ...sales.filter((x) => x.stream === st.id).map((x) => eur(earned(x), x.currency))]);
    const paid = sum(owed.map((o) => eur(o.paid, o.currency)));
    return { id: st.id, label: st.label, first: was ? was[st.id] : null, now: will[st.id], committed, paid, open: cents(sum(owed.map((o) => eur(o.amount, o.currency))) - paid) };
  });
  const other = list.filter((o) => o.dir === "in" && !o.stream);
  if (other.length) { const committed = sum(other.map((o) => eur(o.amount, o.currency))); const paid = sum(other.map((o) => eur(o.paid, o.currency))); income.push({ id: "other", label: "Other income", first: null, now: null, committed, paid, open: cents(committed - paid) }); }
  const fees = sum(providerList.map((p) => eur(p.fees, p.currency)));
  const groups = [...new Map(list.map((o) => [`${o.currency}|${o.dir}|${o.category}`, o])).values()].map((g) => {
    const mine = list.filter((o) => o.currency === g.currency && o.dir === g.dir && o.category === g.category);
    return { currency: g.currency, dir: g.dir, category: g.category, committed: sum(mine.map((o) => o.amount)), invoiced: sum(mine.map((o) => o.invoiced)), paid: sum(mine.map((o) => o.paid)), open: sum(mine.map((o) => o.open)) };
  }).sort((a, b) => a.dir.localeCompare(b.dir) || a.category.localeCompare(b.category) || a.currency.localeCompare(b.currency));
  const total = (x: ReportLine[]) => sum(x.map((l) => l.committed));
  return { lines, income, fees, tax: sum(providerList.map((p) => eur(p.tax, p.currency))), result: cents(total(income) - fees - total(lines)), groups, noRate: [...noRate].sort() };
}

/* ---------- Closing ---------- */

/** Everything that is still open. Each one is settled, or accepted with a reason and an owner. */
export function openPoints(s: Finance, src: Sources, scope: Scope, today: string): { key: string; text: string; href: string }[] {
  const list = obligations(s, src, scope, today);
  const link = (o: Obligation) => entryHref(scope, o.key);
  return [
    ...list.filter((o) => o.open || (!o.amount && o.note && !o.paid && !o.note.startsWith("Cancelled"))).map((o) => ({ key: `open ${o.key} ${o.open}`, text: o.open < 0 ? `${o.party}: ${money(-o.open, o.currency)} to recover` : o.open ? `${o.party}: ${money(o.open, o.currency)} still to ${o.dir === "out" ? "pay" : "receive"}${o.held ? `, ${money(o.held, o.currency)} held` : ""}` : `${o.party}: ${o.note}`, href: link(o) })),
    ...list.filter((o) => o.dir === "out" && o.amount && cents(o.amount - sum(o.lines.map((l) => l.amount)))).map((o) => ({ key: `line ${o.key} ${o.amount}`, text: `${o.party}: not in a budget line`, href: link(o) })),
    ...providers(s, scope).filter((p) => p.balance).map((p) => ({ key: `provider ${p.provider} ${p.currency} ${p.balance}`, text: `${p.provider}: payouts and sales differ by ${money(Math.abs(p.balance), p.currency)}`, href: `/sales?episode=${scope}` })),
    ...s.settlements.filter((x) => x.scope === scope && (!x.versions.length || settlementMoved(s, src.commercial, x))).map((x) => ({ key: `settlement ${x.id} ${calculate(s, x).due}`, text: `${x.party}: the settlement waits for approval`, href: `/settlements?episode=${scope}` })),
    ...s.settlements.filter((x) => x.scope === scope).flatMap((x) => openDisputes(x).map((d) => ({ key: `dispute ${x.id} ${d.id}`, text: `${x.party}: ${money(d.amount, x.currency)} in dispute`, href: `/settlements?episode=${scope}` }))),
    ...reportOf(s, src, scope, today).noRate.map((c) => ({ key: `rate ${c}`, text: `${c} has no exchange rate`, href: `/budget?episode=${scope}` })),
  ];
}
export function closeEpisode(s: Finance, src: Sources, scope: Scope, exceptions: Exception[], today: string, act: Act): R {
  if (isClosed(s, scope)) return "This episode is already closed.";
  const e = src.episodes.find((x) => x.id === scope)!;
  if (e.date && today && e.date > today) return `The event is on ${formatDate(e.date)}. Close it afterwards.`;
  const open = openPoints(s, src, scope, today);
  const missing = open.filter((p) => { const x = exceptions.find((y) => y.key === p.key); return !x?.reason.trim() || !x.ownerId; });
  if (missing.length) return `Settle this, or give a reason and an owner: ${missing[0].text}${missing.length > 1 ? `, and ${missing.length - 1} more` : ""}.`;
  const kept = open.map((p) => { const x = exceptions.find((y) => y.key === p.key)!; return { key: p.key, text: p.text, ownerId: x.ownerId, reason: x.reason.trim() }; });
  const n = s.closings.filter((c) => c.scope === scope).length + 1;
  return log({ ...s, closings: [...s.closings, { scope, n, cutoff: today, report: reportOf(s, src, scope, today), exceptions: kept, ...act, reopened: null }] }, scope, act, `Closed with report ${n}${kept.length ? ` and ${kept.length} accepted exceptions` : ""}`);
}
export function reopenEpisode(s: Finance, scope: Scope, reason: string, act: Act): R {
  if (!isClosed(s, scope)) return "This episode is open.";
  if (!reason.trim()) return "Say why it opens again.";
  const last = closingOf(s, scope)!;
  return log({ ...s, closings: s.closings.map((c) => (c === last ? { ...c, reopened: { ...act, reason: reason.trim() } } : c)) }, scope, act, `Reopened: ${reason.trim()}`);
}
const totals = (r: Report) => ({ Income: sum(r.income.map((l) => l.committed)), Costs: sum(r.lines.map((l) => l.committed)), Fees: r.fees, Paid: sum(r.lines.map((l) => l.paid)), Result: r.result });
/** What is different between two reports. The earlier one keeps its figures. */
export function reportChanges(a: Report, b: Report): string[] {
  const x = totals(a);
  const y = totals(b);
  return (Object.keys(x) as (keyof typeof x)[]).filter((k) => x[k] !== y[k]).map((k) => `${k}: ${money(x[k], "EUR")} to ${money(y[k], "EUR")}`);
}

/* ---------- Spreadsheets ---------- */

export const ledgerCsv = (list: Obligation[]) => toCsv([["Direction", "Party", "What", "Category", "State", "Currency", "Amount", "Invoiced", "Paid", "Open", "Next due", "Owner"], ...list.map((o) => [o.dir === "out" ? "Pay" : "Receive", o.party, o.title, o.category, LEDGER[ledgerState(o)], o.currency, o.amount, o.invoiced, o.paid, o.open, openParts(o)[0]?.due ?? "", personName(o.ownerId)])]);
export const cashCsv = (c: ReturnType<typeof cashOf>) => toCsv([["Date", "What", "Kind", "EUR", "Balance"], ["", "Money at the start", "", c.opening, c.opening], ...c.days.flatMap((d) => d.items.map((m, i): (string | number)[] => [d.date, m.label, m.kind, m.amount, i === d.items.length - 1 ? d.balance : ""])), ...c.undated.map((m) => ["No day", m.label, m.kind, m.amount, ""])]);
export function reportCsv(r: Report): string {
  const row = (l: ReportLine) => [l.label, l.first ?? "", l.now ?? "", l.committed, l.paid, l.open];
  return toCsv([["Income, EUR", "First budget", "Plan now", "Agreed or sold", "Received directly", "Open"], ...r.income.map(row), [], ["Costs, EUR", "First budget", "Plan now", "Committed", "Paid", "Open"], ...r.lines.map(row), [], ["Provider fees", r.fees], ["Tax collected", r.tax], ["Result", r.result], [], ["Currency", "Direction", "Category", "Committed", "Invoiced", "Paid", "Open"], ...r.groups.map((g) => [g.currency, g.dir === "out" ? "Pay" : "Receive", g.category, g.committed, g.invoiced, g.paid, g.open])]);
}

/* ---------- What waits for somebody ---------- */

export type FinanceStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; href: string; right: "edit" | "approve" };
export function financeSteps(s: Finance, src: Sources, today: string, personId: string): FinanceStep[] {
  const ownerId = "finance-lead";
  const given = src.episodes.filter((e) => e.status === "active" && !isClosed(s, e.id)).flatMap((e): FinanceStep[] => [
    ...s.settlements.filter((x) => x.scope === e.id).flatMap((x) => openDisputes(x).map((d): FinanceStep => ({ id: `dispute ${x.id} ${d.id}`, text: "Settle a dispute", title: `${x.party}: ${d.text}`, scope: e.id, ownerId: d.ownerId, href: `/settlements?episode=${e.id}`, right: "edit" }))),
    ...(s.watch?.length ? providers(s, e.id) : []).flatMap((p) => { const w = p.balance ? watchOf(s, e.id, p) : undefined; return w ? [{ id: `watch ${e.id} ${p.provider} ${p.currency}`, text: "Explain a payout difference", title: p.provider, scope: e.id, ownerId: w.ownerId, href: `/sales?episode=${e.id}`, right: "edit" as const }] : []; }),
  ]).filter((x) => !personId || x.ownerId === personId);
  if (personId && personId !== ownerId) {
    // Accepted exceptions have their own owners.
    return [...given, ...src.episodes.flatMap((e) => { const c = closingOf(s, e.id); return c && !c.reopened ? c.exceptions.filter((x) => x.ownerId === personId).map((x): FinanceStep => ({ id: `${e.id} ${x.key}`, text: "Settle an open point after closing", title: x.text, scope: e.id, ownerId: personId, href: `/closing?episode=${e.id}`, right: "edit" })) : []; })];
  }
  const soon = today && addDays(today, 7);
  return [...given, ...src.episodes.filter((e) => e.status === "active" && !isClosed(s, e.id)).flatMap((e) => {
    const base = { scope: e.id, ownerId, right: "edit" as const };
    const list = obligations(s, src, e.id, today);
    return [
      ...s.expenses.filter((x) => x.scope === e.id && !x.approved && !x.cancelled).map((x): FinanceStep => ({ ...base, id: `approve ${x.id}`, text: "Approve a cost", title: `${x.party}, ${x.title}`, href: entryHref(e.id, `expense:${x.id}`), right: "approve" })),
      ...list.flatMap((o): FinanceStep[] => { const due = openParts(o)[0]?.due; return mayMove(o) && due && soon && due <= soon && (o.dir === "out" || o.payable) ? [{ ...base, id: `due ${o.key}`, text: o.dir === "out" ? "Pay" : "Collect a payment", title: `${o.party}, due ${formatDate(due)}`, href: entryHref(e.id, o.key) }] : []; }),
      ...list.filter((o) => o.open < 0).map((o): FinanceStep => ({ ...base, id: `recover ${o.key}`, text: "Recover money", title: o.party, href: entryHref(e.id, o.key) })),
      ...s.settlements.filter((x) => x.scope === e.id && settlementMoved(s, src.commercial, x)).map((x): FinanceStep => ({ ...base, id: `settle ${x.id}`, text: "Check a settlement again", title: x.party, href: `/settlements?episode=${e.id}` })),
    ];
  })];
}
