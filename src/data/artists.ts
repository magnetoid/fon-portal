/**
 * Artists: enquiries, holds, versioned offers, approvals and what plays on the screens.
 * An agreed offer opens an artist case (cases.ts), which holds the contract and the advancing. A set is confirmed only when that contract is accepted.
 * Every change returns a new record, or a sentence that says why nothing changed.
 */
import { decide, finish, isDone, itemNamed, itemState, moveStage, openCase, PARTY, submit, type Act, type Case, type Hidden, type HistoryEntry, type Side, type Signature } from "./cases";
import { same as alike } from "./checks";
import { momentOf } from "./hiring";
import { codeOf, nextId } from "./numbering";
import type { Stationery } from "./setup";
import { formatDate, personName, safeLink, type Scope } from "./work";

export const MONEY = ["EUR", "GBP", "USD"].map((c) => ({ id: c, label: c }));
/** `start` and `end` are local times at the venue, in `zone`. */
export type Slot = { stage: string; start: string; end: string; zone: string };
export type Terms = {
  fee: number | null; currency: string; deposit: number; depositDue: string | null; balanceDue: string | null; expires: string | null; announceFrom: string | null;
  tax: string; billing: string; travel: string; inclusions: string; exclusivity: string; capture: string;
};
/** Offers are never changed. `from` says who proposed these terms, and only the last version can be answered. */
export type Offer = { n: number; from: Side; by: string; at: string; slot: Slot; terms: Terms; letter: string; comment: string; answer: null | "accepted" | "declined" | "countered" | "replaced"; /** The letterhead it went out on. Only where it differs from the version before. */ paper?: Stationery };
/** The letterhead of one version, or nothing for an offer from before letterheads were kept. */
export const paperOf = (offers: Offer[], n: number) => offers.findLast((o) => o.n <= n && o.paper)?.paper;
/** One journey of the party. Times are local at the venue, and `at` is when they land or leave. */
export type Trip = { id: string; way: "in" | "out"; by: string; number: string; place: string; at: string; people: number; pickup: string; from: string; to: string; driver: string };
export type Booking = {
  id: string; code: string; scope: Scope; artist: string; agency: string; contact: string; email: string; ownerId: string; slot: Slot;
  hold: { priority: number; expires: string } | null; draft: Terms | null; offers: Offer[]; dealN: number | null; caseId: string | null;
  day: { pickup: string; loadIn: string; soundcheck: string; contact: string; trips?: Trip[] };
  ended: { kind: "declined" | "cancelled"; reason: string; at: string } | null;
  /** Staff only. */
  notes: { id: string; by: string; at: string; text: string }[]; history: HistoryEntry[];
  hidden?: Hidden;
};
export const CHANNELS = ["Website", "Social media", "Press", "Print", "Event screens", "Paid ads"];
export type Use = { channels: string[]; territory: string; from: string | null; until: string | null };
/** The permission belongs to one version. A new file or a wider use needs a new answer. */
export type ApprovalVersion = { n: number; at: string; by: string; link: string; use: Use; answer: null | "approved" | "changes"; note: string };
export type Approval = { id: string; bookingId: string; title: string; type: string; versions: ApprovalVersion[]; revoked: string };
export const APPROVAL_TYPES = ["Photo", "Artwork", "Text", "Recording", "Merchandise"].map((t) => ({ id: t, label: t }));
/** What a stage's screens need. Every change is a new version. */
export type Output = { id: string; scope: Scope; stage: string; resolution: string; ratio: string; map: string; version: number };
export const CUE_RUNS = [{ id: "released", label: "Released" }, { id: "played", label: "Played" }, { id: "fallback", label: "The fallback played" }, { id: "skipped", label: "Not used" }] as const;
export type CueRun = { what: (typeof CUE_RUNS)[number]["id"]; note: string; fileVersion: number; by: string; at: string };
export type Cue = {
  id: string; bookingId: string; title: string; link: string; fileVersion: number; operatorId: string; fallback: string; check: { fileVersion: number; output: string; by: string; at: string } | null;
  /** Minutes after the start of the set, the clock the file follows, and the format of the file. */
  offset?: number | null; timebase?: string; format?: string;
  /** What really happened on the night. Never changed afterwards. */
  runs?: CueRun[];
};
export type Artists = { bookings: Booking[]; approvals: Approval[]; outputs: Output[]; cues: Cue[] };
type R = Artists | string;

const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
export const bookingById = (s: Artists, id: string) => s.bookings.find((b) => b.id === id)!;
const withBooking = (s: Artists, b: Booking): Artists => ({ ...s, bookings: swap(s.bookings, b) });
const log = (b: Booking, act: Act, text: string, notify?: Side, more: Partial<HistoryEntry> = {}): Booking => ({ ...b, history: [...b.history, { id: `h${b.history.length + 1}`, ...act, text, ...(notify ? { notify } : {}), ...more }] });

/* ---------- Where a booking stands ---------- */

