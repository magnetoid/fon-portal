/** Production, show day, hiring and crew between the portal and its database: which records are shared, what is sent, and what may change in it. */
import { MONEY } from "./artists";
import { PARTY, type Act } from "./cases";
import { act, amount, changeRules, day, FIXED, hidden, history, link, list, localTime, LONG, maybe, maybeDay, name, NAME, note, oneOf, orNull, realLink, same, shape, text, time, who, whole, without, yes, zone, type Check } from "./checks";
import { isCvAddress } from "./files";
import { CONTRACTS, PER, STAGES, type Application, type Candidate, type Hiring, type Hours, type Shift, type Slot, type Vacancy } from "./hiring";
import { isSharedId } from "./numbering";
import type { OfflineNote } from "./offline";
import { isReal, KINDS, type Block, type Handover, type Incident, type Production, type Release, type SetPlan } from "./production";
import { GATES, type Deadline, type Decision, type Requirement } from "./readiness";
import { isRecord, isUuid } from "./shared-work";
import type { Batch, Category, Nomination, Organisation, Plot, SiteDeal, Zone } from "./site";
import type { SiteMap } from "./sitemap";

export type SiteRecords = {
  block: Block; plan: SetPlan; release: Release; handover: Handover; incident: Incident; offline: OfflineNote; requirement: Requirement; deadline: Deadline; decision: Decision;
  zone: Zone; category: Category; organisation: Organisation; nomination: Nomination; batch: Batch; plot: Plot; map: SiteMap; deal: SiteDeal;
  vacancy: Vacancy; candidate: Candidate; application: Application; slot: Slot; shift: Shift; hours: Hours;
};
export type SiteKind = keyof SiteRecords;
/** Where each kind is kept, in the order in which they are saved. */
export const PRODUCTION_LISTS = {
  block: "blocks", plan: "plans", release: "releases", handover: "handovers", incident: "incidents", offline: "offline", requirement: "requirements", deadline: "deadlines", decision: "decisions",
  zone: "zones", category: "categories", organisation: "organisations", nomination: "nominations", batch: "batches", plot: "plots", map: "maps", deal: "deals",
} as const satisfies Partial<Record<SiteKind, keyof Production>>;
export const HIRING_LISTS = { vacancy: "vacancies", candidate: "candidates", application: "applications", slot: "slots", shift: "shifts", hours: "hours" } as const satisfies Partial<Record<SiteKind, keyof Hiring>>;
const LISTS: Record<SiteKind, string> = { ...PRODUCTION_LISTS, ...HIRING_LISTS };
export const isSiteKind = (kind: string): kind is SiteKind => Object.hasOwn(LISTS, kind);

type Any = Record<string, unknown>;
/** A plan belongs to its booking and hours to their shift, so they have the same id. */
export function siteId(kind: string, record: object): string {
  const r = record as Any;
  return String(kind === "plan" ? r.bookingId : kind === "hours" ? r.shiftId : r.id ?? `sample-${r.gate ?? ""}${r.scope}`);
}
export const listOf = (s: object, kind: SiteKind) => ((s as Any)[LISTS[kind]] ?? []) as object[];

type Site = Partial<Production & Hiring>;
const PARENTS: Partial<Record<SiteKind, [SiteKind, string]>> = { nomination: ["organisation", "organisationId"], organisation: ["category", "categoryId"], application: ["vacancy", "vacancyId"], slot: ["vacancy", "vacancyId"], hours: ["shift", "shiftId"] };
const parentIn = (s: Site, kind: SiteKind, r: Any) => { const up = PARENTS[kind]; return up && { kind: up[0], record: listOf(s, up[0]).find((x) => siteId(up[0], x) === r[up[1]]) }; };

/** Made by somebody who was signed in, from nothing but records like that. What was built on samples stays with them. */
export function isOwn(s: Site, kind: SiteKind, record: object): boolean {
  const r = record as Any, id = siteId(kind, record);
  const real = (k: SiteKind, x: unknown) => { const found = listOf(s, k).find((y) => siteId(k, y) === x); return !!found && isOwn(s, k, found); };
  if (kind === "map" || kind === "deadline" ? !r.id : !isSharedId(id)) return false;
  const up = parentIn(s, kind, r);
  if (up && !(up.record && isOwn(s, up.kind, up.record))) return false;
  if (kind === "release") return (r.items as Release["items"]).every((x) => isSharedId(x.id.split("-")[0]));
  if (kind === "handover") return (r.from === null || isUuid(r.from)) && (r.open as string[]).every(isSharedId);
  if (kind === "decision") return listOf(s, "requirement").some((x) => { const q = x as Requirement; return q.scope === r.scope && q.gate === r.gate && isSharedId(q.id); });
  if (kind === "category") return (r.zoneIds as string[]).every((x) => real("zone", x));
  if (kind === "batch") return (r.rows as Batch["rows"]).every((x) => isSharedId(x.nominationId));
  if (kind === "map") return (r.shapes as SiteMap["shapes"]).every((x) => real(x.kind, x.id));
  if (kind === "deal") return isSharedId(r.vendorId);
  if (kind === "application") return real("candidate", r.candidateId) && (r.caseId === null || isSharedId(r.caseId));
  if (kind === "slot") return r.applicationId === null || real("application", r.applicationId);
  return kind !== "shift" || r.caseId === null || isSharedId(r.caseId);
}
/** The event that a record belongs to. People who applied belong to all of them. */
export function siteScope(s: Site, kind: SiteKind, record: object, bookings: { id: string; scope: string }[]): string {
  const r = record as Any;
  if (kind === "candidate") return "company";
  if (typeof r.scope === "string") return r.scope;
  if (kind === "plan") return bookings.find((b) => b.id === r.bookingId)?.scope ?? "";
  const up = parentIn(s, kind, r);
  return up?.record ? siteScope(s, up.kind, up.record, bookings) : "";
}

