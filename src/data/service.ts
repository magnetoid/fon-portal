/**
 * Visitor service: one conversation for each thread. The assistant answers only with released public facts, and hands over the rest.
 * Nothing is sent from here. Every change returns a new state, or a sentence that says why nothing changed.
 */
import type { Act } from "./cases";
import { swap } from "./marketing";
import { ownerOr } from "./me";
import { nextId } from "./numbering";
import { lookUp, type Knowledge } from "./settings";
import type { Scope } from "./work";

export const INBOXES = ["Website live chat", "Email", "Instagram", "Facebook Messenger"];
export type Line = { from: "guest" | "assistant" | "staff"; text: string; /** The public fact and version behind an answer. */ source: { id: string; title: string; version: number } | null } & Act;
/** An empty scope means that the guest has not said which event they mean. */
export type Conversation = { id: string; scope: Scope; inbox: string; guest: string; page?: string; topic: string; urgent: boolean; ownerId: string; due: string; lines: Line[]; /** Somebody checked that the order belongs to the guest. */ checked: null | ({ order: string; how: string } & Act); closed: null | ({ note: string } & Act); people: boolean } & Act;
export type Example = { id: string; question: string; reply: string };
export type Service = { conversations: Conversation[]; examples: Example[]; hours: { from: number; to: number; contact: string } };
export const EMPTY_SERVICE: Service = { conversations: [], examples: [], hours: { from: 10, to: 18, contact: "" } };
export type R = Service | string;

