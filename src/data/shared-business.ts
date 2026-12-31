/** Cases, bookings, approvals, screens, suppliers, purchases and orders between the portal and its database: what is sent, and what may change in it. */
import { APPROVAL_TYPES, CHANNELS, CUE_RUNS, MONEY, type Approval, type Artists, type Booking, type Cue, type Output } from "./artists";
import { CASE_TYPES, PARTY, type Case } from "./cases";
import { isShared as isSharedEvent } from "./events";
import { codeOf, isSharedId } from "./numbering";
import { FIXES, VENDOR_CATEGORIES, type Order, type Purchase, type Purchasing, type Vendor } from "./purchases";
import type { Episode } from "./setup";
import { isDay, isRecord, isText } from "./shared-work";
import { DEPARTMENTS, safeLink } from "./work";

type Records = { vendor: Vendor; case: Case; booking: Booking; approval: Approval; output: Output; cue: Cue; purchase: Purchase; order: Order };
export type BusinessKind = keyof Records;
/** One record of any kind. The same record always gives the same entry, so a change is a new entry. */
export type BusinessEntry = { [K in BusinessKind]: { id: string; kind: K; record: Records[K] } }[BusinessKind];
export type SavedBusiness = BusinessEntry & { version: number };
export type BusinessInput = { kind: BusinessKind; version: number; record: Record<string, unknown> };
export type Business = { cases: Case[]; artists: Artists; purchasing: Purchasing };

export const businessId = (kind: BusinessKind, id: string) => `${kind}:${id}`;
const known = new WeakMap<object, BusinessEntry>();
function entry<K extends BusinessKind>(kind: K, record: Records[K]): BusinessEntry {
  const next = known.get(record) ?? ({ id: businessId(kind, record.id), kind, record } as unknown as BusinessEntry);
  known.set(record, next);
  return next;
}
export const toBusinessEntry = (s: SavedBusiness) => entry(s.kind, s.record as never);
export const businessEntries = ({ cases, artists, purchasing }: Business): BusinessEntry[] => [
  ...purchasing.vendors.map((x) => entry("vendor", x)), ...cases.map((x) => entry("case", x)), ...artists.bookings.map((x) => entry("booking", x)), ...artists.approvals.map((x) => entry("approval", x)),
  ...artists.outputs.map((x) => entry("output", x)), ...artists.cues.map((x) => entry("cue", x)), ...purchasing.purchases.map((x) => entry("purchase", x)), ...purchasing.orders.map((x) => entry("order", x)),
];
const of = <K extends BusinessKind>(all: BusinessEntry[], kind: K) => all.filter((e) => e.kind === kind).map((e) => e.record as Records[K]);
export const toBusiness = (all: BusinessEntry[]): Business => ({
  cases: of(all, "case"), artists: { bookings: of(all, "booking"), approvals: of(all, "approval"), outputs: of(all, "output"), cues: of(all, "cue") },
  purchasing: { vendors: of(all, "vendor"), purchases: of(all, "purchase"), orders: of(all, "order") },
});

/** Everything that a signed-in person made. Samples, what belongs to them, and drafts stay in this browser. */
export function isSharedBusiness(e: BusinessEntry, all: Business, episodes: Episode[]): boolean {
  if (!isSharedId(e.record.id)) return false;
  if (e.kind === "vendor") return true;
  if (e.kind === "approval" || e.kind === "cue") { const b = all.artists.bookings.find((x) => x.id === e.record.bookingId); return !!b && isSharedBusiness(entry("booking", b), all, episodes); }
  if (e.kind === "order") { const p = all.purchasing.purchases.find((x) => x.id === e.record.purchaseId); return !!p && isSharedBusiness(entry("purchase", p), all, episodes); }
  const { scope } = e.record;
  return scope === "company" || episodes.some((x) => x.id === scope && isSharedEvent(x));
}
export const toBusinessInput = (e: BusinessEntry, version: number): BusinessInput => ({ kind: e.kind, version, record: { ...e.record } });

