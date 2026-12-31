/**
 * Press: outlets, journalists, releases, who heard what, and what was published about us.
 * Journalists never join the audience. Every change returns a new state, or a sentence that says why nothing changed.
 */
import type { Act } from "./cases";
import { nextPart, same, secretIn, swap, type Names } from "./marketing";
import { ownerOr } from "./me";
import { nextId } from "./numbering";
import { formatDate, safeLink, type Scope } from "./work";

export type Outlet = { id: string; name: string; site: string; country: string };
export type Journalist = { id: string; outletId: string; name: string; beat: string; route: string; market: string; ownerId: string; prefers: string; declined: { scope: Scope; reason: string } | null };
export type Fact = { id: string; text: string; source: string; confirmed: null | Act };
export type Issue = { n: number; title: string; text: string; facts: string[] } & Act;
export type Release = { id: string; scope: Scope; kind: "press" | "blog"; title: string; text: string; ownerId: string; embargo: string | null; facts: Fact[]; review: "" | "asked" | "approved" | "changes"; note: string; issues: Issue[]; /** Something in the last issue is no longer true. */ correction: string };
export type Pitch = { id: string; journalistId: string; releaseId: string; n: number; scope: Scope; state: "sent" | "answered" | "coming" | "declined"; notes: ({ text: string } & Act)[]; /** The day to write again, when there is one. */ nextAt?: string | null } & Act;
export type Coverage = { id: string; scope: Scope; outlet: string; url: string; title: string; date: string; summary: string; state: "check" | "ours" | "wrong"; originId: string; gone: string; inReport: boolean; /** Who confirmed that it is about us. */ checked?: Act } & Act;
export type Voice = { id: string; title: string; text: string; why: string; approved: null | Act } & Act;
export type Press = { outlets: Outlet[]; journalists: Journalist[]; releases: Release[]; pitches: Pitch[]; coverage: Coverage[]; /** Newer than the first saved press, so it may be missing. */ voice?: Voice[] };
export const EMPTY_PRESS: Press = { outlets: [], journalists: [], releases: [], pitches: [], coverage: [] };
export type R = Press | string;
const FULL_LINK = "Paste a full link that starts with https://";

/* ---------- Contacts ---------- */

export function saveOutlet(s: Press, input: Outlet): R {
  if (!input.name.trim()) return "Enter a name.";
  const site = input.site.trim() ? safeLink(input.site) : "";
  if (site === null) return FULL_LINK;
  if (s.outlets.some((o) => o.id !== input.id && same(o.name, input.name))) return `${input.name.trim()} is already here.`;
  return { ...s, outlets: swap(s.outlets, { ...input, name: input.name.trim(), site, id: input.id || nextId("o", s.outlets) }) };
}
export function saveJournalist(s: Press, input: Journalist): R {
  if (!input.name.trim()) return "Enter a name.";
  if (!input.outletId) return "Choose the outlet.";
  if (!input.route.trim()) return "Enter how they may be reached, for example the address on their page.";
  const twin = s.journalists.find((j) => j.id !== input.id && (same(j.route, input.route) || (same(j.name, input.name) && j.outletId === input.outletId)));
  return twin ? `${twin.name} is already here.` : { ...s, journalists: swap(s.journalists, { ...input, name: input.name.trim(), route: input.route.trim(), id: input.id || nextId("j", s.journalists) }) };
}
export function setDeclined(s: Press, id: string, declined: Journalist["declined"]): R {
  if (declined && !declined.reason.trim()) return "Write what they said.";
  return { ...s, journalists: s.journalists.map((j) => (j.id === id ? { ...j, declined: declined && { ...declined, reason: declined.reason.trim() } } : j)) };
}
export const outletName = (s: Press, id: string) => s.outlets.find((o) => o.id === id)?.name ?? "";

/* ---------- Releases ---------- */

