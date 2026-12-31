/**
 * The audience: one person with several addresses, what they agreed to, what they bought and what may be sent to them.
 * Permissions live in the consent records of Forms. Orders live in Finance. This file joins them and never copies them.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import type { Act } from "./cases";
import { CHANNELS, channelLabel, lastRecord, mayReceive, type Channel, type Consent, type Contact } from "./consent";
import type { Order } from "./credit";
import { momentOf } from "./hiring";
import { nextPart, same, swap } from "./marketing";
import { ownerOr } from "./me";
import { nextId } from "./numbering";
import { addDays, formatDate, safeLink, type Scope } from "./work";

export type SendChannel = Exclude<Channel, "photo">;
export const SEND_CHANNELS = CHANNELS.filter((c) => c.id !== "photo") as { id: SendChannel; label: string; needs: string }[];
export type Profile = { id: string; name: string; market: string };
/** The buyer of an order. The names on the tickets are other people, and they agreed to nothing here. */
export type Purchase = { id: string; scope: Scope; order: string; contactId: string; holders: string; proof: string; removed: string } & Act;
export type Merge = { id: string; keep: string; other: string; proof: string; undone: null | (Act & { reason: string }) } & Act;
export type Block = { id: string; contactId: string; channel: SendChannel; reason: string; lifted: null | Act } & Act;
export type Pause = { id: string; contactId: string; scope: Scope; until: string | null; reason: string } & Act;
/** `scope` "company" can be used in every event. Empty rules let everybody in. */
export type Segment = { id: string; scope: Scope; name: string; interest: Scope; bought: "" | "none" | "first" | "again" | "event"; event: Scope; market: string; quietDays: number | null };
export type Message = {
  id: string; scope: Scope; campaignId: string; name: string; purpose: "promo" | "service"; channel: SendChannel; segmentId: string; subject: string; text: string; link: string; skipBuyers: boolean; ownerId: string; when: string | null; /** WhatsApp approved this exact text. */ template: boolean;
  /** Each change after a test or a review is a new version, which has to be tested and reviewed again. */
  n: number; tested: null | Act; review: "" | "asked" | "approved" | "changes"; note: string; reviewed: null | Act; stopped: string;
};
/** One line for each person, so the same message can never go to one person twice. */
export type Run = { id: string; messageId: string; n: number; scope: Scope; purpose: Message["purpose"]; channel: SendChannel; given: { personId: string; contactId: string }[]; held: { personId: string; reason: string }[]; /** What the sender reported later. Nothing means that the report did not say. */ results?: RunResults & Act } & Act;
export type Step = { id: string; wait: number; channel: SendChannel; only: "all" | "others" | "buyers"; text: string; template: boolean; fallback: "" | SendChannel };
export type JourneyVersion = { n: number; entry: string; segmentId: string; goal: string; steps: Step[]; exitOnPurchase: boolean; again: boolean; limit: number; quietFrom: number; quietTo: number; approved: null | Act } & Act;
export type Journey = { id: string; scope: Scope; name: string; ownerId: string; versions: JourneyVersion[]; off: boolean };
export type Audience = { profiles: Profile[]; purchases: Purchase[]; merges: Merge[]; blocks: Block[]; pauses: Pause[]; segments: Segment[]; messages: Message[]; runs: Run[]; journeys: Journey[] };
export const EMPTY_AUDIENCE: Audience = { profiles: [], purchases: [], merges: [], blocks: [], pauses: [], segments: [], messages: [], runs: [], journeys: [] };
export type R = Audience | string;
/** Orders of every event, with the event they belong to. */
export type Orders = (Order & { scope: Scope })[];

/* ---------- People ---------- */