/* ---------- What the portal's server accepts ---------- */

type Check = (x: unknown) => boolean;
const text = (max = 500): Check => (x) => isText(x, max);
const name: Check = (x) => isText(x, 500) && !!x.trim();
const oneOf = (list: readonly unknown[]): Check => (x) => list.includes(x);
const orNull = (check: Check): Check => (x) => x === null || check(x);
const maybe = (check: Check): Check => (x) => x === undefined || check(x);
const list = (check: Check, max = 2000): Check => (x) => Array.isArray(x) && x.length <= max && x.every(check);
/** Exactly these fields, so that nothing unknown is saved. */
const shape = (fields: Record<string, Check>): Check => (x) => isRecord(x) && Object.keys(x).every((k) => Object.hasOwn(fields, k)) && Object.entries(fields).every(([k, check]) => check(x[k]));
const LONG = text(50_000);
const yes: Check = (x) => typeof x === "boolean";
const amount: Check = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x < 1e12;
const whole: Check = (x) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 1e6;
const time: Check = (x) => typeof x === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(x) && !Number.isNaN(Date.parse(x));
/** Other people click these links. */
const link: Check = (x) => x === "" || (isText(x, 2000) && safeLink(x) !== null);
const realLink: Check = (x) => x !== "" && link(x);
const day: Check = (x) => x !== null && isDay(x);
const maybeDay: Check = isDay;
const who = text(200);
const side = oneOf(["fon", "them"]);
const act = { by: who, at: time };
const note = shape({ id: text(200), ...act, text: LONG });
const history = list(shape({ id: text(200), ...act, text: LONG, notify: maybe(side), signed: maybe(shape({ n: whole, name, role: text() })), swap: maybe(text(80)) }), 10_000);
const zone: Check = (x) => { try { return isText(x, 80) && !!new Intl.DateTimeFormat("en", { timeZone: x }); } catch { return false; } };
const localTime: Check = (x) => x === "" || (typeof x === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(x) && !Number.isNaN(Date.parse(`${x}Z`)));
const slot = shape({ stage: text(), start: localTime, end: localTime, zone });
const trip = shape({ id: text(80), way: oneOf(["in", "out"]), by: text(), number: text(), place: text(), at: localTime, people: whole, pickup: localTime, from: text(), to: text(), driver: text() });
const currency = oneOf(MONEY.map((m) => m.id));
const offerTerms = shape({
  fee: orNull(amount), currency, deposit: amount, depositDue: maybeDay, balanceDue: maybeDay, expires: maybeDay, announceFrom: maybeDay,
  tax: LONG, billing: LONG, travel: LONG, inclusions: LONG, exclusivity: LONG, capture: LONG,
});
const hidden = maybe(text(200));
const price = shape({ lineId: text(80), quantity: amount, price: amount });
const fix = oneOf(FIXES.map((f) => f.id));
const use = shape({ channels: list(oneOf(CHANNELS), 20), territory: text(), from: maybeDay, until: maybeDay });

const decision = shape({ ok: yes, note: LONG, ...act });

