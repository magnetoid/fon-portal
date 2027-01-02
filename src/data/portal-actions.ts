/**
 * Everything somebody outside can do in their portal, by name. Each is one rule that the staff screens use as well.
 * portal-desk.ts runs them on the samples in this browser. For a real person the server runs them, in lib/outside.ts,
 * after `mine` has looked in what `portalView` shows them: nobody can answer what they do not see.
 */
import { answerApproval, respond, type Artists, type Terms } from "./artists";
import { flagBlock, say, submit, type Act, type Case, type Result } from "./cases";
import { amount, LONG, list, maybe, maybeDay, oneOf, orNull, shape, text, whole, yes, type Check } from "./checks";
import { answerProof, type Commercial } from "./commercial";
import { answerOffer, book, enterHours, moveTo, write, type Hiring, type HoursInput } from "./hiring";
import { applyAgain, confirmRead, type Draft, type Portal, type PortalView, type Sources } from "./portal";
import { addVendorDocument, answerOrder, ask, FIXES, proposeFix, sendQuote, type Fix, type Purchasing, type QuoteInput } from "./purchases";

type Both = { hiring: Hiring; cases: Case[] };
type Applied = { hiring: Hiring; portal: Portal };
/** What an action works on, and what it gives back. */
type Work = {
  case: [Case, Result]; both: [Both, Both | string]; hiring: [Both, Hiring | string]; artists: [Artists, Artists | string];
  purchasing: [Purchasing, Purchasing | string]; commercial: [Commercial, Commercial | string]; portal: [Sources, Portal | string]; applied: [Sources, Applied | string];
};
type On = keyof Work;
export type Action<X = never> = { on: On; check: Check; mine: (v: PortalView, x: X) => boolean; run: (now: never, target: string, x: X, act: Act, today: string) => unknown };
const action = <W extends On, X extends object>(on: W, fields: { [K in keyof Required<X>]: Check }, mine: (v: PortalView, x: X) => boolean, run: (now: Work[W][0], target: string, x: X, act: Act, today: string) => Work[W][1]) => ({ on, check: shape(fields), mine, run });

const id = text(120), said = text(20_000);
const items = (v: PortalView) => v.work?.items.filter((i) => i.side === "them") ?? [];
const orders = (v: PortalView) => v.supplier?.list.flatMap((p) => p.seen.orders) ?? [];
const asked = (v: PortalView, purchaseId: string) => !!v.supplier?.list.some((p) => p.id === purchaseId);

