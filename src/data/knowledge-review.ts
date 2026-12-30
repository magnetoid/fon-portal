/** Suggested changes to company knowledge. Nothing changes until an administrator approves. */
import { releaseRecord, type Knowledge } from "./settings";
import type { Act } from "./cases";
import type { Scope } from "./work";

export const SOURCES = [{ id: "chat", label: "Chat" }, { id: "meeting", label: "Meeting" }, { id: "email", label: "Email" }, { id: "other", label: "Something else" }];
export type Suggestion = {
  id: string; /** Empty for a new fact. */ recordId: string; scope: Scope; title: string;
  /** What the record said, and its version, when this was suggested. */ was: string; version: number;
  text: string; source: { kind: string; label: string; href: string }; by: string; at: string;
  state: "waiting" | "later" | "approved" | "rejected"; until: string | null; reason: string; decided: Act | null;
};
export type NewSuggestion = Pick<Suggestion, "recordId" | "scope" | "title" | "text" | "source">;

export function suggest(records: Knowledge[], all: Suggestion[], input: NewSuggestion, id: string, act: Act): Suggestion[] | string {
  const k = records.find((x) => x.id === input.recordId);
  const text = input.text.trim(), title = (k?.title ?? input.title).trim();
  if (input.recordId && !k) return "This record no longer exists.";
  if (!title) return "Enter a title for the new fact.";
  if (!text) return "Write the new wording.";
  if (!input.source.label.trim()) return "Say where it comes from.";
  if (k && k.text.trim() === text) return "The record already says this.";
  if (all.some((s) => isOpen(s) && s.recordId === input.recordId && s.text === text && s.title === title)) return "Somebody already suggested this.";
  return [{ id, recordId: input.recordId, scope: k?.scope ?? input.scope, title, was: k?.text ?? "", version: k?.version ?? 0, text, source: { ...input.source, label: input.source.label.trim() }, by: act.by, at: act.at, state: "waiting", until: null, reason: "", decided: null }, ...all];
}
export const isOpen = (s: Suggestion) => s.state === "waiting" || s.state === "later";
/** A postponed one comes back on its day. */
export const isWaiting = (s: Suggestion, today: string) => s.state === "waiting" || (s.state === "later" && !!s.until && !!today && s.until <= today);

/** The approved wording becomes the record, and the wording before it stays under its earlier versions. */
export function approve(records: Knowledge[], s: Suggestion, text: string, owner: string, act: Act): { record: Knowledge; suggestion: Suggestion } | string {
  if (!isOpen(s)) return "This was already decided.";
  const next = text.trim();
  if (!next) return "Write the wording.";
  const old = records.find((k) => k.id === s.recordId);
  if (s.recordId && !old) return "This record no longer exists.";
  if (!old && !owner.trim()) return "Enter who owns this fact.";
  const base: Knowledge = old ?? { id: s.id, scope: s.scope, access: "staff", rights: "internal", owner: owner.trim(), source: "", reviewBy: null, title: s.title, text: "", version: 0, released: null };
  return { record: releaseRecord({ ...base, text: next, source: s.source.label, version: base.version + 1 }), suggestion: { ...s, recordId: base.id, text: next, state: "approved", until: null, decided: act } };
}
export function decline(s: Suggestion, reason: string, act: Act): Suggestion | string {
  if (!isOpen(s)) return "This was already decided.";
  return reason.trim() ? { ...s, state: "rejected", until: null, reason: reason.trim(), decided: act } : "Write why, so the person who suggested it knows.";
}
export function postpone(s: Suggestion, until: string | null, today: string): Suggestion | string {
  if (!isOpen(s)) return "This was already decided.";
  return until && until > today ? { ...s, state: "later", until } : "Choose a day after today.";
}
/** An earlier wording comes back as a draft with a new number. It counts again only after it is released. */
export const draftFrom = (k: Knowledge, version: number): Knowledge => { const old = k.past?.find((r) => r.version === version); return old ? { ...k, title: old.title, text: old.text, version: k.version + 1 } : k; };