const CHECKS: Record<BusinessKind, Check> = {
  case: shape({
    id: isSharedId, code: text(20), typeId: oneOf(CASE_TYPES.map((t) => t.id)), scope: text(80), party: name, contact: text(), ownerId: who, stage: whole,
    outcome: orNull(shape({ kind: oneOf(["completed", "cancelled"]), reason: LONG, at: time })),
    items: list(shape({
      id: text(80), title: name, criteria: LONG, stage: whole, side, ownerId: who, due: maybeDay, afterId: orNull(text(80)), waived: LONG, stuck: maybe(orNull(note)),
      revisions: list(shape({ n: whole, ...act, text: LONG, link, decisions: list(shape({ kind: oneOf(["accepted", "returned"]), ...act, note: LONG })) })),
    }), 500),
    documents: list(shape({ id: text(80), title: name, link: realLink, shared: yes })), notes: list(note), messages: list(note), history, hidden,
  }),
  booking: shape({
    id: isSharedId, code: text(20), scope: text(80), artist: name, agency: text(), contact: text(), email: text(), ownerId: who, slot,
    hold: orNull(shape({ priority: whole, expires: day })), draft: orNull(offerTerms), dealN: orNull(whole), caseId: orNull(isSharedId),
    offers: list(shape({ n: whole, from: side, ...act, slot, terms: offerTerms, letter: LONG, comment: LONG, answer: oneOf([null, "accepted", "declined", "countered", "replaced"]) }), 200),
    day: shape({ pickup: LONG, loadIn: LONG, soundcheck: LONG, contact: LONG, trips: maybe(list(trip, 100)) }), ended: orNull(shape({ kind: oneOf(["declined", "cancelled"]), reason: LONG, at: time })), notes: list(note), history, hidden,
  }),
  approval: shape({ id: isSharedId, bookingId: isSharedId, title: name, type: oneOf(APPROVAL_TYPES.map((t) => t.id)), revoked: LONG, versions: list(shape({ n: whole, ...act, link: realLink, use, answer: oneOf([null, "approved", "changes"]), note: LONG }), 200) }),
  output: shape({ id: isSharedId, scope: text(80), stage: name, resolution: name, ratio: text(), map: LONG, version: whole }),
  cue: shape({ id: isSharedId, bookingId: isSharedId, title: name, link: realLink, fileVersion: whole, operatorId: who, fallback: LONG, check: orNull(shape({ fileVersion: whole, output: text(80), ...act })),
    offset: maybe(orNull(whole)), timebase: maybe(text()), format: maybe(text()), runs: maybe(list(shape({ what: oneOf(CUE_RUNS.map((r) => r.id)), note: LONG, fileVersion: whole, ...act }), 500)) }),
  vendor: shape({ id: isSharedId, name, category: oneOf(VENDOR_CATEGORIES.map((c) => c.id)), contact: text(), email: text(), city: text(), documents: list(shape({ id: text(80), title: name, link, until: maybeDay, review: maybe(decision) }), 500), decisions: maybe(list(decision, 500)), hidden }),
  purchase: shape({
    id: isSharedId, code: text(20), scope: text(80), title: name, kind: oneOf(["goods", "service"]), department: oneOf(DEPARTMENTS), ownerId: who, approverId: who, site: text(), needBy: maybeDay, budget: orNull(amount), link,
    lines: list(shape({ id: text(80), item: name, quantity: amount, unit: text(), spec: LONG, criteria: LONG }), 500), spec: whole, state: oneOf(["draft", "submitted", "approved", "returned"]), note: LONG,
    approved: orNull(shape({ spec: whole, budget: amount, ...act })), closed: LONG, history, hidden, forBooking: maybe(text(80)), rider: maybe(whole), codes: maybe((x) => isRecord(x) && Object.entries(x).length <= 500 && Object.entries(x).every(([k, v]) => isText(k, 80) && isText(v, 80))),
    rates: (x) => isRecord(x) && Object.entries(x).every(([k, v]) => currency(k) && amount(v) && v !== 0),
    invites: list(shape({
      vendorId: text(80), at: time, deadline: day, messages: list(note), withdrawn: yes, requests: maybe(list(shape({ n: whole, text: LONG, until: day, ...act }), 200)),
      quotes: list(shape({ currency, freight: (x) => x === "included" || amount(x), taxIncluded: yes, taxRate: (x) => amount(x) && (x as number) <= 100, leadDays: orNull(amount), validUntil: maybeDay, terms: LONG, note: LONG, link, n: whole, ...act, spec: whole, lines: list(price, 500) }), 200),
    }), 200),
  }),
  order: shape({
    id: isSharedId, code: text(20), purchaseId: isSharedId, scope: text(80), vendorId: text(80), quoteN: whole, currency, reason: LONG, cancelled: LONG, history, hidden,
    versions: list(shape({
      n: whole, ...act, freight: amount, taxIncluded: yes, taxRate: amount, site: text(), delivery: maybeDay, terms: LONG, reason: LONG,
      lines: list(shape({ lineId: text(80), quantity: amount, price: amount, item: name, unit: text() }), 500), answer: orNull(shape({ kind: oneOf(["accepted", "exception"]), note: LONG, at: time })),
    }), 200),
    receipts: list(shape({ id: text(80), note: name, carrier: text(), link, remark: LONG, ...act, lines: list(shape({ lineId: text(80), accepted: amount, damaged: amount, rejected: amount }), 500), day: maybe(day), checkedBy: maybe(who) })),
    problems: list(shape({
      id: text(80), lineId: text(80), quantity: amount, kind: oneOf(["damaged", "rejected", "missing"]), ownerId: who, due: maybeDay, text: LONG,
      proposal: orNull(shape({ kind: fix, note: LONG, at: time })), resolution: orNull(shape({ kind: fix, note: LONG, ...act })),
    })),
    invoices: list(shape({ id: text(80), number: name, ...act, link, freight: amount, lines: list(price, 500), credits: list(shape({ number: name, amount, at: time }), 200), cancelled: maybe(shape({ reason: LONG, ...act })), replaces: maybe(text(80)) })),
  }),
};
const LETTER: Partial<Record<BusinessKind, string>> = { case: "C", booking: "B", purchase: "R", order: "PO" };
export const isBusinessInput = (x: unknown): x is BusinessInput => isRecord(x) && typeof x.kind === "string" && Object.hasOwn(CHECKS, x.kind) && Number.isInteger(x.version) && (x.version as number) >= 0 && CHECKS[x.kind as BusinessKind](x.record)
  && (!LETTER[x.kind as BusinessKind] || (x.record as Booking).code === codeOf(LETTER[x.kind as BusinessKind]!, (x.record as Booking).id));