/* ---------- What the screens work with ---------- */

const kindsOf = (s: object) => (Object.keys(LISTS) as SiteKind[]).filter((k) => LISTS[k] in s);
/** Leaves out what was removed and, for somebody signed in, the samples of an event that has records of its own. */
export function shownSite<T extends Site>(all: T, bookings: { id: string; scope: string }[], signedIn: boolean): T {
  const real = new Map<string, boolean>();
  const hasOwn = (scope: string) => { if (!real.has(scope)) real.set(scope, isReal(all as Production, bookings, scope)); return real.get(scope)!; };
  let next = all;
  for (const kind of kindsOf(all)) {
    const before = listOf(all, kind);
    const left = before.filter((x) => !("removed" in x) && !(signedIn && kind in PRODUCTION_LISTS && hasOwn(siteScope(all, kind, x, bookings)) && !isOwn(all, kind, x)));
    if (left.length < before.length) next = { ...next, [LISTS[kind]]: left };
  }
  return next;
}
/** Puts a change back into everything that is kept. What disappeared and is shared stays as removed, until the database knows. */
export function keepRest<T extends Site>(all: T, before: T, after: T, by: Act): T {
  if (all === before && !kindsOf(before).some((k) => listOf(before, k) !== listOf(after, k) && listOf(before, k).some((x) => isOwn(before, k, x)))) return after;
  const next = { ...after } as Any;
  for (const kind of [...new Set([...kindsOf(all), ...kindsOf(after)])]) {
    const was = listOf(before, kind), now = listOf(after, kind), raw = listOf(all, kind);
    if (was === now) { next[LISTS[kind]] = raw; continue; }
    const here = new Set(was), ids = new Set(now.map((x) => siteId(kind, x)));
    next[LISTS[kind]] = [...raw.filter((x) => !here.has(x)), ...now, ...was.filter((x) => !ids.has(siteId(kind, x)) && isOwn(before, kind, x)).map((x) => ({ ...x, removed: { by: by.by, at: by.at } }))];
  }
  return next as T;
}

/** Back to the samples. For somebody signed in, what is shared with others stays. */
export function resetTo<T extends Site>(samples: T, all: T, signedIn: boolean): T {
  if (!signedIn) return samples;
  return Object.fromEntries([...new Set([...kindsOf(samples), ...kindsOf(all)])].map((k) => [LISTS[k], [...listOf(samples, k), ...listOf(all, k).filter((x) => isOwn(all, k, x))]])) as unknown as T;
}

/* ---------- What the portal's server accepts ---------- */

const removed = maybe(shape(act));
const scope = text(80), id = isSharedId as Check, ids = list(text(80), 500);
const gate = oneOf(GATES.map((g) => g.id)), per = oneOf(PER.map((p) => p.id));
const person: Check = (x) => x === null || isUuid(x);
const square: Check = (x) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 100;
const start: Check = (x) => x !== "" && localTime(x);
const timed = { start, end: start, zone };
const moment = { stage: text(), title: name, ...timed, ownerId: who, equipment: text() };
const shapes = list(shape({ kind: oneOf(["plot", "zone"]), id, x: square, y: square, w: square, h: square }), 1000);
const labels: Check = (x) => isRecord(x) && Object.entries(x).length <= 1000 && Object.entries(x).every(([k, v]) => k.length <= 80 && text()(v));
const entry = shape({ ...act, text: LONG });
const MAX = 2000;

