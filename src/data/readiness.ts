/** What has to be proven before a gate opens. A reviewed document clears its requirement, a sent one does not. */
import type { Act } from "./cases";
import { isSignedIn, ownerOr } from "./me";
import { nextId, swap, type Production, type R } from "./production";
import { addDays, personName, safeLink, type Scope } from "./work";

export const GATES = [{ id: "build", label: "Build may start" }, { id: "doors", label: "Doors may open" }, { id: "show", label: "Show may start" }, { id: "close", label: "Event is closed" }] as const;
export type Gate = (typeof GATES)[number]["id"];
export const gateLabel = (id: Gate) => GATES.find((g) => g.id === id)!.label;
export type Evidence = { n: number; link: string; until: string | null; by: string; at: string; review: null | { ok: boolean; note: string; by: string; at: string } };
export type Requirement = {
  id: string; scope: Scope; title: string; gate: Gate; place: string; ownerId: string; reviewerId: string; due: string | null;
  /** The last day the document has to be valid, usually the end of load-out. */
  needed: string | null;
  evidence: Evidence[]; waived: { reason: string; by: string; at: string } | null;
  /** What happens on the night when this never arrives. */
  without?: string;
};
export type Deadline = { /** Only in shared ones: one for each event and opening. */ id?: string; removed?: Act; scope: Scope; gate: Gate; by: string; ownerId: string };
export type Decision = { id: string; scope: Scope; gate: Gate; go: boolean; note: string; by: string; at: string };

export type State = "missing" | "submitted" | "returned" | "reviewed" | "expired" | "waived";
export const STATE_LABEL: Record<State, string> = { missing: "Missing", submitted: "Waiting for review", returned: "Changes asked", reviewed: "Reviewed", expired: "Expired", waived: "Not needed" };
/** Too short counts as expired: it would not cover the event. */
const valid = (r: Requirement, e: Evidence, today: string) => !e.until || (e.until >= today && (!r.needed || e.until >= r.needed));
const accepted = (r: Requirement) => r.evidence.findLast((e) => e.review?.ok);
/** A replacement that waits for review does not remove the earlier document while that one is still valid. */
export const cleared = (r: Requirement, today: string) => { const e = accepted(r); return !!r.waived || (!!e && valid(r, e, today)); };
export function stateOf(r: Requirement, today: string): State {
  if (r.waived) return "waived";
  const last = r.evidence.at(-1);
  if (!last) return "missing";
  if (!last.review) return "submitted";
  if (!last.review.ok) return "returned";
  return valid(r, last, today) ? "reviewed" : "expired";
}
/** Ends within 30 days, and nothing newer was sent. */
export const endsSoon = (r: Requirement, today: string) => { const e = r.evidence.at(-1); return stateOf(r, today) === "reviewed" && !!today && !!e?.until && e.until <= addDays(today, 30); };

export const emptyRequirement = (scope: Scope): Requirement => ({ id: "", scope, title: "", gate: "doors", place: "", ownerId: ownerOr("production-lead"), reviewerId: ownerOr("production-lead"), due: null, needed: null, evidence: [], waived: null });
export function saveRequirement(s: Production, input: Requirement): R {
  if (!input.title.trim()) return "Enter what has to be proven.";
  const old = s.requirements.find((r) => r.id === input.id);
  // Evidence and waivers change only through their own steps.
  const next = { ...input, title: input.title.trim(), place: input.place.trim(), ...(input.without === undefined ? {} : { without: input.without.trim() }), id: input.id || nextId("q", s.requirements), evidence: old?.evidence ?? [], waived: old?.waived ?? null };
  const twin = s.requirements.find((r) => r.id !== next.id && r.scope === next.scope && r.gate === next.gate && r.title.toLowerCase() === next.title.toLowerCase() && r.place.toLowerCase() === next.place.toLowerCase());
  return twin ? "This requirement is already on the list." : { ...s, requirements: swap(s.requirements, next) };
}
const USUAL: [string, Gate, string, string][] = [
  ["Venue agreement", "build", "commercial-lead", "production-lead"], ["Public liability insurance", "build", "finance-lead", "production-lead"], ["Stage build and load plan", "build", "production-lead", "production-lead"],
  ["Power and electrical certificate", "doors", "production-lead", "production-lead"], ["Fire and evacuation plan", "doors", "production-lead", "production-lead"], ["Event permit", "doors", "production-lead", "commercial-lead"],
  ["First aid and security plan", "doors", "production-lead", "people-lead"], ["Accessible routes checked", "doors", "production-lead", "people-lead"], ["Sound limit agreed", "show", "production-lead", "production-lead"],
  ["Venue handed back", "close", "production-lead", "commercial-lead"], ["Rented equipment returned", "close", "production-lead", "finance-lead"], ["Crew hours approved", "close", "people-lead", "finance-lead"],
];
/** Adds what is not on the list yet. FoN has to add local rules itself. */
export function addUsual(s: Production, scope: Scope): R {
  const next = USUAL.reduce<Production>((all, [title, gate, ownerId, reviewerId]) => {
    if (all.requirements.some((r) => r.scope === scope && r.gate === gate && r.title === title)) return all;
    const r = saveRequirement(all, { ...emptyRequirement(scope), title, gate, ownerId: ownerOr(ownerId), reviewerId: ownerOr(reviewerId) }); return typeof r === "string" ? all : r;
  }, s);
  return next === s ? "The usual requirements are already on the list." : next;
}
const get = (s: Production, id: string) => s.requirements.find((r) => r.id === id)!;
const put = (s: Production, r: Requirement): Production => ({ ...s, requirements: swap(s.requirements, r) });
export function sendEvidence(s: Production, id: string, seen: number, input: { link: string; until: string | null }, act: Act): R {
  const r = get(s, id);
  const link = safeLink(input.link);
  if (r.waived) return "This is marked as not needed. Bring it back first.";
  if (r.evidence.length !== seen) return `Version ${r.evidence.length} was already sent.`;
  if (!link) return "Paste a full link that starts with https://";
  return put(s, { ...r, evidence: [...r.evidence, { n: seen + 1, link, until: input.until, ...act, review: null }] });
}
export function reviewEvidence(s: Production, id: string, n: number, ok: boolean, note: string, today: string, act: Act): R {
  const r = get(s, id);
  const last = r.evidence.at(-1);
  if (!last || last.n !== n) return "A newer version was sent. Read that one.";
  if (last.review) return "This version was already reviewed.";
  if (!ok && !note.trim()) return "Say what should change.";
  if (ok && !valid(r, last, today)) return "It ends too early for this event. Ask for a new one.";
  return put(s, { ...r, evidence: r.evidence.with(-1, { ...last, review: { ok, note: note.trim(), ...act } }) });
}
export function waive(s: Production, id: string, reason: string, act: Act): R {
  if (!reason.trim()) return "Say why it is not needed.";
  return put(s, { ...get(s, id), waived: { reason: reason.trim(), ...act } });
}
export const unwaive = (s: Production, id: string): Production => put(s, { ...get(s, id), waived: null });