const rootOf = (s: Audience, id: string): string => { const m = s.merges.find((x) => !x.undone && x.other === id); return m ? rootOf(s, m.keep) : id; };
export type Person = { id: string; name: string; market: string; contacts: Contact[]; interests: { scope: Scope; source: string; at: string }[]; orders: (Purchase & { valid: boolean; date: string })[]; lastAt: string };
/** Each address keeps its own permissions, also when two addresses belong to one person. */
export function peopleOf(s: Audience, c: Consent, orders: Orders): Person[] {
  const groups = new Map<string, Contact[]>();
  for (const x of c.contacts) { const id = rootOf(s, x.id); groups.set(id, [...(groups.get(id) ?? []), x]); }
  return [...groups].map(([id, contacts]) => {
    const all = contacts.toSorted((a, b) => Number(b.id === id) - Number(a.id === id));
    const word = (k: "name" | "market") => all.map((x) => s.profiles.find((p) => p.id === x.id)?.[k]).find(Boolean) ?? "";
    const mine = s.purchases.filter((p) => !p.removed && contacts.some((x) => x.id === p.contactId)).map((p) => { const o = orders.find((y) => y.scope === p.scope && y.ref === p.order); return { ...p, valid: !!o && o.tickets > 0, date: o?.date ?? "" }; });
    const interests = all.flatMap((x) => x.interests);
    return { id, name: word("name"), market: word("market") || (all.find((x) => x.market)?.market ?? ""), contacts: all, interests, orders: mine, lastAt: [...interests.map((i) => i.at), ...all.flatMap((x) => x.records.map((r) => r.at)), ...mine.map((o) => o.date)].toSorted().at(-1) ?? "" };
  });
}
/** Someone who asked for all our news is interested in every event. */
export const wants = (p: Person, scope: Scope) => p.interests.some((i) => i.scope === scope || i.scope === "company");
/** What a guest sees as their name on this screen. */
export const personLabel = (p: Person) => p.name || p.contacts[0].email;
export const boughtFor = (p: Person, scope: Scope) => p.orders.some((o) => o.valid && o.scope === scope);
export const validOrders = (p: Person) => p.orders.filter((o) => o.valid);
export const saveProfile = (s: Audience, input: Profile): Audience => ({ ...s, profiles: swap(s.profiles, { ...input, name: input.name.trim(), market: input.market.trim() }) });
export function linkOrder(s: Audience, orders: Orders, input: Pick<Purchase, "scope" | "order" | "contactId" | "holders" | "proof">, act: Act): R {
  if (!orders.some((o) => o.scope === input.scope && o.ref === input.order)) return "Choose an order of this event.";
  const taken = s.purchases.find((p) => !p.removed && p.scope === input.scope && p.order === input.order);
  if (taken) return "This order already has a buyer.";
  if (!input.proof.trim()) return "Write how you know this. The same email address alone is not enough.";
  return { ...s, purchases: [...s.purchases, { ...input, proof: input.proof.trim(), holders: input.holders.trim(), id: nextId("o", s.purchases), removed: "", ...act }] };
}
export function unlinkOrder(s: Audience, id: string, reason: string): R {
  return reason.trim() ? { ...s, purchases: s.purchases.map((p) => (p.id === id ? { ...p, removed: reason.trim() } : p)) } : "Write why.";
}
/** Records that may belong to one person. A person decides, nothing is joined by itself. */
export function maybeSame(s: Audience, people: Person[]): [Person, Person, string][] {
  const out: [Person, Person, string][] = [];
  people.forEach((a, i) => people.slice(i + 1).forEach((b) => {
    if (s.merges.some((m) => m.undone && [m.keep, m.other].includes(a.id) && [m.keep, m.other].includes(b.id))) return;
    const phone = a.contacts.some((x) => x.phone && b.contacts.some((y) => y.phone === x.phone));
    if (phone || (a.name && same(a.name, b.name))) out.push([a, b, phone ? "Same phone number" : "Same name"]);
  }));
  return out;
}
export function merge(s: Audience, keep: string, other: string, proof: string, act: Act): R {
  if (rootOf(s, keep) === rootOf(s, other)) return "These are already one person.";
  if (!proof.trim()) return "Write how you know that this is one person.";
  return { ...s, merges: [...s.merges, { id: nextId("j", s.merges), keep: rootOf(s, keep), other: rootOf(s, other), proof: proof.trim(), undone: null, ...act }] };
}
export function undoMerge(s: Audience, id: string, reason: string, act: Act): R {
  return reason.trim() ? { ...s, merges: s.merges.map((m) => (m.id === id ? { ...m, undone: { reason: reason.trim(), ...act } } : m)) } : "Write why.";
}
export function blockAddress(s: Audience, contactId: string, channel: SendChannel, reason: string, act: Act): R {
  if (!reason.trim()) return "Write what came back.";
  return blockOf(s, contactId, channel) ? "This address is already marked." : { ...s, blocks: [...s.blocks, { id: nextId("b", s.blocks), contactId, channel, reason: reason.trim(), lifted: null, ...act }] };
}
export const blockOf = (s: Audience, contactId: string, channel: SendChannel) => s.blocks.find((b) => b.contactId === contactId && b.channel === channel && !b.lifted);
export const liftBlock = (s: Audience, id: string, act: Act): Audience => ({ ...s, blocks: s.blocks.map((b) => (b.id === id ? { ...b, lifted: act } : b)) });
export function addPause(s: Audience, input: Pick<Pause, "contactId" | "scope" | "until" | "reason">, today: string, act: Act): R {
  if (!input.reason.trim()) return "Write why.";
  if (input.until && input.until < today) return "Choose a day that has not passed.";
  return { ...s, pauses: [...s.pauses, { ...input, reason: input.reason.trim(), id: nextId("h", s.pauses), ...act }] };
}
export const endPause = (s: Audience, id: string): Audience => ({ ...s, pauses: s.pauses.filter((p) => p.id !== id) });
export const pauseOf = (s: Audience, p: Person, scope: Scope, today: string) => s.pauses.find((x) => p.contacts.some((c) => c.id === x.contactId) && (x.scope === "company" || x.scope === scope) && (!x.until || x.until >= today));