export const SITE_CHECKS: Record<SiteKind, Check> = {
  block: shape({ id, scope, kind: oneOf(KINDS.map((k) => k.id)), ...moment, removed }),
  plan: shape({ id, bookingId: id, ownerId: who, equipment: text(), changeover: (x) => whole(x) && (x as number) <= 240, rider: maybe(whole) }),
  release: shape({
    id, scope, n: whole, ...act, note: LONG, acks: list(shape(act)),
    items: list(shape({ id: text(80), scope, kind: oneOf([...KINDS.map((k) => k.id), "set", "changeover"]), ...moment, bookingId: orNull(id), tentative: oneOf([false]), also: maybe(list(who, 200)) }), MAX),
    changes: list(shape({ id: text(80), title: text(), text: list(LONG, 50), people: list(who, 500) }), 2 * MAX),
  }),
  handover: shape({ id, scope, from: person, to: isUuid, at: time, note: LONG, open: ids, taken: orNull(time), removed }),
  incident: shape({ id, code: text(20), scope, title: name, stage: text(), seen: time, by: who, ownerId: who, updates: list(entry), closed: orNull(entry) }),
  offline: shape({ id, scope, text: LONG, n: whole, settled: orNull(shape({ how: oneOf(["timetable", "dropped"]), text: LONG, n: whole, ...act })), ...act }),
  requirement: shape({
    id, scope, title: name, gate, place: text(), ownerId: who, reviewerId: who, due: maybeDay, needed: maybeDay, without: maybe(LONG), waived: orNull(shape({ reason: LONG, ...act })),
    evidence: list(shape({ n: whole, link: realLink, until: maybeDay, ...act, review: orNull(shape({ ok: yes, note: LONG, ...act })) }), 500),
  }),
  deadline: shape({ id: text(120), scope, gate, by: day, ownerId: name, removed }),
  decision: shape({ id, scope, gate, go: yes, note: LONG, ...act }),
  zone: shape({ id, scope, name, date: day, gate: text(), collection: text(), hours: text(), contact: text(), requirements: LONG }),
  category: shape({ id, scope, name, zoneIds: list(id, 500) }),
  organisation: shape({ id, scope, name, contact: text(), categoryId: id, quota: whole }),
  nomination: shape({ id, organisationId: id, name, role: text(), version: whole, state: oneOf(["submitted", "returned", "approved", "revoked"]), note: LONG, zoneIds: list(id, 500), replaces: maybe(id), hidden }),
  batch: shape({
    id, scope, code: text(20), ...act,
    rows: list(shape({ key: text(80), nominationId: id, version: whole, action: oneOf(["issue", "revoke"]), name, organisation: text(), category: text(), zone: text(), date: day, gate: text(), answer: oneOf(["waiting", "accepted", "rejected"]), reason: LONG }), 3000),
  }),
  plot: shape({ id, scope, label: name, location: text(), size: text(), needs: text() }),
  map: shape({ id: text(120), scope, shapes, revisions: list(shape({ n: whole, act: shape(act), note: LONG, shapes, names: labels }), 200) }),
  deal: shape({
    id, scope, vendorId: id, sells: text(), currency: oneOf(MONEY.map((m) => m.id)), rent: amount, share: (x) => amount(x) && (x as number) <= 100, minimum: amount, basis: LONG, agreed: yes,
    hold: orNull(shape({ plotId: id, from: day, to: day })), sales: orNull(amount), expenses: amount, ended: LONG, contact: maybe(text()), phone: maybe(text()), organisationId: maybe(text(80)), signed: maybe(orNull(shape({ ...act, note: LONG }))), hidden,
  }),
  vacancy: shape({
    id, code: text(20), scope, teamId: text(200), title: name, description: LONG, requirements: LONG, location: text(), contract: oneOf(CONTRACTS.map((c) => c.id)), start: maybeDay, end: maybeDay, closes: maybeDay,
    places: (x) => whole(x) && x !== 0, fee: orNull(amount), per, ownerId: who, questions: list(LONG, 50), state: oneOf(["draft", "open", "closed"]), contact: maybe(text()), hidden,
  }),
  candidate: shape({ id, name, email: name, phone: text() }),
  application: shape({
    id, code: text(20), vacancyId: id, candidateId: id, at: time, stage: oneOf(STAGES.map((s) => s.id)), availability: LONG, experience: LONG, portfolio: link, cv: maybe((x) => isCvAddress(x) || link(x)), answers: list(LONG, 50),
    reviews: list(shape({ id: text(80), ...act, score: orNull((x) => whole(x) && (x as number) <= 5), text: LONG })), messages: maybe(list(note)), caseId: orNull(id), history, hidden,
    offers: list(shape({ n: whole, ...act, start: day, end: day, fee: amount, per, terms: LONG, answer: oneOf([null, "accepted", "declined", "change", "replaced"]), note: LONG }), 200),
  }),
  slot: shape({ id, vacancyId: id, at: time, applicationId: orNull(id), removed }),
  shift: shape({ id, scope, role: name, teamId: text(200), worksite: text(), ...timed, caseId: orNull(id), removed }),
  hours: shape({ id, shiftId: id, caseId: id, version: whole, start, end: start, pause: amount, expenses: amount, receipt: link, note: LONG, state: oneOf(["submitted", "approved", "returned"]), reason: LONG, ...act }),
};

