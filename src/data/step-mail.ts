/**
 * Lifecycle emails for steps in cases and hiring: which rule belongs to a step, and whether a message still makes sense.
 * A step enters the outbox once. Nothing is sent.
 */
import { CASE_TYPES, PARTY, type Case, type HistoryEntry } from "./cases";
import { candidateOf, vacancyOf, type Application, type Hiring } from "./hiring";
import { fillIn, type Defaults, type EmailRule, type Message } from "./settings";
import { personName } from "./work";

/** The step a message is about. `step` is the length of the history when it was written. */
export type About = { kind: "case" | "application"; id: string; step: number; item: string };
type Doing = "sent" | "accepted" | "returned" | "message" | "closed" | "moved";
const SAID: [RegExp, Doing][] = [[/^Sent “/, "sent"], [/^Accepted “/, "accepted"], [/^Asked for changes to “/, "returned"], [/^Reopened “/, "returned"], [/^Sent a message$/, "message"], [/^Closed the case/, "closed"], [/^Moved to /, "moved"]];
const itemIn = (text: string) => /“(.+?)”/.exec(text)?.[1] ?? "";

/** For each kind of case: what happened, to which item (its place in the list, or every other item), and the rule. */
const RULES: Record<string, Partial<Record<Doing, Record<number, string> & { other?: string }>>> = {
  crew: { sent: { 1: "Offer ready", 3: "Agreement reviewed / signed", 5: "First shift confirmed", other: "Worker intake submitted" }, accepted: { other: "Worker profile decision" }, returned: { other: "Worker profile decision" }, closed: { other: "Onboarding checklist completed" } },
  vendor: { sent: { 1: "Quote requested", 2: "Quote received", 4: "Purchase order issued", 6: "Shipment status updated", 7: "Supplier invoice recorded" }, accepted: { 2: "Quote approved", 6: "Receipt recorded" }, returned: { other: "Quote or order feedback released" }, closed: { other: "Order closed or reconciled" } },
  artist: { sent: { 1: "Artist offer issued", 2: "Artist offer acknowledged", 9: "Itinerary issued", other: "Advance section submitted" }, accepted: { 2: "", other: "Advance section approved" }, returned: { 2: "", other: "Advance section returned" } },
  partner: { sent: { 1: "Partner work released", 2: "Scope accepted", other: "Partner submission received" }, accepted: { other: "Partner work approved" }, returned: { other: "Partner changes requested" } },
  "local-hero": { sent: { 1: "Local Hero assignment released", other: "Local Hero submission received" }, accepted: { other: "Local Hero work approved" }, returned: { other: "Local Hero changes requested" }, message: { other: "Local Hero response received" } },
  sponsor: { sent: { 2: "Deal confirmed", 5: "Proof access prepared", 6: "Sponsor proof feedback received" }, returned: { 6: "Sponsor feedback response released" } },
};
const HIRING: [RegExp, string][] = [[/^Applied for /, "Application received"], [/^(Booked an|Moved the) interview$/, "Interview scheduled"], [/^Made offer version/, "Offer ready"], [/^Asked to change offer/, "Offer change requested"], [/^Accepted offer/, "Offer accepted"]];

/** The rule for a step, or an empty text when no email belongs to it. It must address the same side as the step. */
export function caseRule(c: Case, e: HistoryEntry): string {
  const doing = SAID.find(([say]) => say.test(e.text))?.[1];
  const rules = doing && RULES[c.typeId]?.[doing];
  if (!rules) return "";
  const title = itemIn(e.text);
  const place = CASE_TYPES.find((t) => t.id === c.typeId)!.items.findIndex(([name]) => name === title) + 1;
  return (place ? rules[place] : undefined) ?? rules.other ?? "";
}
export const hiringRule = (e: HistoryEntry) => HIRING.find(([say]) => say.test(e.text))?.[1] ?? "";