/* ---------- Who may get what ---------- */

export const FREQUENCY = 2;
/** The one question every send has to ask, at the moment of sending. Empty means yes. */
export type Facts = { purpose: Message["purpose"]; channel: SendChannel; address: boolean; permitted: boolean; blocked: string; paused: string; bought: boolean; skipBuyers: boolean; template: boolean; recent: number; limit: number };
export function whyNot(f: Facts): string {
  const name = channelLabel(f.channel);
  if (!f.address) return f.channel === "email" ? "No email address" : "No phone number";
  if (f.blocked) return `The address does not work: ${f.blocked}`;
  // News about a bought ticket is not advertising, but only buyers get it.
  if (f.purpose === "service") return !f.bought ? "Has no ticket for this event" : f.channel === "whatsapp" && !f.template ? "WhatsApp has not approved this text" : "";
  if (!f.permitted) return `No permission for ${name}`;
  if (f.paused) return f.paused;
  if (f.skipBuyers && f.bought) return "Already has a ticket";
  if (f.channel === "whatsapp" && !f.template) return "WhatsApp has not approved this text";
  return f.recent >= f.limit ? `Already got ${f.recent} in the last 7 days` : "";
}
export type Try = Pick<Message, "purpose" | "channel" | "scope" | "skipBuyers"> & { id: string };
export type Target = { person: Person; contactId: string; reason: string };
/** A person gets one message, at the first address that may receive it. */
export function target(s: Audience, p: Person, x: Try, today: string): Target {
  if (s.runs.some((r) => r.messageId === x.id && r.given.some((g) => g.personId === p.id || p.contacts.some((c) => c.id === g.contactId)))) return { person: p, contactId: "", reason: "Already on an earlier list of this message" };
  const pause = pauseOf(s, p, x.scope, today);
  const recent = !today ? 0 : s.runs.filter((r) => r.purpose === "promo" && r.at.slice(0, 10) > addDays(today, -7) && r.given.some((g) => p.contacts.some((c) => c.id === g.contactId))).length;
  // The newest answer of a person counts for all their addresses, so leaving once is enough.
  const answers = p.contacts.flatMap((c) => lastRecord(c, x.channel) ?? []).toSorted((a, b) => a.at.localeCompare(b.at));
  if (x.purpose === "promo" && answers.length && !answers.at(-1)!.granted) return { person: p, contactId: "", reason: `Left ${channelLabel(x.channel)} messages` };
  let reason = "";
  for (const c of p.contacts) {
    const why = whyNot({ purpose: x.purpose, channel: x.channel, address: !!(x.channel === "email" ? c.email : c.phone), permitted: mayReceive(c, x.channel), blocked: blockOf(s, c.id, x.channel)?.reason ?? "", paused: pause ? `Paused${pause.until ? ` until ${formatDate(pause.until)}` : ""}: ${pause.reason}` : "", bought: boughtFor(p, x.scope), skipBuyers: x.skipBuyers, template: true, recent, limit: FREQUENCY });
    if (!why) return { person: p, contactId: c.id, reason: "" };
    reason ||= why;
  }
  return { person: p, contactId: "", reason };
}

/* ---------- Segments ---------- */