export type Status = "enquiry" | "hold" | "hold-expired" | "offer" | "offer-expired" | "answered" | "counter" | "contracting" | "confirmed" | "declined" | "cancelled";
export const STATUS: Record<Status, string> = {
  enquiry: "Enquiry", hold: "Hold", "hold-expired": "Hold expired", offer: "Offer sent", "offer-expired": "Offer expired", answered: "Accepted, to confirm",
  counter: "Counteroffer", contracting: "Contracting", confirmed: "Confirmed", declined: "Declined", cancelled: "Cancelled",
};
export const caseOf = (b: Booking, cases: Case[]) => cases.find((c) => c.id === b.caseId && c.typeId === "artist" && c.scope === b.scope);
export const deal = (b: Booking) => b.offers.find((o) => o.n === b.dealN);
const signed = (c?: Case) => { const item = c && itemNamed(c, "Signed contract"); return !!item && itemState(item) === "accepted" && c.outcome?.kind !== "cancelled"; };
/** Worked out from the record, so a hold can never look like a confirmed set. */
export function statusOf(b: Booking, cases: Case[], today: string): Status {
  if (b.ended) return b.ended.kind;
  if (deal(b)) return signed(caseOf(b, cases)) ? "confirmed" : "contracting";
  const last = b.offers.at(-1);
  if (last && last.answer !== "replaced") {
    if (last.from === "them") return "counter";
    if (last.answer === "accepted") return "answered";
    return last.terms.expires && last.terms.expires < today ? "offer-expired" : "offer";
  }
  if (b.hold) return b.hold.expires < today ? "hold-expired" : "hold";
  return "enquiry";
}
const named = (stage: string) => stage.trim().toLowerCase();
export const hasSlot = (x: Slot) => !!x.stage.trim() && !!x.start && !!x.end;
const overlap = (a: Slot, b: Slot) => hasSlot(a) && hasSlot(b) && named(a.stage) === named(b.stage) && momentOf(a.start, a.zone) < momentOf(b.end, b.zone) && momentOf(b.start, b.zone) < momentOf(a.end, a.zone);
/** Other live bookings for the same stage and time. */
export const clashes = (s: Artists, b: Booking, slot = b.slot) => s.bookings.filter((x) => x.id !== b.id && x.scope === b.scope && !x.ended && overlap(x.slot, slot));
const taken = (s: Artists, b: Booking, slot = b.slot) => clashes(s, b, slot).find((x) => x.dealN !== null);
export const slotText = (x: Slot) => (hasSlot(x) ? `${x.stage}, ${formatDate(x.start.slice(0, 10))} ${x.start.slice(0, 4)}, ${x.start.slice(11)} to ${x.end.slice(11)}${x.end.slice(0, 10) > x.start.slice(0, 10) ? " next day" : ""}` : "No stage or time yet");

/* ---------- Booking ---------- */

export type NewBooking = Pick<Booking, "scope" | "artist" | "agency" | "contact" | "email" | "ownerId" | "slot">;
function checkSlot(x: Slot): string {
  if (!x.start && !x.end) return "";
  if (!x.start || !x.end) return "Enter both the start and the end.";
  if (momentOf(x.end, x.zone) <= momentOf(x.start, x.zone)) return "The set ends before it starts.";
  return x.stage.trim() ? "" : "Enter the stage.";
}
const checkContact = (i: Pick<Booking, "artist" | "email">) => (!i.artist.trim() ? "Enter the artist." : i.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.email.trim()) ? "Enter a full email address." : "");
export function startBooking(s: Artists, input: NewBooking, act: Act): R {
  const problem = checkContact(input) || checkSlot(input.slot);
  if (problem) return problem;
  const artist = input.artist.trim();
  const same = s.bookings.find((b) => !b.ended && b.scope === input.scope && named(b.artist) === named(artist) && b.slot.start.slice(0, 10) === input.slot.start.slice(0, 10));
  if (same) return `${artist} already has a booking for this day: ${same.code}.`;
  const id = nextId("b", s.bookings);
  return withBooking(s, log({ ...input, artist, email: input.email.trim(), id, code: codeOf("B", id), hold: null, draft: null, offers: [], dealN: null, caseId: null, day: { pickup: "", loadIn: "", soundcheck: "", contact: "" }, ended: null, notes: [], history: [] }, act, "Opened the booking"));
}
const ENDED = "This booking has ended.";
/** An open offer names a stage and a time, so moving the set withdraws it. */
export function editBooking(s: Artists, id: string, change: Partial<NewBooking>, act: Act): R {
  const b = bookingById(s, id);
  if (b.ended) return ENDED;
  const next = { ...b, ...change, scope: b.scope };
  const problem = checkContact(next) || checkSlot(next.slot);
  if (problem) return problem;
  const moved = JSON.stringify(next.slot) !== JSON.stringify(b.slot);
  if (!moved) return withBooking(s, log(next, act, "Changed the details"));
  if (b.dealN !== null) {
    if (!hasSlot(next.slot)) return "An agreed set needs a stage and a time.";
    const other = taken(s, b, next.slot);
    if (other) return `${other.artist} already has this time on ${next.slot.stage}.`;
  }
  const open = b.dealN === null ? b.offers.map((o, i) => (i === b.offers.length - 1 && (o.answer === null || o.answer === "accepted") ? { ...o, answer: "replaced" as const } : o)) : b.offers;
  return withBooking(s, log({ ...next, offers: open }, act, `Moved the set to ${slotText(next.slot)}`, b.offers.length ? "them" : undefined));
}
/** Agreed sets that may change places with this one. */
export const swapsFor = (s: Artists, b: Booking) => (b.ended || b.dealN === null || !hasSlot(b.slot) ? [] : s.bookings.filter((x) => x.id !== b.id && x.scope === b.scope && !x.ended && x.dealN !== null && hasSlot(x.slot)));
/** Two agreed sets take each other's stage and time in one step, so nobody has to park one of them somewhere first. */
export function swapSets(s: Artists, id: string, otherId: string, act: Act): R {
  const a = bookingById(s, id), b = swapsFor(s, a).find((x) => x.id === otherId);
  if (!b) return "Only two agreed sets of the same event can change places.";
  const move = (x: Booking, to: Booking) => log({ ...x, slot: to.slot }, act, `Changed places with ${to.artist}. The set is now ${slotText(to.slot)}`, "them", { swap: to.id });
  const next = withBooking(withBooking(s, move(a, b)), move(b, a));
  for (const x of [a.id, b.id]) {
    const moved = bookingById(next, x), other = taken(next, moved);
    if (other) return `${other.artist} already has this time on ${moved.slot.stage}.`;
  }
  return next;
}
export function placeHold(s: Artists, id: string, hold: { priority: number; expires: string }, today: string, cases: Case[], act: Act): R {
  const b = bookingById(s, id);
  if (b.ended) return ENDED;
  if (b.dealN !== null) return "The terms are agreed, so no hold is needed.";
  if (!hasSlot(b.slot)) return "Enter the stage and the time first.";
  if (!Number.isInteger(hold.priority) || hold.priority < 1) return "The first hold has priority 1.";
  if (!hold.expires || hold.expires < today) return "Pick a day that has not passed.";
  const other = clashes(s, b).find((x) => x.hold?.priority === hold.priority && statusOf(x, cases, today) !== "hold-expired");
  if (other) return `${other.artist} already has priority ${hold.priority} for this time.`;
  return withBooking(s, log({ ...b, hold }, act, `Placed a hold, priority ${hold.priority}, until ${formatDate(hold.expires)}`));
}
export const dropHold = (s: Artists, id: string, act: Act): R => withBooking(s, log({ ...bookingById(s, id), hold: null }, act, "Released the hold"));
export function addNote(s: Artists, id: string, text: string, act: Act): R {
  const b = bookingById(s, id);
  return text.trim() ? withBooking(s, { ...b, notes: [...b.notes, { id: `n${b.notes.length + 1}`, ...act, text: text.trim() }] }) : "Write something first.";
}