type Post = { defaults: Defaults; rules: EmailRule[]; messages: Message[]; episode: (scope: string) => string };
type Step = { about: About; entry: HistoryEntry; ruleId: string; record: string; scope: string; them: string; us: string };
/** New messages for steps. A rule that is off, and a step that already has its message, add nothing. */
function messagesFor(steps: Step[], p: Post): Message[] {
  if (!p.defaults.queue) return [];
  return steps.flatMap(({ about, entry, ruleId, record, scope, them, us }) => {
    const rule = p.rules.find((r) => r.id === ruleId);
    const key = `${about.kind} ${about.id} ${entry.id} ${entry.at}`;
    if (!rule?.enabled || (rule.recipient === "external") !== (entry.notify === "them") || p.messages.some((m) => m.key === key)) return [];
    const to = rule.recipient === "external" ? them : us;
    const values = { recipient: to || "there", trigger: rule.trigger, record, episode: p.episode(scope), organisation: p.defaults.organisation };
    const due = Date.parse(entry.at) + (rule.delay ?? p.defaults.delay) * 60_000;
    const first: Message = { id: crypto.randomUUID(), ruleId, ruleVersion: rule.version, key, about, to, side: rule.recipient, subject: fillIn(rule.subject, values), body: fillIn(rule.body, values), sender: p.defaults.sender, dueAt: new Date(due).toISOString(), outcome: null, reason: "" };
    return rule.followUp ? [first, { ...first, id: crypto.randomUUID(), reminder: true, subject: `Reminder: ${first.subject}`, dueAt: new Date(due + rule.followUp * 60_000).toISOString() }] : [first];
  });
}
const fresh = (before: HistoryEntry[] | undefined, now: HistoryEntry[]) => now.map((entry, i) => ({ entry, step: i + 1 })).slice(before?.length ?? 0).filter((x) => x.entry.notify);

export function caseMessages(before: Case[], now: Case[], p: Post): Message[] {
  return messagesFor(now.filter((c) => !before.includes(c)).flatMap((c) => fresh(before.find((b) => b.id === c.id)?.history, c.history).map(({ entry, step }): Step => {
    const item = itemIn(entry.text);
    return { about: { kind: "case", id: c.id, step, item }, entry, ruleId: caseRule(c, entry), record: `${c.code} ${c.party}`, scope: c.scope, them: c.contact && `${c.party} (${c.contact})`, us: personName(c.items.find((i) => i.title === item)?.ownerId ?? c.ownerId) };
  })), p);
}
export function hiringMessages(before: Hiring, now: Hiring, p: Post): Message[] {
  return messagesFor(now.applications.filter((a) => !before.applications.includes(a)).flatMap((a) => fresh(before.applications.find((b) => b.id === a.id)?.history, a.history).map(({ entry, step }): Step => {
    const v = vacancyOf(now, a), person = candidateOf(now, a);
    return { about: { kind: "application", id: a.id, step, item: "" }, entry, ruleId: hiringRule(entry), record: `${a.code} ${v.title}`, scope: v.scope, them: person.email && `${person.name} (${person.email})`, us: personName(v.ownerId) };
  })), p);
}

/** Why a message about a step cannot or should not go out now. Checked against the record of today, not of the day it was written. */
export function stepProblem(m: Message, cases: Case[], applications: Application[]): Pick<Message, "outcome" | "reason"> | null {
  if (!m.about) return null;
  const { kind, id, step, item } = m.about;
  const skip = (reason: string) => ({ outcome: "Skipped" as const, reason });
  const record = kind === "case" ? cases.find((c) => c.id === id) : applications.find((a) => a.id === id);
  if (!record) return skip("The record does not exist any more");
  const later: HistoryEntry[] = record.history.slice(step);
  // A second attempt and a reminder only make sense while nothing newer happened.
  if (m.reminder || m.tries?.length) {
    if (item && later.some((e) => itemIn(e.text) === item)) return skip("A newer step replaced this one");
    if (m.reminder && later.some((e) => (e.by === PARTY) === (m.side === "external"))) return skip("They already answered");
    if (kind === "case" && (record as Case).outcome && !record.history[step - 1]?.text.startsWith("Closed the case")) return skip("The case is closed");
    if (kind === "application" && ["declined", "withdrawn"].includes((record as Application).stage)) return skip("The application is closed");
  }
  return m.to || (kind === "case" && (record as Case).contact) ? null : { outcome: "Blocked", reason: "The record has no contact outside FoN" };
}
/** Puts a blocked message back, with the sender of today. What happened before stays on it. */
export const tryAgain = (m: Message, sender: string, now: string, contact: string): Message =>
  (m.outcome !== "Blocked" ? m : { ...m, sender, to: m.to || contact, dueAt: now, outcome: null, reason: "", tries: [...(m.tries ?? []), { at: m.checkedAt ?? m.dueAt, reason: m.reason }] });