export const BOUGHT = [{ id: "none", label: "Never bought" }, { id: "first", label: "Bought once" }, { id: "again", label: "Bought more than once" }, { id: "event", label: "Bought for one event" }];
export const emptySegment = (scope: Scope): Segment => ({ id: "", scope, name: "", interest: "", bought: "", event: "", market: "", quietDays: null });
export function saveSegment(s: Audience, input: Segment): R {
  if (!input.name.trim()) return "Enter a name.";
  if (input.bought === "event" && !input.event) return "Choose the event they bought for.";
  if (input.quietDays !== null && !(Number.isInteger(input.quietDays) && input.quietDays > 0)) return "Enter a whole number of days.";
  if (s.segments.some((x) => x.id !== input.id && x.scope === input.scope && same(x.name, input.name))) return `${input.name.trim()} is already used.`;
  return { ...s, segments: swap(s.segments, { ...input, name: input.name.trim(), market: input.market.trim(), event: input.bought === "event" ? input.event : "", id: input.id || nextId("s", s.segments) }) };
}
export function removeSegment(s: Audience, id: string): R {
  const used = s.messages.find((m) => m.segmentId === id)?.name ?? s.journeys.find((j) => j.versions.some((v) => v.segmentId === id))?.name;
  return used ? `${used} uses this group.` : { ...s, segments: s.segments.filter((x) => x.id !== id) };
}
export function inSegment(x: Segment, p: Person, today: string): boolean {
  const n = validOrders(p).length;
  return (!x.interest || wants(p, x.interest)) && (!x.market || same(x.market, p.market))
    && (!x.bought || (x.bought === "none" ? !n : x.bought === "first" ? n === 1 : x.bought === "again" ? n > 1 : boughtFor(p, x.event)))
    && (!x.quietDays || !today || p.lastAt.slice(0, 10) < addDays(today, -x.quietDays));
}
export const membersOf = (s: Audience, people: Person[], id: string, today: string) => { const x = s.segments.find((y) => y.id === id); return x ? people.filter((p) => inSegment(x, p, today)) : []; };

/* ---------- Messages ---------- */