/* ---------- What may change ---------- */

/** As whyNotSaved in shared-business.ts, for these kinds. What has to be true between two records is checked by the database. */
export function whySiteNotSaved(kind: SiteKind, before: unknown, after: unknown, me: string): string {
  const { need, kept, numbered, once, answer } = changeRules(me);
  const mine = (x: { by: string } | null | undefined) => need(!x || x.by === me, NAME);
  /** Written once, by whoever is signed in. */
  const stamp = (a: { by: string } | null | undefined, b: { by: string } | null | undefined) => { once(a, b); if (!a) mine(b); };
  /** Nothing else than these parts may differ from the saved record. */
  const only = (...parts: string[]) => need(!before || same(without(before, ...parts), without(after as object, ...parts)), FIXED);
  mine((after as { removed?: Act }).removed);

  if (kind === "release") {
    const old = before as Release | null, x = after as Release;
    only("acks"); if (!old) mine(x);
    need((old?.acks ?? []).every((a) => x.acks.some((b) => same(a, b))) && x.acks.every((b) => b.by === me || !!old?.acks.some((a) => same(a, b))), NAME);
  } else if (kind === "handover") {
    const old = before as Handover | null, x = after as Handover;
    only("taken", "removed"); once(old?.taken, x.taken);
  } else if (kind === "incident") {
    const old = before as Incident | null, x = after as Incident;
    only("ownerId", "updates", "closed"); if (!old) mine(x);
    kept(old?.updates, x.updates); stamp(old?.closed, x.closed);
    need(!old?.closed || same(old, x), "This incident is closed.");
  } else if (kind === "offline") {
    const old = before as OfflineNote | null, x = after as OfflineNote;
    only("settled"); if (!old) mine(x); stamp(old?.settled, x.settled);
  } else if (kind === "requirement") {
    const old = before as Requirement | null, x = after as Requirement;
    numbered(x.evidence);
    kept(old?.evidence, x.evidence, (a, b) => { stamp(a.review, b.review); return same(without(a, "review"), without(b, "review")); }, (e) => mine(e.review));
    if (!same(old?.waived ?? null, x.waived)) mine(x.waived);
  } else if (kind === "decision") {
    only(); if (!before) mine(after as Decision);
  } else if (kind === "map") {
    const old = before as SiteMap | null, x = after as SiteMap;
    numbered(x.revisions); kept(old?.revisions, x.revisions, same, (r) => mine(r.act));
  } else if (kind === "nomination") {
    const old = before as Nomination | null, x = after as Nomination;
    // Another name may be another person, so it is always reviewed again.
    need(!old || x.version >= old.version, FIXED);
    need(!old || same([old.name, old.role], [x.name, x.role]) || x.version > old.version, "A corrected name needs a new review.");
    need(!old || old.state !== "revoked" || same(old, x), "This pass has ended.");
  } else if (kind === "batch") {
    const old = before as Batch | null, x = after as Batch;
    only("rows"); if (!old) mine(x);
    need(!old || (old.rows.length === x.rows.length && old.rows.every((r, i) => same(without(r, "answer", "reason"), without(x.rows[i], "answer", "reason")) && (r.answer === "waiting" || same(r, x.rows[i])))), FIXED);
  } else if (kind === "deal") {
    const old = before as SiteDeal | null, x = after as SiteDeal;
    if (!same(old?.signed ?? null, x.signed ?? null)) mine(x.signed);
    need(!old?.ended || same(old, x), "This agreement has ended.");
  } else if (kind === "application") {
    const old = before as Application | null, x = after as Application;
    only("stage", "reviews", "messages", "offers", "caseId", "history"); numbered(x.offers);
    kept(old?.history, x.history); kept(old?.reviews, x.reviews); kept(old?.messages, x.messages ?? []); once(old?.caseId, x.caseId);
    kept(old?.offers, x.offers, (a, b) => same(without(a, "answer", "note"), without(b, "answer", "note")) && (a.answer === null || same(a, b)));
  } else if (kind === "hours") {
    const old = before as Hours | null, x = after as Hours, sent = ["start", "end", "pause", "expenses", "receipt", "note"] as const;
    const again = !old || sent.some((k) => !same(old[k], x[k])) || x.version !== old.version;
    need(!again || (x.version === (old?.version ?? 0) + 1 || (!old && x.version > 0)), FIXED);
    need(!again || old?.state !== "approved", "These hours are approved. Return them first.");
    if (again && x.by !== PARTY) mine(x);
    need(again || (same(old!.by, x.by) && same(old!.at, x.at)), FIXED);
  }
  return answer();
}