export const ACTIONS = {
  /* ---------- A case: Local Hero, partner, crew and everybody with papers ---------- */
  send: action<"case", { itemId: string; seen: number; text: string; link: string }>("case", { itemId: id, seen: whole, text: said, link: text(2000) }, (v, x) => items(v).some((i) => i.id === x.itemId),
    (c, _, x, act) => submit(c, x.itemId, x.seen, { text: x.text, link: x.link }, act)),
  say: action<"case", { text: string }>("case", { text: said }, (v) => !!v.work?.talks, (c, _, x, act) => say(c, "messages", x.text, act)),
  stuck: action<"case", { itemId: string; text: string }>("case", { itemId: id, text: said }, (v, x) => items(v).some((i) => i.id === x.itemId), (c, _, x, act) => flagBlock(c, x.itemId, x.text, act)),

  /* ---------- Candidate and crew ---------- */
  offer: action<"both", { n: number; kind: "accepted" | "declined" | "change"; change: string }>("both", { n: whole, kind: oneOf(["accepted", "declined", "change"]), change: said }, (v) => !!v.candidate?.seen.offer,
    (s, app, x, act) => answerOffer(s.hiring, s.cases, app, x.n, x.kind, x.change, act)),
  book: action<"hiring", { slotId: string }>("hiring", { slotId: id }, (v, x) => !!v.candidate?.seen.times.some((t) => t.id === x.slotId), (s, app, x, act) => book(s.hiring, app, x.slotId, act)),
  write: action<"hiring", { text: string }>("hiring", { text: said }, (v) => !!v.candidate?.seen.mayWrite, (s, app, x, act) => write(s.hiring, app, x.text, act)),
  withdraw: action<"hiring", object>("hiring", {}, (v) => !!v.candidate?.seen.canWithdraw, (s, app, _, act) => moveTo(s.hiring, app, "withdrawn", act)),
  hours: action<"hiring", HoursInput & { shiftId: string }>("hiring", { shiftId: id, start: text(20), end: text(20), pause: amount, expenses: amount, receipt: text(2000), note: said }, (v, x) => !!v.candidate?.shifts.some((s) => s.id === x.shiftId && s.begun),
    (s, _, { shiftId, ...x }, act) => enterHours(s.hiring, s.cases, shiftId, x, act)),
  apply: action<"applied", { draft: Draft }>("applied", { draft: shape({ contactId: id, vacancyId: id, phone: text(100), availability: said, experience: said, portfolio: text(2000), cv: maybe(text(2000)), answers: list(said, 50) }) }, (v, x) => !!v.candidate?.jobs.some((j) => j.id === x.draft.vacancyId),
    (d, access, x, act, today) => applyAgain(d, access, x.draft, today, act)),

  /* ---------- Supplier ---------- */
  paper: action<"purchasing", { title: string; link: string; until: string | null }>("purchasing", { title: text(300), link: text(2000), until: maybeDay }, (v) => !!v.supplier, (s, vendor, x) => addVendorDocument(s, vendor, x)),
  quote: action<"purchasing", { purchaseId: string; seen: number; quote: QuoteInput }>("purchasing", { purchaseId: id, seen: whole, quote: shape({
    currency: text(10), freight: (x) => x === "included" || amount(x), taxIncluded: yes, taxRate: amount, leadDays: orNull(amount), validUntil: maybeDay, terms: said, note: said, link: text(2000), lines: list(shape({ lineId: id, quantity: amount, price: amount }), 500),
  }) }, (v, x) => asked(v, x.purchaseId), (s, vendor, x, act, today) => (x.quote.validUntil && x.quote.validUntil < today ? "Pick a day that has not passed." : sendQuote(s, x.purchaseId, vendor, x.seen, x.quote, act))),
  ask: action<"purchasing", { purchaseId: string; text: string }>("purchasing", { purchaseId: id, text: said }, (v, x) => asked(v, x.purchaseId), (s, vendor, x, act) => ask(s, x.purchaseId, vendor, x.text, act)),
  order: action<"purchasing", { orderId: string; n: number; kind: "accepted" | "exception"; note: string }>("purchasing", { orderId: id, n: whole, kind: oneOf(["accepted", "exception"]), note: said }, (v, x) => orders(v).some((o) => o.id === x.orderId),
    (s, _, x, act) => answerOrder(s, x.orderId, x.n, x.kind, x.note, act)),
  fix: action<"purchasing", { orderId: string; problemId: string; kind: Fix; note: string }>("purchasing", { orderId: id, problemId: id, kind: oneOf(FIXES.map((f) => f.id)), note: said }, (v, x) => orders(v).some((o) => o.id === x.orderId && o.problems.some((p) => p.id === x.problemId)),
    (s, _, x, act) => proposeFix(s, x.orderId, x.problemId, x.kind, x.note, act)),

  /* ---------- Artist or agent, and sponsor ---------- */
  respond: action<"artists", { n: number; kind: "accepted" | "declined" | "counter"; change: Partial<Pick<Terms, "fee" | "deposit" | "billing" | "travel">>; comment: string; signer?: { name: string; role: string } }>("artists", {
    n: whole, kind: oneOf(["accepted", "declined", "counter"]), change: shape({ fee: maybe(orNull(amount)), deposit: maybe(amount), billing: maybe(said), travel: maybe(said) }), comment: said, signer: maybe(shape({ name: text(300), role: text(300) })),
  }, (v, x) => !!v.artist?.offer && (x.kind !== "accepted" || !!x.signer), (s, booking, x, act, today) => respond(s, booking, x.n, x.kind, x.change, x.comment, today, act, x.signer)),
  approve: action<"artists", { approvalId: string; n: number; kind: "approved" | "changes"; note: string }>("artists", { approvalId: id, n: whole, kind: oneOf(["approved", "changes"]), note: said }, (v, x) => !!v.artist?.approvals.some((a) => a.id === x.approvalId),
    (s, _, x) => answerApproval(s, x.approvalId, x.n, x.kind, x.note)),
  proof: action<"commercial", { benefitId: string; n: number; kind: "accepted" | "changes"; note: string }>("commercial", { benefitId: id, n: whole, kind: oneOf(["accepted", "changes"]), note: said }, (v, x) => !!v.sponsor?.benefits.some((b) => b.id === x.benefitId && b.proofs.length > 0),
    (s, deal, x, act) => answerProof(s, deal, x.benefitId, x.n, x.kind, x.note, act)),

  /* ---------- Everybody ---------- */
  read: action<"portal", { key: string }>("portal", { key: text(300) }, () => true, (d, access, x, act) => confirmRead(d, access, x.key, act)),
};
export type ActionName = keyof typeof ACTIONS;
export type InputOf<N extends ActionName> = Parameters<(typeof ACTIONS)[N]["mine"]>[1];
export const isAction = (x: unknown): x is ActionName => typeof x === "string" && Object.hasOwn(ACTIONS, x);

/** The record an action is about. It comes from what this person sees, never from what their browser says. */
export function targetOf(v: PortalView, name: ActionName): string {
  const on = ACTIONS[name].on;
  return (on === "case" ? v.work?.id : on === "both" || on === "hiring" ? v.candidate?.id : on === "purchasing" ? v.supplier?.vendorId : on === "artists" ? v.artist?.id : on === "commercial" ? v.sponsor?.id : v.id) ?? "";
}
/** A finished piece of work is only read. Whoever is still in may apply for something else. */
export const mayDo = (v: PortalView, name: ActionName, x: never) => (!v.closed || name === "apply") && !!targetOf(v, name) && ACTIONS[name].mine(v, x);

/** "" when it is done, or why not. Now, or after the server has answered. */
export type Answer = string | Promise<string>;
export type Do = <N extends ActionName>(name: N, target: string, input: InputOf<N>) => Answer;
export const after = (answer: Answer, then: (problem: string) => void) => { if (typeof answer === "string") then(answer); else void answer.then(then); };