export const emptyRelease = (scope: Scope, kind: Release["kind"], ownerId: string): Release => ({ id: "", scope, kind, title: "", text: "", ownerId, embargo: null, facts: [], review: "", note: "", issues: [], correction: "" });
const one = (s: Press, id: string) => s.releases.find((r) => r.id === id)!;
const withRelease = (s: Press, r: Release): Press => ({ ...s, releases: swap(s.releases, r) });
/** A new text needs a new review. Issued versions stay as they were. */
export function saveRelease(s: Press, input: Pick<Release, "id" | "scope" | "kind" | "title" | "text" | "ownerId" | "embargo">): R {
  if (!input.title.trim()) return "Enter a title.";
  const old = s.releases.find((r) => r.id === input.id);
  const same2 = old && old.title === input.title.trim() && old.text === input.text.trim();
  return withRelease(s, { ...emptyRelease(input.scope, input.kind, input.ownerId), ...old, ...input, title: input.title.trim(), text: input.text.trim(), review: same2 ? old.review : "", id: input.id || nextId("r", s.releases) });
}
export function addFact(s: Press, id: string, text: string, source: string): R {
  if (!text.trim() || !source.trim()) return "Write the fact and where it comes from.";
  const r = one(s, id);
  return withRelease(s, { ...r, review: "", facts: [...r.facts, { id: nextPart("f", r.facts), text: text.trim(), source: source.trim(), confirmed: null }] });
}
export const confirmFact = (s: Press, id: string, factId: string, act: Act): Press => { const r = one(s, id); return withRelease(s, { ...r, facts: r.facts.map((f) => (f.id === factId ? { ...f, confirmed: act } : f)) }); };
export const removeFact = (s: Press, id: string, factId: string): Press => { const r = one(s, id); return withRelease(s, { ...r, review: "", facts: r.facts.filter((f) => f.id !== factId) }); };
/** A fact that changed after it went out opens a correction, and the new wording has to be confirmed again. */
export function changeFact(s: Press, id: string, factId: string, text: string, source: string): R {
  const r = one(s, id);
  const f = r.facts.find((x) => x.id === factId)!;
  if (!text.trim() || !source.trim()) return "Write the fact and where it comes from.";
  if (text.trim() === f.text) return "Nothing changed.";
  const out = r.issues.at(-1)?.facts.includes(f.text);
  return withRelease(s, { ...r, review: "", correction: out ? [r.correction, `${f.text} is now: ${text.trim()}`].filter(Boolean).join("; ") : r.correction, facts: r.facts.map((x) => (x.id === factId ? { ...x, text: text.trim(), source: source.trim(), confirmed: null } : x)) });
}
export function releaseProblem(r: Release, names: Names, today: string): string {
  if (!r.text.trim()) return "Write the text.";
  if (!r.facts.length) return "List the facts in the text and where they come from.";
  const open = r.facts.filter((f) => !f.confirmed);
  if (open.length) return `Not confirmed yet: ${open.map((f) => f.text).join("; ")}`;
  return secretIn(`${r.title} ${r.text} ${r.facts.map((f) => f.text).join(" ")}`, r.scope, names, r.embargo && r.embargo > today ? r.embargo : today);
}
export function askReview(s: Press, id: string, names: Names, today: string): R { const r = one(s, id); return releaseProblem(r, names, today) || withRelease(s, { ...r, review: "asked" }); }
export function reviewRelease(s: Press, id: string, ok: boolean, note: string): R {
  const r = one(s, id);
  if (r.review !== "asked") return "Nobody asked for a review of this text.";
  return ok || note.trim() ? withRelease(s, { ...r, review: ok ? "approved" : "changes", note: note.trim() }) : "Write what has to change.";
}
export function issue(s: Press, id: string, names: Names, today: string, act: Act): R {
  const r = one(s, id);
  const last = r.issues.at(-1);
  if (r.review !== "approved") return "The text is not approved yet.";
  const bad = releaseProblem(r, names, today);
  if (bad) return bad;
  if (last?.title === r.title && last.text === r.text && !r.correction) return `Nothing changed since version ${last.n}.`;
  if (r.correction && last?.text === r.text) return "The text still says the old fact. Correct it first.";
  return withRelease(s, { ...r, correction: "", issues: [...r.issues, { n: (last?.n ?? 0) + 1, title: r.title, text: r.text, facts: r.facts.map((f) => f.text), ...act }] });
}

/* ---------- Pitches ---------- */