/* ---------- Offers ---------- */

export const emptyTerms = (): Terms => ({ fee: null, currency: "EUR", deposit: 0, depositDue: null, balanceDue: null, expires: null, announceFrom: null, tax: "", billing: "", travel: "", inclusions: "", exclusivity: "", capture: "" });
export const TERM_LABELS: Record<keyof Terms, string> = {
  fee: "Fee", currency: "Currency", deposit: "Deposit", depositDue: "Deposit due", balanceDue: "Balance due", expires: "Answer by", announceFrom: "Announce from",
  tax: "Tax", billing: "Billing", travel: "Travel and rooms", inclusions: "Included", exclusivity: "Exclusivity", capture: "Photo and recording",
};
/** These say or suggest the price, so they need the right to see financial details. */
export const FINANCIAL: (keyof Terms)[] = ["fee", "currency", "deposit", "depositDue", "balanceDue", "tax"];
export const money = (n: number, currency: string) => n.toLocaleString("en-IE", { style: "currency", currency, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
export function termText(t: Terms, key: keyof Terms): string {
  const v = t[key];
  if (key === "fee") return t.fee === null ? "–" : money(t.fee, t.currency);
  if (key === "deposit") return t.deposit ? money(t.deposit, t.currency) : "None";
  if (key === "depositDue" || key === "balanceDue" || key === "expires" || key === "announceFrom") return v ? `${formatDate(String(v))} ${String(v).slice(0, 4)}` : "–";
  return String(v || "–");
}
export const changedTerms = (now: Terms, before?: Terms) => (before ? (Object.keys(TERM_LABELS) as (keyof Terms)[]).filter((k) => now[k] !== before[k]) : []);
function checkTerms(t: Terms, today: string): string {
  if (t.fee === null || !(t.fee >= 0)) return "Enter the fee.";
  if (!(t.deposit >= 0) || t.deposit > t.fee) return "The deposit has to be between 0 and the fee.";
  if (t.deposit > 0 && !t.depositDue) return "Enter when the deposit is due.";
  if (t.fee > t.deposit && !t.balanceDue) return "Enter when the balance is due.";
  if (!t.expires) return "Enter the last day for an answer.";
  return t.expires < today ? "The last day for an answer has passed." : "";
}
export function saveDraft(s: Artists, id: string, draft: Terms): R {
  const b = bookingById(s, id);
  if (b.ended) return ENDED;
  if (b.dealN !== null) return "The terms are already agreed.";
  return withBooking(s, { ...b, draft });
}
/** Values for the offer template from Setup. */
export const letterValues = (b: Booking, t: Terms, event: string): Record<string, string> => ({
  artist: b.artist, event, date: slotText(b.slot), fee: termText(t, "fee"), answer_by: termText(t, "expires"),
  payment_terms: [t.deposit ? `${termText(t, "deposit")} by ${termText(t, "depositDue")}` : "", t.fee !== null && t.fee > t.deposit ? `${money(t.fee - t.deposit, t.currency)} by ${termText(t, "balanceDue")}` : ""].filter(Boolean).join(", "),
});
/** Sends the draft as the next version. Whatever was open before can no longer be accepted. */
export function issue(s: Artists, id: string, seen: number, letter: string, today: string, act: Act, paper?: Stationery): R {
  const b = bookingById(s, id);
  if (b.ended) return ENDED;
  if (b.dealN !== null) return "The terms are already agreed.";
  if (!b.draft) return "Prepare the offer first.";
  if (b.offers.length !== seen) return `Version ${b.offers.length} arrived in the meantime. Read it first.`;
  if (!hasSlot(b.slot)) return "Enter the stage and the time first.";
  const problem = checkTerms(b.draft, today);
  if (problem) return problem;
  const n = seen + 1;
  const offers = [...b.offers.map((o) => (o.answer === null || o.answer === "accepted" ? { ...o, answer: "replaced" as const } : o)), { n, from: "fon" as const, ...act, slot: b.slot, terms: b.draft, letter, comment: "", answer: null, ...(paper && !alike(paperOf(b.offers, seen), paper) ? { paper } : {}) }];
  return withBooking(s, log({ ...b, offers, draft: null }, act, `Sent offer version ${n}`, "them"));
}

/** The agent answers one exact version. A counteroffer is a new version, and the old one stays readable. */
export function respond(s: Artists, id: string, n: number, kind: "accepted" | "declined" | "counter", change: Partial<Terms>, comment: string, today: string, act: Act, signer?: { name: string; role: string }): R {
  const b = bookingById(s, id);
  const last = b.offers.at(-1);
  if (b.ended) return ENDED;
  if (b.dealN !== null) return "These terms are already agreed.";
  if (!last || last.answer === "replaced") return "There is no offer to answer.";
  if (last.n !== n) return `Offer version ${last.n} replaced this one. Read that one.`;
  if (last.from !== "fon" || last.answer) return "This offer was already answered.";
  if (last.terms.expires! < today) return "This offer has expired. Ask FoN for a new one.";
  const answered = (answer: Offer["answer"]) => ({ ...b, offers: b.offers.with(-1, { ...last, answer }) });
  if (kind === "accepted") {
    const name = signer?.name.trim() ?? "", role = signer?.role.trim() ?? "";
    if (signer && !name) return "Enter the full name of the person who accepts.";
    return withBooking(s, log(answered("accepted"), act, `Accepted offer version ${n}${name ? `, signed by ${name}${role ? `, ${role}` : ""}` : ""}`, "fon", name ? { signed: { n, name, role } } : {}));
  }
  if (kind === "declined") return withBooking(s, log({ ...answered("declined"), hold: null, ended: { kind: "declined", reason: comment.trim() || "Declined by the artist", at: act.at } }, act, `Declined offer version ${n}`, "fon"));
  const terms = { ...last.terms, ...change };
  if (!changedTerms(terms, last.terms).length && !comment.trim()) return "Change a term, or say what should change.";
  const problem = checkTerms(terms, today);
  if (problem) return problem;
  const next = answered("countered");
  return withBooking(s, log({ ...next, offers: [...next.offers, { n: n + 1, from: "them", ...act, slot: last.slot, terms, letter: "", comment: comment.trim(), answer: null }] }, act, `Sent a counteroffer, version ${n + 1}`, "fon"));
}

/** Who accepted a version. It lives in the history, so only people who may read that see the name. */
export const signerOf = (b: Booking, n: number): (Signature & { at: string }) | null => { const e = b.history.findLast((x) => x.signed?.n === n); return e ? { ...e.signed!, at: e.at } : null; };

/** The booking team confirms terms that both sides accept. This opens the case and the payment schedule, once. */
export function agree(s: Artists, cases: Case[], id: string, n: number, act: Act): { artists: Artists; cases: Case[] } | string {
  const b = bookingById(s, id);
  const last = b.offers.at(-1);
  if (b.ended) return ENDED;
  if (b.dealN !== null) return "These terms are already agreed.";
  if (!last || last.n !== n || last.answer === "replaced") return "These terms are no longer current.";
  if (last.from === "fon" && last.answer !== "accepted") return "The artist has not accepted this version.";
  const other = taken(s, b);
  if (other) return `${other.artist} already has this time on ${b.slot.stage}.`;
  const input = { typeId: "artist", scope: b.scope, party: b.artist, contact: b.agency || b.contact, ownerId: b.ownerId };
  let made = openCase(cases, input, act);
  // One artist can play twice in an episode.
  if (typeof made === "string") made = openCase(cases, { ...input, party: `${b.artist} (${b.code})` }, act);
  const steps: ((c: Case) => Case | string)[] = [
    // The case has more readers than the offer, so it does not repeat the fee.
    (c) => submit(c, c.items[0].id, 0, { text: `${slotText(b.slot)}. The terms are in the agreed offer ${b.code}, version ${n}.`, link: "" }, act),
    (c) => submit(c, c.items[1].id, 0, { text: `Agreed to version ${n}.`, link: "" }, { by: PARTY, at: last.from === "them" ? last.at : act.at }),
    (c) => decide(c, c.items[1].id, 1, "accepted", "", act),
    (c) => moveStage(c, 1, act),
  ];
  for (const step of steps) if (typeof made !== "string") made = step(made);
  if (typeof made === "string") return made;
  const offers = b.offers.with(-1, { ...last, answer: "accepted" });
  return { artists: withBooking(s, log({ ...b, offers, dealN: n, caseId: made.id, hold: null, draft: null }, act, `Agreed the terms of version ${n}. Case ${made.code} opened`, "them")), cases: [...cases, made] };
}
/** Ends the booking and stops its case together. */
export function endBooking(s: Artists, cases: Case[], id: string, reason: string, act: Act): { artists: Artists; cases: Case[] } | string {
  const b = bookingById(s, id);
  if (b.ended) return ENDED;
  if (!reason.trim()) return "Say why it ends.";
  const c = caseOf(b, cases);
  const stopped = c && !c.outcome ? finish(c, "cancelled", reason, act) : c;
  if (typeof stopped === "string") return stopped;
  const offers = b.offers.map((o) => (o.answer === null ? { ...o, answer: "replaced" as const } : o));
  return { artists: withBooking(s, log({ ...b, offers, hold: null, draft: null, ended: { kind: "cancelled", reason: reason.trim(), at: act.at } }, act, `Cancelled the booking: ${reason.trim()}`, b.offers.length ? "them" : undefined)), cases: stopped ? cases.map((x) => (x.id === stopped.id ? stopped : x)) : cases };
}

/** Read from the agreed terms, so there is only ever one schedule. Finance reads it from here. */
export function payments(b: Booking): { label: string; amount: number; currency: string; due: string | null }[] {
  const t = deal(b)?.terms;
  if (!t || t.fee === null || b.ended) return [];
  return [{ label: "Deposit", amount: t.deposit, currency: t.currency, due: t.depositDue }, { label: "Balance", amount: t.fee - t.deposit, currency: t.currency, due: t.balanceDue }].filter((p) => p.amount > 0);
}
/** The only artist details marketing may publish, or the reason why not yet. */
export function announcement(b: Booking, cases: Case[], today: string): { artist: string; stage: string; date: string } | string {
  if (b.ended) return "This booking has ended.";
  if (statusOf(b, cases, today) !== "confirmed") return "Not before the signed contract is accepted.";
  const from = deal(b)!.terms.announceFrom;
  if (!from) return "The agreed terms have no announcement day.";
  return from > today ? `From ${formatDate(from)} ${from.slice(0, 4)}.` : { artist: b.artist, stage: b.slot.stage, date: b.slot.start.slice(0, 10) };
}

/* ---------- Day sheet ---------- */

export const emptyTrip = (trips: Trip[]): Trip => ({ id: `t${Math.max(0, ...trips.map((t) => Number(t.id.slice(1)))) + 1}`, way: "in", by: "", number: "", place: "", at: "", people: 1, pickup: "", from: "", to: "", driver: "" });
function checkTrip(t: Trip): string {
  const name = t.way === "in" ? "arrival" : "departure";
  if (!t.at) return `Enter the time of every ${name}.`;
  if (!Number.isInteger(t.people) || t.people < 1) return `Enter how many people travel on every ${name}.`;
  if (t.pickup && t.way === "in" && t.pickup < t.at) return "A pickup is planned before the party arrives.";
  return t.pickup && t.way === "out" && t.pickup > t.at ? "A pickup is planned after the party leaves." : "";
}
export function setDay(s: Artists, id: string, day: Booking["day"], act: Act): R {
  const { trips = [], ...rest } = day;
  const problem = trips.map(checkTrip).find(Boolean);
  if (problem) return problem;
  return withBooking(s, log({ ...bookingById(s, id), day: trips.length ? { ...rest, trips: trips.toSorted((a, b) => a.at.localeCompare(b.at)) } : rest }, act, "Changed the show day plan"));
}
const moment = (local: string) => `${formatDate(local.slice(0, 10))}, ${local.slice(11)}`;
export const tripText = (t: Trip) => `${t.way === "in" ? "Arrives" : "Leaves"} ${moment(t.at)}${t.place ? `, ${t.place}` : ""}${t.by || t.number ? ` (${[t.by, t.number].filter(Boolean).join(" ")})` : ""}`;
export const rideText = (t: Trip) => (t.pickup ? `Pickup ${moment(t.pickup)}${t.from ? `, ${t.from}` : ""}${t.to ? ` to ${t.to}` : ""}${t.driver ? `, driver ${t.driver}` : ""}` : "No pickup yet");
/** Every journey of one event in the order of the day, for whoever sends the cars. */
export const pickups = (s: Artists, scope: Scope) => s.bookings.filter((b) => b.scope === scope && !b.ended).flatMap((b) => (b.day.trips ?? []).map((trip) => ({ booking: b, trip }))).sort((x, y) => (x.trip.pickup || x.trip.at).localeCompare(y.trip.pickup || y.trip.at));
/** Built from the set and the accepted answers, so a change in either one shows that the sheet is out of date. */
export function daySheet(b: Booking, c: Case): string {
  const travel = itemNamed(c, "Travel and transfers");
  const version = travel?.revisions.findLast((r) => r.decisions.at(-1)?.kind === "accepted")?.n;
  const line = (label: string, text: string) => `${label}: ${text.trim() || "to confirm"}`;
  return [`${b.artist}, ${slotText(b.slot)} (${b.slot.zone})`, line("Pickup", b.day.pickup), line("Load-in", b.day.loadIn), line("Soundcheck", b.day.soundcheck), line("Contact on the day", b.day.contact), line("Artist liaison", personName(b.ownerId)), line("Travel", version ? `accepted version ${version}` : ""), ...(b.day.trips ?? []).map((t) => `${tripText(t)}, ${t.people} ${t.people === 1 ? "person" : "people"}. ${rideText(t)}`)].join("\n");
}
export function sheetState(b: Booking, c: Case): "none" | "current" | "old" {
  const last = itemNamed(c, "Day sheet")?.revisions.at(-1);
  return !last ? "none" : last.text === daySheet(b, c) ? "current" : "old";
}

/* ---------- Rider ---------- */

/** The newest version of the technical rider. A second one is a change that others have to look at. */
export const riderOf = (b: Booking | undefined, cases: Case[]): number => { const c = b && caseOf(b, cases); return (c && itemNamed(c, "Technical rider and stage plot")?.revisions.length) || 0; };
/** `seen` is the version somebody last worked with. The first rider is no change. */
export const riderChanged = (n: number, seen: number | undefined) => n > Math.max(1, seen ?? 1);

/* ---------- Approvals ---------- */

function checkUse(link: string, use: Use): string {
  if (!safeLink(link)) return "Paste a full link that starts with https://";
  if (!use.channels.length) return "Choose where it will be used.";
  if (!use.territory.trim()) return "Say where in the world it will be used.";
  return use.from && use.until && use.until < use.from ? "The last day is before the first day." : "";
}
export function askApproval(s: Artists, input: { id: string | null; seen: number; bookingId: string; title: string; type: string; link: string; use: Use }, act: Act): R {
  const old = s.approvals.find((a) => a.id === input.id);
  if (!input.title.trim()) return "Enter what the artist should approve.";
  const problem = checkUse(input.link, input.use);
  if (problem) return problem;
  if (old && old.versions.length !== input.seen) return `Version ${old.versions.length} was already sent. Nothing was sent twice.`;
  if (bookingById(s, input.bookingId).ended) return ENDED;
  const version: ApprovalVersion = { n: (old?.versions.length ?? 0) + 1, ...act, link: safeLink(input.link)!, use: { ...input.use, territory: input.use.territory.trim() }, answer: null, note: "" };
  return { ...s, approvals: swap(s.approvals, { id: old?.id ?? nextId("p", s.approvals), bookingId: old?.bookingId ?? input.bookingId, title: input.title.trim(), type: input.type, versions: [...(old?.versions ?? []), version], revoked: "" }) };
}
export function answerApproval(s: Artists, id: string, n: number, answer: "approved" | "changes", note: string): R {
  const a = s.approvals.find((x) => x.id === id)!;
  const last = a.versions.at(-1)!;
  if (last.n !== n) return `Version ${last.n} replaced this one. Look at that one.`;
  if (last.answer) return "This version was already answered.";
  if (answer === "changes" && !note.trim()) return "Say what should change.";
  return { ...s, approvals: swap(s.approvals, { ...a, versions: a.versions.with(-1, { ...last, answer, note: note.trim() }) }) };
}
export const revoke = (s: Artists, id: string, reason: string): R => (reason.trim() ? { ...s, approvals: s.approvals.map((a) => (a.id === id ? { ...a, revoked: reason.trim() } : a)) } : "Say why the permission ends.");
/** Says why this may not be used in a channel on a day, or "" when it may. The newest version counts. */
export function whyNot(s: Artists, a: Approval, channel: string, day: string): string {
  if (bookingById(s, a.bookingId).ended) return "The booking has ended.";
  const v = a.versions.at(-1)!;
  if (a.revoked) return "The permission ended.";
  if (v.answer !== "approved") return "The artist has not approved this version.";
  if (!v.use.channels.includes(channel)) return `Not approved for ${channel}.`;
  if (v.use.from && day < v.use.from) return `Only from ${formatDate(v.use.from)}.`;
  return v.use.until && day > v.use.until ? `Only until ${formatDate(v.use.until)}.` : "";
}
export type ApprovalState = "waiting" | "changes" | "approved" | "expired" | "revoked";
export function approvalState(a: Approval, today: string): ApprovalState {
  const v = a.versions.at(-1)!;
  if (a.revoked) return "revoked";
  if (v.answer === "approved") return v.use.until && v.use.until < today ? "expired" : "approved";
  return v.answer ?? "waiting";
}

/* ---------- Screens and visuals ---------- */

export const outputFor = (s: Artists, b: Booking) => s.outputs.find((o) => o.scope === b.scope && named(o.stage) === named(b.slot.stage));
export function saveOutput(s: Artists, input: Omit<Output, "id" | "version">): R {
  if (!input.stage.trim() || !input.resolution.trim()) return "Enter the stage and the resolution.";
  const old = s.outputs.find((o) => o.scope === input.scope && named(o.stage) === named(input.stage));
  const next = { ...input, stage: input.stage.trim(), resolution: input.resolution.trim(), ratio: input.ratio.trim(), map: input.map.trim() };
  if (old && old.resolution === next.resolution && old.ratio === next.ratio && old.map === next.map) return s;
  return { ...s, outputs: swap(s.outputs, { ...next, id: old?.id ?? nextId("o", s.outputs), version: (old?.version ?? 0) + 1 }) };
}
export function saveCue(s: Artists, input: Pick<Cue, "bookingId" | "title" | "link" | "operatorId" | "fallback" | "offset" | "timebase" | "format"> & { id: string | null }): R {
  const link = safeLink(input.link);
  if (!input.title.trim()) return "Enter the track or cue.";
  if (!link) return "Paste a full link that starts with https://";
  const b = bookingById(s, input.bookingId);
  if (b.ended || !hasSlot(b.slot)) return "Choose a set with a stage and a time.";
  const offset = input.offset ?? null, length = (momentOf(b.slot.end, b.slot.zone) - momentOf(b.slot.start, b.slot.zone)) / 60_000;
  if (offset !== null && (!Number.isInteger(offset) || offset < 0 || offset >= length)) return `The set lasts ${length} minutes, so the cue has to start within it.`;
  const old = s.cues.find((c) => c.id === input.id);
  return { ...s, cues: swap(s.cues, { ...(old?.runs ? { runs: old.runs } : {}), ...input, offset, timebase: input.timebase?.trim() ?? "", format: input.format?.trim() ?? "", title: input.title.trim(), fallback: input.fallback.trim(), link, id: old?.id ?? nextId("q", s.cues), fileVersion: old ? old.fileVersion + Number(old.link !== link) : 1, check: old?.check ?? null }) };
}
const outputKey = (o: Output) => `${o.id} v${o.version}`;
export type CueState = "no-output" | "untested" | "again" | "ready";
/** A test counts only for the file and the screens it was done with. */
export function cueState(s: Artists, q: Cue): CueState {
  const o = outputFor(s, bookingById(s, q.bookingId));
  if (!o) return "no-output";
  if (!q.check) return "untested";
  return q.check.fileVersion === q.fileVersion && q.check.output === outputKey(o) ? "ready" : "again";
}
export function passCue(s: Artists, id: string, act: Act): R {
  const q = s.cues.find((c) => c.id === id)!;
  const o = outputFor(s, bookingById(s, q.bookingId));
  if (!o) return "Enter what this stage's screens need first.";
  if (!q.fallback) return "Add what plays if this file fails.";
  return { ...s, cues: swap(s.cues, { ...q, check: { fileVersion: q.fileVersion, output: outputKey(o), ...act } }) };
}

export const lastRun = (q: Cue) => q.runs?.at(-1);
export const runLabel = (r: CueRun) => CUE_RUNS.find((x) => x.id === r.what)!.label;
/** Written down on the night, by whoever is at the desk. */
export function recordCue(s: Artists, id: string, what: CueRun["what"], note: string, act: Act): R {
  const q = s.cues.find((c) => c.id === id)!;
  if (bookingById(s, q.bookingId).ended) return ENDED;
  if (lastRun(q)?.what === what) return "This is already written down.";
  if (what === "played" && lastRun(q)?.what !== "released") return "Release the cue first.";
  if ((what === "fallback" || what === "skipped") && !note.trim()) return what === "fallback" ? "Say what went wrong with the file." : "Say why it was not used.";
  return { ...s, cues: swap(s.cues, { ...q, runs: [...(q.runs ?? []), { what, note: note.trim(), fileVersion: q.fileVersion, ...act }] }) };
}

/* ---------- What the artist or agent sees ---------- */

/** One booking only. Notes, holds, other artists and drafts never appear. */
export function artistView(s: Artists, b: Booking) {
  const last = b.offers.findLast((o) => o.answer !== "replaced");
  // An agreed set can still move. The offer keeps the words they agreed to, so the time comes from the booking.
  const agreed = deal(b), slot = agreed ? b.slot : last?.slot ?? b.slot;
  return {
    code: b.code, artist: b.artist, contact: personName(b.ownerId), ended: !!b.ended, set: b.offers.length ? slotText(slot) : "", moved: agreed && slotText(agreed.slot) !== slotText(b.slot) ? slotText(agreed.slot) : "",
    offer: last ? { n: last.n, from: last.from, terms: last.terms, letter: last.letter, paper: paperOf(b.offers, last.n), comment: last.comment, answer: last.answer, agreed: b.dealN === last.n, signed: signerOf(b, last.n)?.name ?? "" } : null,
    approvals: s.approvals.filter((a) => a.bookingId === b.id && !a.revoked).map((a) => { const v = a.versions.at(-1)!; return { id: a.id, title: a.title, type: a.type, n: v.n, link: v.link, use: v.use, answer: v.answer, note: v.note }; }),
  };
}

/* ---------- What waits ---------- */

export function artistSteps(s: Artists, cases: Case[], today: string, personId: string) {
  const text: Partial<Record<Status, string>> = { counter: "Answer the counteroffer", answered: "Confirm the agreed terms", "offer-expired": "The offer has expired", "hold-expired": "The hold has expired" };
  const step = (b: Booking, what: string) => ({ id: `${b.id} ${what}`, bookingId: b.id, scope: b.scope, artist: b.artist, text: what });
  return s.bookings.filter((b) => !b.ended && (!personId || b.ownerId === personId)).flatMap((b) => {
    const c = caseOf(b, cases);
    const asked = s.approvals.filter((a) => a.bookingId === b.id && approvalState(a, today) === "changes").length;
    const what = text[statusOf(b, cases, today)];
    return [...(what ? [step(b, what)] : []), ...(c && !c.outcome && sheetState(b, c) === "old" ? [step(b, "Send the day sheet again")] : []), ...(asked ? [step(b, "Change what the artist sent back")] : [])];
  });
}
/** What stops the offer now. The answer comes from the rules that send it, so it names the field that is really missing. */
export function offerGap(s: Artists, b: Booking, cases: Case[], today: string): { text: string; side: Side; due: string | null } | null {
  const status = statusOf(b, cases, today);
  if (status === "offer") return { text: "Answer the offer", side: "them", due: b.offers.at(-1)!.terms.expires };
  if (status !== "enquiry" && status !== "hold") return null;
  const next = issue(s, b.id, b.offers.length, "", today, { by: "", at: "" });
  return { text: typeof next === "string" ? next.replace(/\.$/, "") : "Send the prepared offer", side: "fon", due: b.hold?.expires ?? null };
}
export const ADVANCING = ["Technical rider and stage plot", "Travel and transfers", "Touring party and rooms", "Hospitality", "Press photos and biography"];
export const advanced = (c: Case) => ADVANCING.filter((t) => { const i = itemNamed(c, t); return !!i && isDone(i); }).length;

/* ---------- Sample: invented artists, built with the same rules ---------- */

function sample(): Artists {
  let s: Artists = { bookings: [], approvals: [], outputs: [], cues: [] };
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); s = r; };
  const day = (d: number, by = "artist-liaison"): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const slot = (stage: string, start: string, end: string): Slot => ({ stage, start, end, zone: "Europe/Lisbon" });
  const add = (artist: string, agency: string, x: Slot, d: number) => ok(startBooking(s, { scope: "s2-e03", artist, agency, contact: "Booking agent", email: "bookings@example.com", ownerId: "artist-liaison", slot: x }, day(d)));
  const terms = (fee: number, more: Partial<Terms> = {}): Terms => ({ ...emptyTerms(), fee, deposit: fee / 2, depositDue: "2027-01-15", balanceDue: "2027-03-20", expires: "2027-01-08", announceFrom: "2027-01-20", billing: "Second line on the poster", travel: "Two flights and two rooms, one night", capture: "Three songs for photo and video", ...more });
  const send = (id: string, t: Terms, d: number) => { ok(saveDraft(s, id, t)); ok(issue(s, id, bookingById(s, id).offers.length, "", "2026-12-14", day(d))); };
  add("Nova Prado", "Northline Agency", slot("Main stage", "2027-03-13T23:30", "2027-03-14T01:00"), 10);
  add("Kilo Waves", "Northline Agency", slot("Main stage", "2027-03-13T21:30", "2027-03-13T22:45"), 12);
  add("Dasha Lune", "", slot("Garden stage", "2027-03-13T20:00", "2027-03-13T21:00"), 15);
  add("Oto Marin", "Low Tide Bookings", slot("Garden stage", "2027-03-13T20:30", "2027-03-13T21:30"), 16);
  send("b1", terms(6000), 12);
  ok(respond(s, "b1", 1, "counter", { fee: 7000, deposit: 3500 }, "We need a second technician.", "2026-12-14", day(13, PARTY)));
  // Nova Prado's case is C-003 in the sample cases.
  s = withBooking(s, log({ ...bookingById(s, "b1"), offers: bookingById(s, "b1").offers.with(-1, { ...bookingById(s, "b1").offers[1], answer: "accepted" }), dealN: 2, caseId: "c3" }, day(14), "Agreed the terms of version 2. Case C-003 opened", "them"));
  send("b2", terms(2400), 18);
  ok(respond(s, "b2", 1, "counter", { fee: 2800, travel: "Three flights and three rooms, one night" }, "Three people travel now.", "2026-12-20", day(20, PARTY)));
  ok(placeHold(s, "b3", { priority: 1, expires: "2027-01-10" }, "2026-12-16", [], day(16)));
  ok(placeHold(s, "b4", { priority: 2, expires: "2027-01-10" }, "2026-12-16", [], day(17)));
  ok(addNote(s, "b3", "First choice for the garden. Ask before the holidays.", day(17)));
  const use: Use = { channels: ["Website", "Social media"], territory: "Worldwide", from: null, until: "2027-04-30" };
  ok(askApproval(s, { id: null, seen: 0, bookingId: "b1", title: "Portrait for the announcement", type: "Photo", link: "https://example.com/nova-portrait", use }, day(19)));
  ok(answerApproval(s, "p1", 1, "approved", ""));
  ok(askApproval(s, { id: null, seen: 0, bookingId: "b1", title: "Poster with the artist's name", type: "Artwork", link: "https://example.com/poster", use: { ...use, channels: ["Print", "Paid ads"] } }, day(21, "creative-lead")));
  ok(saveOutput(s, { scope: "s2-e03", stage: "Main stage", resolution: "3840 × 1080", ratio: "32:9", map: "One wide screen behind the band" }));
  ok(saveCue(s, { id: null, bookingId: "b1", title: "Opening loop", link: "https://example.com/opening-loop", operatorId: "creative-lead", fallback: "Still image with the FoN pattern" }));
  return s;
}
export const SAMPLE_ARTISTS: Artists = sample();