const TOPICS: [string, RegExp][] = [["Refund", /refund|money back|cancel my/i], ["Missing order", /(not|never|n't) (get|got|receiv|arriv)|missing (ticket|order)|lost my ticket|where is my (ticket|order)/i], ["Wants a person", /human|real person|speak to|talk to (a|some)|agent/i], ["Safety", /unsafe|emergency|hurt|injur|harass|medical/i]];
/** Things the assistant must never answer by itself. */
export const topicOf = (text: string) => TOPICS.find(([, words]) => words.test(text))?.[0] ?? "";
export const isOpenNow = (s: { hours: { from: number; to: number } }, hour: number) => hour >= s.hours.from && hour < s.hours.to;
const hours = (at: string, n: number) => new Date(Date.parse(at) + n * 3_600_000).toISOString();
export const needsPerson = (c: Conversation) => c.people && !c.closed;
export const queueOf = (c: Conversation) => (c.closed ? "closed" : !c.people ? "assistant" : !c.ownerId ? "new" : c.lines.at(-1)?.from === "staff" ? "waiting" : "mine");
/** What the assistant says, or why it hands over. It reads only what is public today. */
export function answerFor(knowledge: Knowledge[], scope: Scope, text: string, today = ""): { text: string; source: Line["source"]; topic: string } {
  const topic = topicOf(text);
  if (topic) return { text: topic === "Safety" ? "Please speak to the nearest member of staff, or call 112 if somebody is in danger. A person from our team will read this too." : "A person from our team will answer this. I cannot see orders or promise anything about payments.", source: null, topic };
  const found = lookUp(knowledge, text, scope, "public", today)[0];
  return found ? { text: found.text, source: { id: found.id, title: found.title, version: found.version }, topic: "" } : { text: "I do not have a confirmed answer to that. A person from our team will answer you.", source: null, topic: "Question without an answer" };
}
export type Ask = { id: string; scope: Scope; guest: string; inbox: string; text: string; /** The public page and version the guest was reading. */ page?: string };
/** A guest writes. In an open thread the message joins it, and staff who took it over keep it. */
export function ask(s: Service, knowledge: Knowledge[], input: Ask, act: Act): R {
  const text = input.text.trim();
  if (!text) return "Write a question.";
  const old = s.conversations.find((c) => c.id === input.id);
  const scope = old?.scope || input.scope;
  if (!scope && !topicOf(text)) return "Choose the event first, so the answer is the right one.";
  const line = (from: Line["from"], words: string, source: Line["source"] = null): Line => ({ from, text: words, source, by: from === "guest" ? "party" : from, at: act.at });
  const base: Conversation = old ?? { id: nextId("v", s.conversations), scope, inbox: input.inbox, guest: input.guest.trim() || "Guest", topic: "", urgent: false, ownerId: "", due: "", lines: [], checked: null, closed: null, people: false, ...(input.page ? { page: input.page } : {}), by: "party", at: act.at };
  const c = { ...base, scope, closed: null };
  // Once a person has the conversation, the assistant stays out of it.
  if (c.people) return { ...s, conversations: swap(s.conversations, { ...c, due: hours(act.at, c.urgent ? 1 : 24), lines: [...c.lines, line("guest", text)] }) };
  const a = answerFor(knowledge, scope, text, act.at.slice(0, 10));
  const urgent = a.topic === "Safety";
  return { ...s, conversations: swap(s.conversations, { ...c, lines: [...c.lines, line("guest", text), line("assistant", a.text, a.source)], ...(a.topic ? { people: true, topic: a.topic, urgent, due: hours(act.at, urgent ? 1 : 24) } : {}) }) };
}
const change = (s: Service, id: string, f: (c: Conversation) => Conversation): Service => ({ ...s, conversations: s.conversations.map((c) => (c.id === id ? f(c) : c)) });
export const assign = (s: Service, id: string, ownerId: string): Service => change(s, id, (c) => ({ ...c, ownerId, people: true, topic: c.topic || "Taken over", due: c.due || hours(c.lines.at(-1)!.at, 24) }));
export const setEvent = (s: Service, id: string, scope: Scope): Service => change(s, id, (c) => ({ ...c, scope }));
export function checkOrder(s: Service, id: string, order: string, how: string, orders: string[], act: Act): R {
  if (!orders.includes(order.trim())) return "This order is not in Finance for this event.";
  if (!how.trim()) return "Write how the guest showed that the order is theirs.";
  return change(s, id, (c) => ({ ...c, checked: { order: order.trim(), how: how.trim(), ...act } }));
}
/** Refuses an order number until somebody checked whose it is. `secret` names an artist who is not public yet. */
export function reply(s: Service, id: string, text: string, orders: string[], secret: string, act: Act): R {
  const c = s.conversations.find((x) => x.id === id)!;
  if (!text.trim()) return "Write an answer.";
  if (c.closed) return "Open the conversation again first.";
  const named = orders.find((o) => text.toLowerCase().includes(o.toLowerCase()) && c.checked?.order !== o);
  if (named) return `Check first that order ${named} belongs to this guest.`;
  if (secret) return secret;
  return change(s, id, (x) => ({ ...x, people: true, ownerId: x.ownerId || act.by, lines: [...x.lines, { from: "staff", text: text.trim(), source: null, ...act }] }));
}
export function close(s: Service, id: string, note: string, act: Act): R { return note.trim() ? change(s, id, (c) => ({ ...c, closed: { note: note.trim(), ...act } })) : "Write how it ended."; }
export const reopen = (s: Service, id: string): Service => change(s, id, (c) => ({ ...c, closed: null, people: true }));
export function saveExample(s: Service, input: Example): R { return input.question.trim() && input.reply.trim() ? { ...s, examples: swap(s.examples, { ...input, question: input.question.trim(), reply: input.reply.trim(), id: input.id || nextId("x", s.examples) }) } : "Write the question and the reply."; }
export const removeExample = (s: Service, id: string): Service => ({ ...s, examples: s.examples.filter((x) => x.id !== id) });
export function saveHours(s: Service, h: { from: number | null; to: number | null; contact: string }): R {
  if (![h.from, h.to].every((n) => Number.isInteger(n) && n! >= 0 && n! <= 24) || h.from! >= h.to!) return "Enter full hours, the first before the last.";
  return { ...s, hours: { from: h.from!, to: h.to!, contact: h.contact.trim() } };
}
export const serviceSteps = (s: Service) => s.conversations.filter((c) => ["new", "mine"].includes(queueOf(c))).map((c) => ({ id: `guest ${c.id}`, text: c.urgent ? "Answer a guest now" : "Answer a guest", title: `${c.guest}: ${c.topic}`, scope: c.scope || "company", ownerId: c.ownerId || ownerOr("marketing-lead"), href: `/service?conversation=${c.id}`, fn: "Customer service", right: "edit" as const }));