export const PITCH: Record<Pitch["state"], [string, string]> = { sent: ["No answer yet", "review"], answered: ["Answered", "in-progress"], coming: ["Will write about it", "done"], declined: ["Not interested", ""] };
/** `again` is needed when somebody already wrote to this person about the same story. */
export function addPitch(s: Press, journalistId: string, releaseId: string, again: boolean, today: string, act: Act, nextAt: string | null = null): R {
  const j = s.journalists.find((x) => x.id === journalistId);
  const r = s.releases.find((x) => x.id === releaseId);
  if (!j || !r) return "Choose the person and the story.";
  const n = r.issues.at(-1)?.n;
  if (!n) return "Issue the release first.";
  if (r.correction) return "Something in this release changed. Issue the corrected version first.";
  if (r.embargo && today && r.embargo > today) return `Not before ${formatDate(r.embargo)}.`;
  if (j.declined && ["company", r.scope].includes(j.declined.scope)) return `${j.name} asked not to be contacted: ${j.declined.reason}`;
  const before = s.pitches.findLast((p) => p.journalistId === j.id && p.releaseId === r.id);
  if (before?.n === n && !again) return "Somebody already wrote to this person about this story.";
  if (nextAt && nextAt < today) return "Pick a day that has not passed.";
  // The new contact is the follow-up, so the day on the earlier one is done.
  return { ...s, pitches: [...s.pitches.map((p) => (p.journalistId === j.id && p.releaseId === r.id && p.nextAt ? { ...p, nextAt: null } : p)), { id: nextId("p", s.pitches), journalistId, releaseId, n, scope: r.scope, state: "sent", notes: [], nextAt, ...act }] };
}
export function answerPitch(s: Press, id: string, state: Pitch["state"], note: string, act: Act, nextAt: string | null = null): R {
  if (!note.trim()) return "Write what was said.";
  if (nextAt && nextAt < act.at.slice(0, 10)) return "Pick a day that has not passed.";
  return { ...s, pitches: s.pitches.map((p) => (p.id === id ? { ...p, state, nextAt: state === "declined" ? null : nextAt, notes: [...p.notes, { text: note.trim(), ...act }] } : p)) };
}
/** People who have an older version than the one that is right now. */
export const toCorrect = (s: Press, r: Release) => { const n = r.issues.at(-1)?.n ?? 0; const latest = new Map(s.pitches.filter((p) => p.releaseId === r.id).map((p) => [p.journalistId, p])); return n > 1 || r.correction ? [...latest.values()].filter((p) => (r.correction ? true : p.n < n)) : []; };

/* ---------- Coverage ---------- */

/** The address without tracking, so one article is counted once. */
export function plainAddress(url: string): string {
  const u = new URL(url);
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$)/.test(k)) u.searchParams.delete(k);
  return `https://${u.hostname.replace(/^(www|m|amp)\./, "")}${u.pathname.replace(/\/$/, "")}${u.search}`;
}
export function addCoverage(s: Press, input: Pick<Coverage, "scope" | "outlet" | "url" | "title" | "date" | "summary" | "originId">, today: string, act: Act): R {
  const link = safeLink(input.url);
  if (!link) return FULL_LINK;
  if (!input.outlet.trim() || !input.title.trim()) return "Enter the outlet and the headline.";
  if (!input.date || (today && input.date > today)) return "Enter the day it was published.";
  const url = plainAddress(link);
  const twin = s.coverage.find((c) => c.url === url);
  if (twin) return `This article is already here: ${twin.title}.`;
  return { ...s, coverage: [...s.coverage, { ...input, url, outlet: input.outlet.trim(), title: input.title.trim(), summary: input.summary.trim(), originId: input.originId && originOf(s, input.originId), id: nextId("c", s.coverage), state: "check", gone: "", inReport: false, ...act }] };
}
const originOf = (s: Press, id: string): string => { const c = s.coverage.find((x) => x.id === id); return c?.originId ? originOf(s, c.originId) : id; };
export function editCoverage(s: Press, id: string, change: Partial<Pick<Coverage, "state" | "scope" | "originId" | "gone" | "inReport">>, act?: Act): R {
  const c = { ...s.coverage.find((x) => x.id === id)!, ...change };
  if (act && change.state) c.checked = change.state === "ours" ? { by: act.by, at: act.at } : undefined;
  if (c.originId && originOf(s, c.originId) === id) return "An article cannot be a copy of itself.";
  if (change.inReport && c.state !== "ours") return "Confirm first that it is about us.";
  return { ...s, coverage: s.coverage.map((x) => (x.id === id ? { ...c, originId: c.originId && originOf(s, c.originId), inReport: c.state === "ours" && c.inReport } : x)) };
}
/** One story with all its copies. Every publication stays visible. */
export const families = (list: Coverage[]) => list.filter((c) => !c.originId || !list.some((x) => x.id === c.originId)).map((c) => ({ first: c, copies: list.filter((x) => x.originId === c.id) }));