export const emptyMessage = (scope: Scope, ownerId: string): Message => ({ id: "", scope, campaignId: "", name: "", purpose: "promo", channel: "email", segmentId: "", subject: "", text: "", link: "", skipBuyers: true, ownerId, when: null, template: false, n: 0, tested: null, review: "", note: "", reviewed: null, stopped: "" });
export const FIELDS = ["name", "event", "link"];
export type MessageState = "draft" | "review" | "changes" | "approved" | "given" | "stopped";
export const MESSAGE_STATE: Record<MessageState, [string, string]> = { draft: ["Draft", ""], review: ["Waiting for review", "review"], changes: ["Changes asked", "blocked"], approved: ["Approved", "in-progress"], given: ["Send list made", "done"], stopped: ["Stopped", ""] };
export const messageState = (s: Audience, m: Message): MessageState => (m.stopped ? "stopped" : s.runs.some((r) => r.messageId === m.id) ? "given" : m.review === "approved" ? "approved" : m.review === "asked" ? "review" : m.review === "changes" ? "changes" : "draft");
export function saveMessage(s: Audience, input: Message): R {
  const old = s.messages.find((m) => m.id === input.id);
  if (old && ["given", "stopped"].includes(messageState(s, old))) return "This message is finished. Write a new one.";
  if (!input.name.trim()) return "Enter a name.";
  if (!input.campaignId) return "Choose the campaign.";
  const link = input.link.trim() ? safeLink(input.link) : "";
  if (link === null) return "Paste a full link that starts with https://";
  return { ...s, messages: swap(s.messages, { ...input, id: input.id || nextId("l", s.messages), name: input.name.trim(), link, n: (old?.n ?? 0) + 1, tested: null, review: "", note: "", reviewed: null }) };
}
/** The text as one person would read it. */
export const compose = (m: Pick<Message, "text" | "link" | "purpose">, values: { name: string; event: string }) => {
  const text = m.text.replaceAll(/{{\s*(\w+)\s*}}/g, (all, k: string) => (k === "link" ? m.link : k === "name" ? values.name || "friend" : k === "event" ? values.event : all));
  return `${text}${m.link && !/{{\s*link\s*}}/.test(m.text) ? `\n\n${m.link}` : ""}${m.purpose === "promo" ? "\n\nYou can stop these messages at any time: Unsubscribe" : ""}`;
};
export function messageProblem(s: Audience, m: Message): string {
  if (!s.segments.some((x) => x.id === m.segmentId)) return "Choose who gets it.";
  if (m.channel === "email" && !m.subject.trim()) return "Enter the subject.";
  if (!m.text.trim()) return "Write the message.";
  const odd = [...m.text.matchAll(/{{\s*(\w+)\s*}}/g)].map((x) => x[1]).find((k) => !FIELDS.includes(k));
  if (odd) return `{{${odd}}} is not a field. Use ${FIELDS.map((f) => `{{${f}}}`).join(", ")}.`;
  if (m.channel === "whatsapp" && !m.template) return "WhatsApp has not approved this text.";
  return /{{\s*link\s*}}/.test(m.text) && !m.link ? "The text uses {{link}}, but there is no link." : "";
}
const change = (s: Audience, id: string, c: Partial<Message>): Audience => ({ ...s, messages: s.messages.map((m) => (m.id === id ? { ...m, ...c } : m)) });
const openMessage = (s: Audience, id: string) => { const m = s.messages.find((x) => x.id === id)!; return ["given", "stopped"].includes(messageState(s, m)) ? "This message is finished." : m; };
export type RunResults = { source: string; arrived: number | null; back: number | null; opened: number | null; clicked: number | null; left: number | null };
export const RESULTS: { id: Exclude<keyof RunResults, "source">; label: string }[] = [{ id: "arrived", label: "Arrived" }, { id: "back", label: "Came back" }, { id: "opened", label: "Opened" }, { id: "clicked", label: "Clicked" }, { id: "left", label: "Asked to stop" }];
/** Figures from the program that sent the list. They can never cover more people than the list. */
export function saveResults(s: Audience, runId: string, r: RunResults, act: Act): R {
  const run = s.runs.find((x) => x.id === runId)!;
  const known = RESULTS.filter((x) => r[x.id] !== null);
  if (!r.source.trim()) return "Write where the figures come from.";
  if (!known.length) return "Enter at least one figure.";
  if (known.some((x) => !Number.isInteger(r[x.id]) || r[x.id]! < 0)) return "Enter whole numbers.";
  if (known.some((x) => r[x.id]! > run.given.length) || (r.arrived ?? 0) + (r.back ?? 0) > run.given.length) return `The list had only ${run.given.length} people.`;
  const most = r.arrived ?? run.given.length;
  if ((r.opened ?? 0) > most || (r.clicked ?? 0) > most) return "More people opened or clicked than got it.";
  return { ...s, runs: s.runs.map((x) => (x.id === runId ? { ...x, results: { ...r, source: r.source.trim(), ...act } } : x)) };
}
export function markTested(s: Audience, id: string, act: Act): R { const m = openMessage(s, id); return typeof m === "string" ? m : messageProblem(s, m) || change(s, id, { tested: act }); }
export function askApproval(s: Audience, id: string): R { const m = openMessage(s, id); return typeof m === "string" ? m : messageProblem(s, m) || (m.tested ? change(s, id, { review: "asked" }) : "Check the test first."); }
export function reviewMessage(s: Audience, id: string, seen: number, ok: boolean, note: string, act: Act): R {
  const m = openMessage(s, id);
  if (typeof m === "string") return m;
  if (m.n !== seen) return `Version ${m.n} is newer. Read that one.`;
  if (m.review !== "asked") return "Nobody asked for a review of this version.";
  return ok || note.trim() ? change(s, id, { review: ok ? "approved" : "changes", note: note.trim(), reviewed: act }) : "Write what has to change.";
}
export const stopMessage = (s: Audience, id: string, reason: string): R => (reason.trim() ? change(s, id, { stopped: reason.trim() }) : "Write why.");
export const targetsOf = (s: Audience, people: Person[], m: Message, today: string) => membersOf(s, people, m.segmentId, today).map((p) => target(s, p, m, today));
/** Asks every permission again now, not when the message was written. The list goes to the sender by hand. */
export function makeList(s: Audience, people: Person[], id: string, today: string, act: Act): R {
  const m = s.messages.find((x) => x.id === id)!;
  if (m.stopped) return "This message was stopped.";
  if (m.review !== "approved") return "The message is not approved yet.";
  if (m.when && m.when > today) return `This message is planned for ${formatDate(m.when)}.`;
  const all = targetsOf(s, people, m, today);
  const given = all.filter((t) => t.contactId).map((t) => ({ personId: t.person.id, contactId: t.contactId }));
  if (!given.length) return all.length ? "Nobody in this group may receive it now." : "This group is empty.";
  return { ...s, runs: [...s.runs, { id: nextId("v", s.runs), messageId: id, n: m.n, scope: m.scope, purpose: m.purpose, channel: m.channel, given, held: all.filter((t) => !t.contactId).map((t) => ({ personId: t.person.id, reason: t.reason })), ...act }] };
}