export const forGate = (s: Production, scope: Scope, gate: Gate) => s.requirements.filter((r) => r.scope === scope && r.gate === gate);
export function decideGate(s: Production, scope: Scope, gate: Gate, go: boolean, note: string, today: string, act: Act): R {
  const list = forGate(s, scope, gate);
  const open = list.filter((r) => !cleared(r, today));
  if (go && !list.length) return "Add what has to be proven first.";
  if (go && open.length) return `Still open: ${open.map((r) => r.title).join(", ")}.`;
  if (!go && !note.trim()) return "Say why not.";
  return { ...s, decisions: [...s.decisions, { id: nextId("g", s.decisions), scope, gate, go, note: note.trim(), ...act }] };
}
export const deadlineOf = (s: Production, scope: Scope, gate: Gate) => s.deadlines?.find((d) => d.scope === scope && d.gate === gate);
export function saveDeadline(s: Production, input: Deadline): R {
  const rest = (s.deadlines ?? []).filter((d) => !(d.scope === input.scope && d.gate === input.gate));
  if (!input.by) return { ...s, deadlines: rest };
  return input.ownerId ? { ...s, deadlines: [...rest, isSignedIn() ? { ...input, id: `d-${input.gate}-${input.scope}` } : input] } : "Choose who decides.";
}
/** `stale`: something stopped being cleared after the yes, so the yes no longer counts. */
export function gateState(s: Production, scope: Scope, gate: Gate, today: string) {
  const list = forGate(s, scope, gate);
  const open = list.filter((r) => !cleared(r, today));
  const last = s.decisions.findLast((d) => d.scope === scope && d.gate === gate);
  return { total: list.length, open, last, stale: !!last?.go && open.length > 0 };
}

const decisionSteps = (s: Production, today: string) => (s.deadlines ?? []).flatMap((d) => {
  const { last, stale, open } = gateState(s, d.scope, d.gate, today);
  if (!today || d.by > addDays(today, 7) || (last?.go && !stale)) return [];
  return [{ id: `${d.scope} ${d.gate} decide`, text: "Decide on an opening", title: `${gateLabel(d.gate)}${open.length ? `, ${open.length} still open` : ""}`, scope: d.scope, ownerId: d.ownerId, href: `/readiness?gate=${d.gate}&episode=${d.scope}`, fn: "Readiness & documents" }];
});
export const readinessSteps = (s: Production, today: string) => [...decisionSteps(s, today), ...s.requirements.flatMap((r) => {
  const state = stateOf(r, today);
  const step = (text: string, ownerId: string) => [{ id: `${r.id} ${text}`, text, title: r.title, scope: r.scope, ownerId, href: `/readiness?requirement=${r.id}`, fn: "Readiness & documents" }];
  if (state === "submitted") return step("Review a document", r.reviewerId);
  if (state === "returned") return step("Send a corrected document", r.ownerId);
  if (state === "expired" || endsSoon(r, today)) return step("Renew a document", r.ownerId);
  // A missing document asks for attention two weeks before it is due.
  return state === "missing" && r.due && today && r.due <= addDays(today, 14) ? step("Send a document", r.ownerId) : [];
})];
export const reviewText = (e: Evidence) => (e.review ? `${e.review.ok ? "Accepted" : "Returned"} by ${personName(e.review.by)}${e.review.note ? `: ${e.review.note}` : ""}` : "Waiting for review");