/* ---------- What may change ---------- */

/** The same content in whatever order the database wrote it. */
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isRecord(a) || !isRecord(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
};
const without = (x: object, ...keys: string[]) => Object.fromEntries(Object.entries(x).filter(([k]) => !keys.includes(k)));

/**
 * What was sent, signed, delivered and written down stays as it is. New entries carry the name of whoever is signed in, or the outside party.
 * `before` is what this person was shown. Answers with a sentence when something may not change, and with "" when all is well.
 */
export function whyNotSaved(kind: BusinessKind, before: unknown, after: unknown, me: string): string {
  const FIXED = "What was already sent or written down cannot change.", NAME = "This was written under another name.";
  let problem = "";
  const need = (ok: boolean, text: string) => { if (!ok && !problem) problem = text; };
  /** The old entries are still there, in order. Every new one gets `added`. */
  function kept<T extends object>(old: T[] | undefined, next: T[], alike: (a: T, b: T) => boolean = same, added: (x: T) => void = () => {}) {
    const was = old ?? [];
    need(next.length >= was.length && was.every((x, i) => alike(x, next[i])), FIXED);
    next.slice(was.length).forEach((x) => { need(!("by" in x) || x.by === me || x.by === PARTY, NAME); added(x); });
  }
  const numbered = (list: { n: number }[]) => need(list.every((x, i) => x.n === i + 1), FIXED);
  /** Once it is there, it stays. */
  const once = (a: unknown, b: unknown) => need(a === undefined || a === null || same(a, b), FIXED);

  if (kind === "case") {
    const old = before as Case | null, x = after as Case;
    kept(old?.history, x.history); kept(old?.notes, x.notes); kept(old?.messages, x.messages);
    need(x.stage < CASE_TYPES.find((t) => t.id === x.typeId)!.stages.length, "This stage does not exist.");
    type Revision = Case["items"][number]["revisions"][number];
    const revisions = (a: Revision[], b: Revision[]) => {
      numbered(b);
      // A new version may arrive with its answer, so its decisions are new as well.
      kept(a, b, (r, s) => { kept(r.decisions, s.decisions); return same(without(r, "decisions"), without(s, "decisions")); }, (r) => kept([], r.decisions));
      return true;
    };
    kept(old?.items, x.items, (i, j) => i.id === j.id && i.title === j.title && i.side === j.side && i.criteria === j.criteria && revisions(i.revisions, j.revisions), (i) => revisions([], i.revisions));
  } else if (kind === "booking") {
    const old = before as Booking | null, x = after as Booking;
    kept(old?.history, x.history); kept(old?.notes, x.notes); numbered(x.offers);
    kept(old?.offers, x.offers, (o, p) => same(without(o, "answer"), without(p, "answer")) && (o.answer === null || o.answer === p.answer || (o.answer === "accepted" && p.answer === "replaced")));
    once(old?.dealN, x.dealN); once(old?.caseId, x.caseId); once(old?.ended, x.ended);
    const deal = x.offers.find((o) => o.n === x.dealN);
    need(x.dealN === null || deal?.answer === "accepted", "These terms are not agreed.");
  } else if (kind === "approval") {
    const old = before as Approval | null, x = after as Approval;
    numbered(x.versions);
    kept(old?.versions, x.versions, (v, w) => same(without(v, "answer", "note"), without(w, "answer", "note")) && (v.answer === null || (v.answer === w.answer && v.note === w.note)));
  } else if (kind === "cue") {
    const old = before as Cue | null, x = after as Cue;
    kept(old?.runs, x.runs ?? []);
    need(!x.check || same(old?.check, x.check) || x.check.by === me, NAME);
  } else if (kind === "vendor") {
    const old = before as Vendor | null, x = after as Vendor;
    const read = (a: { by: string } | undefined, b: { by: string } | undefined) => { once(a, b); need(!b || !!a || b.by === me, NAME); };
    kept(old?.documents, x.documents, (d, e) => { read(d.review, e.review); return same(without(d, "review"), without(e, "review")); }, (d) => read(undefined, d.review));
    kept(old?.decisions, x.decisions ?? []);
  } else if (kind === "purchase") {
    const old = before as Purchase | null, x = after as Purchase;
    kept(old?.history, x.history);
    need(x.spec === (old?.spec ?? x.spec) || x.spec > old!.spec, FIXED);
    const inside = (i: Purchase["invites"][number] | null, j: Purchase["invites"][number]) => { numbered(j.quotes); kept(i?.quotes, j.quotes); kept(i?.messages, j.messages); kept(i?.requests, j.requests ?? []); };
    kept(old?.invites, x.invites, (i, j) => { inside(i, j); return i.vendorId === j.vendorId; }, (j) => inside(null, j));
  } else if (kind === "order") {
    const old = before as Order | null, x = after as Order;
    kept(old?.history, x.history); kept(old?.receipts, x.receipts); numbered(x.versions);
    kept(old?.versions, x.versions, (v, w) => same(without(v, "answer"), without(w, "answer")) && (v.answer === null || same(v.answer, w.answer)));
    kept(old?.invoices, x.invoices, (i, j) => { kept(i.credits, j.credits); once(i.cancelled, j.cancelled); need(!j.cancelled || !!i.cancelled || j.cancelled.by === me, NAME); return same(without(i, "credits", "cancelled"), without(j, "credits", "cancelled")); });
    kept(old?.problems, x.problems, (p, q) => { once(p.resolution, q.resolution); need(!q.resolution || !!p.resolution || q.resolution.by === me, NAME); return same(without(p, "proposal", "resolution", "ownerId", "due"), without(q, "proposal", "resolution", "ownerId", "due")); });
    if (old?.cancelled) need(old.cancelled === x.cancelled, FIXED);
  }
  return problem;
}