/** The report of one event. Only checked articles that somebody chose. */
export function reportOf(s: Press, scope: Scope) {
  const all = s.coverage.filter((c) => c.scope === scope);
  const rows = all.filter((c) => c.inReport && c.state === "ours").toSorted((a, b) => a.date.localeCompare(b.date) || a.outlet.localeCompare(b.outlet));
  return {
    rows, from: rows[0]?.date ?? "", to: rows.at(-1)?.date ?? "", waiting: all.filter((c) => c.state === "check").length,
    stories: new Set(rows.map((c) => c.originId || c.id)).size, outlets: new Set(rows.map((c) => c.outlet.trim().toLowerCase())).size,
    origin: (id: string) => { const c = s.coverage.find((x) => x.id === id); return c ? `${c.outlet}: ${c.title}` : "an article that was removed"; },
  };
}

/* ---------- House voice ---------- */

export const voiceOf = (s: Press): Voice[] => s.voice ?? [];
/** A changed text has to be approved again. */
export function saveVoice(s: Press, input: Pick<Voice, "id" | "title" | "text" | "why">, act: Act): R {
  const text = input.text.trim(), title = input.title.trim();
  if (!title || !text) return "Enter a name and the text.";
  const old = voiceOf(s).find((x) => x.id === input.id);
  return { ...s, voice: swap(voiceOf(s), { by: act.by, at: act.at, ...old, id: input.id || nextId("v", voiceOf(s)), title, text, why: input.why.trim(), approved: old?.text === text ? old.approved : null }) };
}
export const approveVoice = (s: Press, id: string, act: Act): Press => ({ ...s, voice: voiceOf(s).map((x) => (x.id === id ? { ...x, approved: { by: act.by, at: act.at } } : x)) });
export const removeVoice = (s: Press, id: string): Press => ({ ...s, voice: voiceOf(s).filter((x) => x.id !== id) });

/** Contacts whose day to write again has come. Somebody who asked us to stop is never one of them. */
export const followUps = (s: Press, today: string) => (today ? s.pitches.filter((p) => { const j = s.journalists.find((x) => x.id === p.journalistId); return !!p.nextAt && p.nextAt <= today && !!j && !(j.declined && ["company", p.scope].includes(j.declined.scope)); }) : []);
export function pressSteps(s: Press, today = "") {
  return [
    ...followUps(s, today).map((p) => ({ id: `follow ${p.id}`, text: "Write to a journalist again", title: `${s.journalists.find((j) => j.id === p.journalistId)!.name}: ${s.releases.find((r) => r.id === p.releaseId)?.title ?? ""}`, scope: p.scope, ownerId: p.by, right: "edit" as const })),
    ...s.releases.filter((r) => r.correction).map((r) => ({ id: `correct ${r.id}`, text: "Correct a release", title: `${r.title}: ${r.correction}`, scope: r.scope, ownerId: r.ownerId, right: "edit" as const })),
    ...s.releases.filter((r) => r.review === "asked").map((r) => ({ id: `release ${r.id}`, text: "Review a release", title: r.title, scope: r.scope, ownerId: ownerOr("marketing-lead"), right: "approve" as const })),
    ...s.coverage.filter((c) => c.state === "check").map((c) => ({ id: `coverage ${c.id}`, text: "Check if an article is about us", title: `${c.outlet}: ${c.title}`, scope: c.scope, ownerId: ownerOr("marketing-lead"), right: "edit" as const })),
  ].map((x) => ({ ...x, href: `/press?episode=${x.scope}${x.id.startsWith("coverage") ? "&view=coverage" : ""}`, fn: "PR workspace" }));
}