/* ---------- Automated journeys ---------- */

export const ENTRIES = [
  { id: "signup", label: "Signs up for news" }, { id: "launch", label: "Tickets go on sale" }, { id: "checkout", label: "Leaves the checkout without a ticket" },
  { id: "bought", label: "Buys a ticket" }, { id: "after", label: "The day after the event" }, { id: "quiet", label: "Nothing for a long time" },
];
export const ONLY = [{ id: "all", label: "Everybody" }, { id: "others", label: "People without a ticket" }, { id: "buyers", label: "People with a ticket" }];
export const lastVersion = (j: Journey) => j.versions.at(-1)!;
export const newStep = (steps: Step[]): Step => ({ id: nextPart("e", steps), wait: 24, channel: "email", only: "all", text: "", template: false, fallback: "" });
export const emptyJourney = (scope: Scope, ownerId: string): JourneyInput => ({ id: "", scope, name: "", ownerId, entry: "signup", segmentId: "", goal: "", steps: [{ ...newStep([]), wait: 0 }], exitOnPurchase: true, again: false, limit: FREQUENCY, quietFrom: 21, quietTo: 9 });
export type JourneyInput = Pick<Journey, "id" | "scope" | "name" | "ownerId"> & Omit<JourneyVersion, "n" | "approved" | keyof Act>;
export function saveJourney(s: Audience, input: JourneyInput, act: Act): R {
  const { id, scope, name, ownerId, ...plan } = input;
  if (!name.trim()) return "Enter a name.";
  if (!plan.goal.trim()) return "Write what the journey should achieve.";
  if (!plan.steps.length) return "Add a step.";
  for (const [i, x] of plan.steps.entries()) {
    if (!x.text.trim()) return `Write the message of step ${i + 1}.`;
    if (!(x.wait >= 0)) return `Enter how long step ${i + 1} waits.`;
    if (x.fallback === x.channel) return `Step ${i + 1} cannot fall back to the same channel.`;
  }
  if (!Number.isInteger(plan.limit) || plan.limit < 1) return "Enter how many messages a week are allowed.";
  if (![plan.quietFrom, plan.quietTo].every((h) => Number.isInteger(h) && h >= 0 && h <= 23) || plan.quietTo >= plan.quietFrom) return "The quiet hours start in the evening and end in the morning.";
  const old = s.journeys.find((j) => j.id === id);
  const last = old && lastVersion(old);
  const core = (v: Omit<JourneyVersion, "n" | "approved" | keyof Act>) => JSON.stringify([v.entry, v.segmentId, v.goal, v.steps, v.exitOnPurchase, v.again, v.limit, v.quietFrom, v.quietTo]);
  const versions = last && core(last) === core(plan) ? old.versions : [...(old?.versions ?? []), { ...plan, n: (last?.n ?? 0) + 1, approved: null, ...act }];
  return { ...s, journeys: swap(s.journeys, { id: id || nextId("y", s.journeys), scope, name: name.trim(), ownerId, versions, off: old?.off ?? false }) };
}
/** An invented person. Times are in hours after the start, and null means it does not happen. */
export type TestPerson = { email: "yes" | "no" | "fails"; phone: "yes" | "no" | "none" | "fails"; buysAfter: number | null; leavesAfter: number | null };
export type Rehearsed = { at: number; stepId: string; channel: SendChannel | ""; result: "send" | "held" | "skip" | "exit"; reason: string };
const hourIn = (ms: number, zone: string) => new Date(ms).toLocaleString("sv-SE", { timeZone: zone });
/** Moves a message out of the quiet hours. */
export function wakeTime(ms: number, zone: string, from: number, to: number): number {
  const local = hourIn(ms, zone);
  const hour = Number(local.slice(11, 13));
  if (hour < from && hour >= to) return ms;
  return momentOf(`${hour >= from ? addDays(local.slice(0, 10), 1) : local.slice(0, 10)}T${String(to).padStart(2, "0")}:00`, zone);
}
/** Walks one invented person through the steps and asks the same question a real send would ask. Nothing is sent. */
export function rehearse(v: Pick<JourneyVersion, "steps" | "exitOnPurchase" | "limit" | "quietFrom" | "quietTo" | "entry">, t: TestPerson, start: number, zone: string): Rehearsed[] {
  const out: Rehearsed[] = [];
  const hour = 3_600_000;
  const started = v.entry === "bought";
  let at = start;
  for (const x of v.steps) {
    // The person can buy or leave while a message waits for the morning, so the check comes after the wait.
    at = wakeTime(at + x.wait * hour, zone, v.quietFrom, v.quietTo);
    const bought = started || (t.buysAfter !== null && at >= start + t.buysAfter * hour);
    const left = t.leavesAfter !== null && at >= start + t.leavesAfter * hour;
    if (bought && !started && v.exitOnPurchase && x.only !== "buyers") {
      // What follows for buyers is still useful to them, so only the reminders end here.
      out.push({ at, stepId: x.id, channel: "", result: "exit", reason: "Bought a ticket, so no more reminders" });
      continue;
    }
    if ((x.only === "buyers" && !bought) || (x.only === "others" && bought)) { out.push({ at, stepId: x.id, channel: "", result: "skip", reason: bought ? "Only for people without a ticket" : "Only for people with a ticket" }); continue; }
    const recent = out.filter((y) => y.result === "send" && y.at > at - 7 * 24 * hour).length;
    const no = (channel: SendChannel) => {
      const state = channel === "email" ? t.email : t.phone;
      return whyNot({ purpose: "promo", channel, address: state !== "none", permitted: state !== "no" && !left, blocked: state === "fails" ? "the last message came back" : "", paused: "", bought, skipBuyers: false, template: x.template, recent, limit: v.limit });
    };
    const why = no(x.channel);
    if (!why) { out.push({ at, stepId: x.id, channel: x.channel, result: "send", reason: "" }); continue; }
    // Another channel is allowed only when this one cannot reach the person at all, never to get around a "no".
    const unreachable = (x.channel === "email" ? t.email : t.phone) === "fails" || t.phone === "none" && x.channel !== "email";
    const other = x.fallback && unreachable ? no(x.fallback) : "no";
    out.push(x.fallback && !other ? { at, stepId: x.id, channel: x.fallback, result: "send", reason: `${why}, so it goes by ${channelLabel(x.fallback)}` } : { at, stepId: x.id, channel: x.channel, result: "held", reason: x.fallback && unreachable ? `${why}. ${channelLabel(x.fallback)}: ${other.toLowerCase()}` : why });
  }
  return out;
}
export const HAPPY: TestPerson = { email: "yes", phone: "yes", buysAfter: null, leavesAfter: null };
export function approveJourney(s: Audience, id: string, seen: number, act: Act): R {
  const j = s.journeys.find((x) => x.id === id)!;
  const v = lastVersion(j);
  if (v.n !== seen) return `Version ${v.n} is newer. Look at that one.`;
  if (v.approved) return "This version is already approved.";
  if (v.entry === "checkout") return "No ticket shop tells us yet when somebody leaves the checkout, so this start cannot be used.";
  if (!s.segments.some((x) => x.id === v.segmentId)) return "Choose who the journey is for.";
  const held = rehearse(v, HAPPY, Date.parse(act.at), "UTC").find((x) => x.result === "held");
  if (held) return `Step ${v.steps.findIndex((x) => x.id === held.stepId) + 1} does not reach anybody: ${held.reason.toLowerCase()}.`;
  return { ...s, journeys: s.journeys.map((x) => (x.id === id ? { ...x, off: false, versions: x.versions.map((y) => (y === v ? { ...y, approved: act } : y)) } : x)) };
}
export const switchJourney = (s: Audience, id: string, off: boolean): Audience => ({ ...s, journeys: s.journeys.map((x) => (x.id === id ? { ...x, off } : x)) });
/** The version people would enter now. A newer draft does not replace it. */
export const approvedVersion = (j: Journey) => j.versions.findLast((v) => v.approved);

/** What waits for a person. */
export const audienceSteps = (s: Audience) => s.messages.filter((m) => messageState(s, m) === "review").map((m) => ({ id: `message ${m.id}`, text: "Review a message", title: m.name, scope: m.scope, ownerId: ownerOr("marketing-lead"), href: `/campaigns?episode=${m.scope}&message=${m.id}`, fn: "Campaign drafts", right: "approve" as const }));
