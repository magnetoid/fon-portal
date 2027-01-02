/**
 * What people outside FoN see, and who may see it.
 * An access joins one person to one record: an application, a supplier in one episode, a booking, a case or a sponsor deal. It never opens anything next to it.
 * `portalView` is the only thing a page outside may draw. It joins the views the modules already have and copies nothing.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import { artistView, bookingById, deal, type Artists } from "./artists";
import { acceptedRevision, itemNamed, itemState, outsideView, PARTY, type Act, type Case, type OutsideView } from "./cases";
import { agreementOf, opportunity, sponsorView, type Commercial } from "./commercial";
import { nextId, tag } from "./numbering";
import { annexFor } from "./worksheet";
import type { Finance } from "./finance";
import { appById, apply, candidateOf, candidateView, isOpen, momentOf, publicJob, vacancyOf, type Application, type Hiring } from "./hiring";
import { current, currentDocuments, inviteOf, vendorById, vendorView, type Purchasing } from "./purchases";
import { kindLabel, type Production } from "./production";
import type { Episode } from "./setup";
import { addDays, formatDate, personName, type Scope } from "./work";

export type Role = "local-hero" | "candidate" | "vendor" | "artist" | "partner" | "sponsor";
/** The kind of case each role has. Its function decides which staff may manage the access. */
export const CASE_OF: Record<Role, string> = { "local-hero": "local-hero", candidate: "crew", vendor: "vendor", artist: "artist", partner: "partner", sponsor: "sponsor" };
export const PORTAL_ROLES: { id: Role; label: string }[] = [
  { id: "local-hero", label: "Local Hero" }, { id: "candidate", label: "Candidate or crew" }, { id: "vendor", label: "Supplier" },
  { id: "artist", label: "Artist or agent" }, { id: "partner", label: "Partner" }, { id: "sponsor", label: "Sponsor" },
];
export const roleLabel = (id: Role) => PORTAL_ROLES.find((r) => r.id === id)!.label;

/** An agent may let somebody else fill in a part of the advancing. An item outside every part is seen only with full access. */
export const SECTIONS = [
  { id: "money", label: "Offer, contract and money", items: ["Offer", "Answer to the offer", "Signed contract", "Final invoice"] },
  { id: "technical", label: "Technical rider", items: ["Technical rider and stage plot"] },
  { id: "travel", label: "Travel, rooms and hospitality", items: ["Travel and transfers", "Touring party and rooms", "Hospitality"] },
  { id: "press", label: "Press and approvals", items: ["Press photos and biography"] },
  { id: "show", label: "Show day", items: ["Day sheet"] },
  { id: "messages", label: "Messages and shared documents", items: [] },
] as const;
export type Section = (typeof SECTIONS)[number]["id"];

export type Contact = { id: string; name: string; email: string };
/** Works once, and only the last one works. */
export type Invitation = { n: number; by: string; at: string; until: string };
export type Access = {
  id: string; contactId: string; role: Role; scope: Scope;
  /** The application, supplier, booking, case or opportunity. */
  ref: string;
  /** Only for artists. Empty means everything of this record. */
  sections: Section[]; invitations: Invitation[]; activated: string | null; ended: { reason: string; by: string; at: string } | null;
};
/** How to get in. `plan` is the accepted plan of the Local Hero at the time of writing. */
export type Arrival = { scope: Scope; n: number; text: string; plan: string; by: string; at: string };
export type Draft = { contactId: string; vacancyId: string; phone: string; availability: string; experience: string; portfolio: string; cv?: string; answers: string[] };
export type Portal = { contacts: Contact[]; accesses: Access[]; arrivals: Arrival[]; confirmed: { /** Missing in the samples. */ id?: string; accessId: string; key: string; at: string }[]; drafts: Draft[] };
export type R = Portal | string;
export type Sources = { portal: Portal; cases: Case[]; hiring: Hiring; artists: Artists; purchasing: Purchasing; commercial: Commercial; production: Production; finance: Finance; episodes: Episode[] };

const accessById = (s: Portal, id: string) => s.accesses.find((a) => a.id === id)!;
const put = (s: Portal, a: Access): Portal => ({ ...s, accesses: s.accesses.map((x) => (x.id === a.id ? a : x)) });
export const contactOf = (s: Portal, a: Pick<Access, "contactId">) => s.contacts.find((c) => c.id === a.contactId)!;

/* ---------- The record behind an access ---------- */

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
type Found = { title: string; party: string; contactId: string; c: Case | undefined; closed: boolean };
/** Undefined when the record is gone or belongs to another episode. */
export function recordOf(d: Sources, a: Pick<Access, "role" | "scope" | "ref">): Found | undefined {
  const caseBy = (id: string | null | undefined) => d.cases.find((c) => c.id === id && c.typeId === CASE_OF[a.role] && c.scope === a.scope);
  if (a.role === "candidate") {
    const app = d.hiring.applications.find((x) => x.id === a.ref);
    const v = app && vacancyOf(d.hiring, app);
    if (!app || v?.scope !== a.scope) return;
    const c = caseBy(app.caseId);
    return { title: v.title, party: candidateOf(d.hiring, app).name, contactId: c?.ownerId ?? v.ownerId, c, closed: !!c?.outcome || app.stage === "declined" || app.stage === "withdrawn" };
  }
  if (a.role === "vendor") {
    const v = d.purchasing.vendors.find((x) => x.id === a.ref);
    if (!v) return;
    const c = d.cases.findLast((x) => x.typeId === "vendor" && x.scope === a.scope && sameName(x.party, v.name));
    const asked = d.purchasing.purchases.filter((p) => p.scope === a.scope && inviteOf(p, v.id));
    if (!c && !asked.length) return;
    return { title: v.name, party: v.name, contactId: c?.ownerId ?? asked[0].ownerId, c, closed: (!c || !!c.outcome) && asked.every((p) => p.closed) };
  }
  if (a.role === "artist") {
    const b = d.artists.bookings.find((x) => x.id === a.ref && x.scope === a.scope);
    const c = caseBy(b?.caseId);
    return b && { title: b.artist, party: b.artist, contactId: b.ownerId, c, closed: !!b.ended || !!c?.outcome };
  }
  if (a.role === "sponsor") {
    const o = d.commercial.opportunities.find((x) => x.id === a.ref && x.scope === a.scope && x.deal);
    if (!o) return;
    const c = caseBy(o.deal!.caseId);
    return { title: sponsorView(d.commercial, o).company, party: sponsorView(d.commercial, o).company, contactId: c?.ownerId ?? "commercial-lead", c, closed: !!o.deal!.ended || !!c?.outcome };
  }
  const c = caseBy(a.ref);
  return c && { title: c.party, party: c.party, contactId: c.ownerId, c, closed: !!c.outcome };
}
/** What staff can give access to in one episode. Finished work is left out. */
export function recordsFor(d: Sources, role: Role, scope: Scope): { id: string; label: string; name: string; email: string }[] {
  const all = {
    candidate: () => d.hiring.applications.map((x) => ({ id: x.id, label: `${candidateOf(d.hiring, x).name}, ${vacancyOf(d.hiring, x).title}`, name: candidateOf(d.hiring, x).name, email: candidateOf(d.hiring, x).email })),
    vendor: () => d.purchasing.vendors.map((v) => ({ id: v.id, label: v.name, name: v.contact, email: v.email })),
    artist: () => d.artists.bookings.map((b) => ({ id: b.id, label: `${b.artist}, ${b.code}`, name: b.contact, email: b.email })),
    sponsor: () => d.commercial.opportunities.filter((o) => o.deal).map((o) => { const x = d.commercial.accounts.find((y) => y.id === o.accountId)!; return { id: o.id, label: `${x.name}, ${o.title}`, name: x.contact, email: x.email }; }),
    partner: () => d.cases.map((c) => ({ id: c.id, label: `${c.party}, ${c.code}`, name: c.contact, email: "" })),
    "local-hero": () => d.cases.map((c) => ({ id: c.id, label: `${c.party}, ${c.code}`, name: c.contact, email: "" })),
  }[role]();
  return all.filter((x) => { const r = recordOf(d, { role, scope, ref: x.id }); return r && !r.closed; });
}

/* ---------- Invitations and access ---------- */

export type State = "invited" | "expired" | "active" | "ended";
export const STATE_LABEL: Record<State, string> = { invited: "Invited", expired: "Invitation expired", active: "Active", ended: "Ended" };
export function stateOf(a: Access, today: string): State {
  if (a.ended) return "ended";
  if (a.activated) return "active";
  return today && a.invitations.at(-1)!.until < today ? "expired" : "invited";
}
/** Whether somebody with a crew agreement can already open their own page. Nothing when nobody invited them. */
export function crewAccess(s: Portal, h: Hiring, c: Pick<Case, "id" | "scope">, today: string): State | null {
  const refs = [c.id, ...h.applications.filter((a) => a.caseId === c.id).map((a) => a.id)];
  const found = s.accesses.filter((a) => a.role === "candidate" && a.scope === c.scope && refs.includes(a.ref)).map((a) => stateOf(a, today));
  return (["active", "invited", "expired", "ended"] as const).find((x) => found.includes(x)) ?? null;
}
const DAYS = 7;
const invitation = (n: number, today: string, act: Act): Invitation => ({ n, by: act.by, at: act.at, until: addDays(today, DAYS) });
export type InviteInput = { name: string; email: string; role: Role; scope: Scope; ref: string; sections: Section[] };
/** The same email is the same person. Every record needs its own access, also for somebody who already has one. */
export function invite(d: Sources, input: InviteInput, today: string, act: Act): R {
  const s = d.portal;
  const email = input.email.trim().toLowerCase();
  const record = recordOf(d, input);
  if (!record) return "Choose what this person may see.";
  if (record.closed) return "This work is finished, so nobody new gets access.";
  if (!input.name.trim()) return "Enter a name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a full email address.";
  if (input.role === "candidate" && candidateOf(d.hiring, appById(d.hiring, input.ref)).email !== email) return "Use the email from the application. Nobody else may see it.";
  const known = s.contacts.find((c) => c.email === email);
  if (known && s.accesses.some((a) => a.contactId === known.id && a.role === input.role && a.ref === input.ref && a.scope === input.scope && !a.ended)) return `${known.name} already has this access. Send a new invitation from the list.`;
  const contact = known ?? { id: nextId("k", s.contacts), name: input.name.trim(), email };
  const access: Access = { id: nextId("e", s.accesses), contactId: contact.id, role: input.role, scope: input.scope, ref: input.ref, sections: input.role === "artist" ? input.sections : [], invitations: [invitation(1, today, act)], activated: null, ended: null };
  return { ...s, contacts: known ? s.contacts : [...s.contacts, contact], accesses: [...s.accesses, access] };
}
export function inviteAgain(s: Portal, id: string, today: string, act: Act): R {
  const a = accessById(s, id);
  if (a.ended) return "This access has ended. Invite the person again.";
  if (a.activated) return "This person is already in. No new invitation is needed.";
  return put(s, { ...a, invitations: [...a.invitations, invitation(a.invitations.length + 1, today, act)] });
}
/** `n` is the invitation the person opened. Login replaces this step later. */
export function activate(s: Portal, id: string, n: number, today: string, act: Act): R {
  const a = accessById(s, id);
  const last = a.invitations.at(-1)!;
  if (a.ended) return "This access has ended. Ask your FoN contact.";
  if (a.activated) return "This invitation was already used.";
  if (last.n !== n) return "A newer invitation replaced this one. Open the newest one.";
  if (last.until < today) return "This invitation has expired. Ask your FoN contact for a new one.";
  return put(s, { ...a, activated: act.at });
}
/** Ends one access. The same person keeps everything else. */
export function endAccess(s: Portal, id: string, reason: string, act: Act): R {
  const a = accessById(s, id);
  if (a.ended) return "This access has already ended.";
  if (!reason.trim()) return "Say why it ends.";
  return put(s, { ...a, ended: { reason: reason.trim(), ...act } });
}
export function setSections(s: Portal, id: string, sections: Section[]): R {
  const a = accessById(s, id);
  return a.role === "artist" && !a.ended ? put(s, { ...a, sections }) : "Only the access to a booking can be limited to some parts.";
}

/* ---------- Arrival ---------- */

const PLAN = "Venue and access plan";
/** What the venue side has sent, for the readiness screen. A version that waits or was returned does not replace the accepted one. */
export const fromLocalHero = (cases: Case[], scope: Scope) => cases.filter((c) => c.typeId === "local-hero" && c.scope === scope && c.outcome?.kind !== "cancelled").flatMap((c) =>
  [PLAN, "Permits and insurance", "Local crew list"].flatMap((title) => { const i = itemNamed(c, title); const r = i && acceptedRevision(i); return i ? [{ id: `${c.id} ${i.id}`, caseId: c.id, party: c.party, title, state: itemState(i), due: i.due, accepted: r ? { n: r.n, link: r.link } : null }] : []; }));
/** The plan in force in this episode: the newest one that FoN accepted. A reopened plan does not count. */
export function planOf(cases: Case[], scope: Scope) {
  const plans = cases.filter((c) => c.typeId === "local-hero" && c.scope === scope && c.outcome?.kind !== "cancelled").flatMap((c) => {
    const item = itemNamed(c, PLAN);
    const r = item && !item.waived ? acceptedRevision(item) : undefined;
    return r && itemState(item!) !== "waived" ? [{ key: `${c.id}:${r.n}`, n: r.n, text: r.text, link: r.link, at: r.decisions.at(-1)!.at }] : [];
  });
  return plans.toSorted((a, b) => a.at.localeCompare(b.at)).at(-1) ?? null;
}
export const arrivalOf = (s: Portal, scope: Scope) => s.arrivals.findLast((x) => x.scope === scope);
/** Changes with the text and with the plan, so an earlier "I have read it" never covers a newer one. */
export const arrivalKey = (x: Arrival, plan: ReturnType<typeof planOf>) => `${x.scope}|${x.n}|${plan?.key ?? "none"}`;
export function writeArrival(d: Sources, scope: Scope, seen: number, text: string, act: Act): R {
  const last = arrivalOf(d.portal, scope);
  const plan = planOf(d.cases, scope)?.key ?? "";
  if ((last?.n ?? 0) !== seen) return `Version ${last!.n} was written in the meantime. Read that one first.`;
  if (!text.trim()) return "Write how people get in.";
  if (last && last.text === text.trim() && last.plan === plan) return "Nothing changed.";
  return { ...d.portal, arrivals: [...d.portal.arrivals, { scope, n: seen + 1, text: text.trim(), plan, ...act }] };
}
/** The day sheet that FoN sent last. */
function sheetOf(d: Sources, a: Access) {
  const c = a.role === "artist" && has(a, "show") ? recordOf(d, a)?.c : undefined;
  const last = c && itemNamed(c, "Day sheet")?.revisions.at(-1);
  return last && { key: `sheet|${a.ref}|${last.n}`, n: last.n, text: last.text, at: last.at };
}
/** "I have read it", for the arrival instructions or a day sheet. It counts for that version only. */
export function confirmRead(d: Sources, id: string, key: string, act: Act): R {
  const a = accessById(d.portal, id);
  const x = arrivalOf(d.portal, a.scope);
  if (stateOf(a, "") !== "active" || recordOf(d, a)?.closed !== false) return "There is nothing to confirm.";
  const current = [x && needsArrival(d, a) ? arrivalKey(x, planOf(d.cases, a.scope)) : "", sheetOf(d, a)?.key ?? ""].filter(Boolean);
  if (!current.includes(key)) return "This changed in the meantime. Read the new version.";
  if (d.portal.confirmed.some((c) => c.accessId === id && c.key === key)) return "You already confirmed this.";
  return { ...d.portal, confirmed: [...d.portal.confirmed, { ...tag("q", d.portal.confirmed), accessId: id, key, at: act.at }] };
}
/** People who come to the site: hired crew, suppliers with an order, agreed artists, and the Local Hero who opens the site at those times. */
function needsArrival(d: Sources, a: Access): boolean {
  const r = recordOf(d, a);
  if (!r || r.closed) return false;
  if (a.role === "candidate") return !!r.c;
  if (a.role === "vendor") return !!r.c || d.purchasing.orders.some((o) => o.vendorId === a.ref && o.scope === a.scope && !o.cancelled);
  if (a.role === "artist") return !!deal(bookingById(d.artists, a.ref)) && (has(a, "travel") || has(a, "show"));
  return a.role === "local-hero" && !!r.c;
}
/** Everybody with access who has to read the instructions, and since when they have. */
export function arrivalList(d: Sources, scope: Scope) {
  const x = arrivalOf(d.portal, scope);
  const key = x && arrivalKey(x, planOf(d.cases, scope));
  return d.portal.accesses.filter((a) => a.scope === scope && !a.ended && needsArrival(d, a)).map((a) => ({ access: a, contact: contactOf(d.portal, a), at: d.portal.confirmed.find((c) => c.accessId === a.id && c.key === key)?.at ?? "" }));
}

/* ---------- Applications from the portal ---------- */

export const saveDraft = (s: Portal, draft: Draft): Portal => ({ ...s, drafts: [...s.drafts.filter((x) => x.contactId !== draft.contactId || x.vacancyId !== draft.vacancyId), draft] });
/** The person is already in, so a new application needs no new invitation. */
export function addApplication(s: Portal, contactId: string, application: Application, scope: Scope, today: string, act: Act): Portal {
  const access: Access = { id: nextId("e", s.accesses), contactId, role: "candidate", scope, ref: application.id, sections: [], invitations: [invitation(1, today, act)], activated: act.at, ended: null };
  return { ...s, accesses: [...s.accesses, access], drafts: s.drafts.filter((x) => x.contactId !== contactId || x.vacancyId !== application.vacancyId) };
}

/** For somebody who is in already. Their name and email come from the access, never from the form. */
export function applyAgain(d: Sources, accessId: string, draft: Draft, today: string, act: Act): { hiring: Hiring; portal: Portal } | string {
  const s = d.portal, access = s.accesses.find((a) => a.id === accessId);
  if (!access || stateOf(access, today) !== "active") return "Your access has ended.";
  const vacancy = d.hiring.vacancies.find((v) => v.id === draft.vacancyId);
  if (!vacancy) return "This role does not take applications now.";
  const { name, email } = contactOf(s, access);
  const hiring = apply(d.hiring, { ...draft, name, email }, today, act);
  return typeof hiring === "string" ? hiring : { hiring, portal: addApplication(s, access.contactId, hiring.applications.at(-1)!, vacancy.scope, today, act) };
}

/* ---------- What one person sees ---------- */

const has = (a: Pick<Access, "sections">, section: Section) => !a.sections.length || a.sections.includes(section);
/** `place` is the part of the page where the work is done. */
export type Todo = { id: string; text: string; due: string | null; place: string };

function limited(view: OutsideView, a: Access): OutsideView & { talks: boolean } {
  if (!a.sections.length) return { ...view, talks: true };
  const titles = SECTIONS.filter((x) => has(a, x.id)).flatMap((x) => x.items as readonly string[]);
  const talks = has(a, "messages");
  // The count covers the whole case, so a person with a part of it does not get it.
  return { ...view, progress: null, items: view.items.filter((i) => titles.includes(i.title)).map((i) => ({ ...i, waitsFor: titles.includes(i.waitsFor) ? i.waitsFor : i.waitsFor && "Another answer" })), messages: talks ? view.messages : [], documents: talks ? view.documents : [], talks };
}
/** The work of a person in a case that nothing else holds up. */
export const openItems = (view: OutsideView) => (view.closed ? [] : view.items.filter((i) => i.side === "them" && !i.later && !i.waitsFor && (i.state === "requested" || i.state === "returned")));

const paid = (f: Finance, key: string) => f.payments.filter((p) => p.key === key && !p.failed).map((p) => ({ id: p.id, date: p.date, amount: p.amount, currency: p.currency }));

/** The other places this person can switch to. */
export const accessesOf = (d: Sources, contactId: string, today: string) => d.portal.accesses.filter((a) => a.contactId === contactId && !a.ended).flatMap((a) => {
  const r = recordOf(d, a);
  return r ? [{ id: a.id, role: a.role, state: stateOf(a, today), title: r.title, episode: d.episodes.find((e) => e.id === a.scope)?.name ?? "FoN", n: a.invitations.at(-1)!.n, until: a.invitations.at(-1)!.until, contact: personName(r.contactId) }] : [];
});

/** Null for a wrong, ended or unused access. The page says the same in every case, so it never tells whether a record exists. */
export function portalView(d: Sources, accessId: string, contactId: string, today: string, now: string) {
  const a = d.portal.accesses.find((x) => x.id === accessId && x.contactId === contactId);
  const r = a && recordOf(d, a);
  if (!a || !r || stateOf(a, today) !== "active") return null;
  const e = d.episodes.find((x) => x.id === a.scope);
  const work = r.c && { ...limited(outsideView(r.c), a), id: r.c.id };
  const x = arrivalOf(d.portal, a.scope);
  const plan = planOf(d.cases, a.scope);
  const reads = needsArrival(d, a);
  const key = x ? arrivalKey(x, plan) : "";
  const arrival = x && reads ? { key, text: x.text, at: x.at, plan: plan && { n: plan.n, text: plan.text, link: plan.link }, confirmed: d.portal.confirmed.find((c) => c.accessId === a.id && c.key === key)?.at ?? "" } : null;
  const role = roleView(d, a, r, today, now);
  const todo: Todo[] = [
    ...role.todo,
    ...(work ? openItems(work).map((i): Todo => ({ id: i.id, text: `${i.state === "returned" ? "Correct" : "Send"}: ${i.title}`, due: i.due, place: "work" })) : []),
    ...(arrival && !arrival.confirmed ? [{ id: "arrival", text: "Confirm the arrival instructions", due: null, place: "arrival" }] : []),
  ].toSorted((p, q) => (p.due ?? "9999").localeCompare(q.due ?? "9999"));
  return {
    id: a.id, role: a.role, title: r.title, closed: r.closed, contact: personName(r.contactId), parts: a.sections.length ? SECTIONS.filter((s) => has(a, s.id)).map((s) => s.label) : [],
    event: { name: e?.name ?? "FoN", city: e?.city ?? "", date: e?.date ?? null, venue: a.role === "local-hero" ? { name: e?.venue ?? "", contact: e?.venueContact ?? "", producer: personName(e?.ownerId || null) } : null },
    todo: r.closed ? [] : todo, work: work ?? null, arrival, candidate: role.candidate, supplier: role.supplier, artist: role.artist, scope: role.scope, sponsor: role.sponsor,
  };
}
export type PortalView = NonNullable<ReturnType<typeof portalView>>;

function roleView(d: Sources, a: Access, r: Found, today: string, now: string) {
  const none = { todo: [] as Todo[], candidate: null, supplier: null, artist: null, scope: null, sponsor: null };
  if (a.role === "candidate") return { ...none, ...candidateSide(d, a, r, today, now) };
  if (a.role === "vendor") return { ...none, ...supplierSide(d, a) };
  if (a.role === "artist") return { ...none, ...artistSide(d, a) };
  if (a.role === "sponsor") {
    const seen = sponsorView(d.commercial, opportunity(d.commercial, a.ref));
    const todo = seen.benefits.filter((b) => { const p = b.proofs.at(-1); return !b.done && p && !p.answer; }).map((b): Todo => ({ id: b.id, text: `Check the proof: ${b.title}`, due: null, place: "benefits" }));
    return { ...none, todo, sponsor: { ...seen, id: a.ref } };
  }
  return { ...none, scope: scopeSide(d, a) };
}
function candidateSide(d: Sources, a: Access, r: Found, today: string, now: string) {
  const app = appById(d.hiring, a.ref);
  const seen = candidateView(d.hiring, app, now);
  const shifts = (r.closed || !r.c ? [] : d.hiring.shifts.filter((s) => s.caseId === r.c!.id && s.scope === a.scope)).toSorted((x, y) => x.start.localeCompare(y.start)).map((s) => {
    const h = d.hiring.hours.find((x) => x.shiftId === s.id && x.caseId === r.c!.id);
    return { id: s.id, role: s.role, worksite: s.worksite, start: s.start, end: s.end, zone: s.zone, begun: !!now && momentOf(s.start, s.zone) <= Date.parse(now), hours: h ? { start: h.start, end: h.end, pause: h.pause, expenses: h.expenses, receipt: h.receipt, note: h.note, state: h.state, reason: h.reason } : null };
  });
  const mine = d.hiring.applications.filter((x) => x.candidateId === app.candidateId && !["declined", "withdrawn"].includes(x.stage)).map((x) => x.vacancyId);
  const person = candidateOf(d.hiring, app);
  const jobs = today ? d.hiring.vacancies.filter((v) => isOpen(v, today) && !mine.includes(v.id)).map((v) => ({ id: v.id, job: publicJob(v), draft: d.portal.drafts.find((x) => x.contactId === a.contactId && x.vacancyId === v.id) ?? null })) : [];
  const todo: Todo[] = [
    ...(seen.offer && seen.offer.answer === null ? [{ id: "offer", text: "Answer the offer", due: null, place: "application" }] : []),
    ...(seen.times.length && !seen.interview ? [{ id: "interview", text: "Choose a time for the interview", due: null, place: "application" }] : []),
    ...shifts.filter((s) => s.begun && (!s.hours || s.hours.state === "returned")).map((s) => ({ id: s.id, text: `${s.hours ? "Correct" : "Enter"} your hours, ${formatDate(s.start.slice(0, 10))}`, due: null, place: "shifts" })),
  ];
  return { todo, candidate: { id: app.id, contactId: a.contactId, seen, shifts, jobs, name: person.name, email: person.email, phone: person.phone, paid: paid(d.finance, `crew:${app.id}`) } };
}
function supplierSide(d: Sources, a: Access) {
  const s = d.purchasing;
  const list = s.purchases.filter((p) => p.scope === a.scope && inviteOf(p, a.ref)).map((p) => ({ id: p.id, seen: vendorView(s, p, a.ref) }));
  const papers = currentDocuments(vendorById(s, a.ref)).map((x) => ({ id: x.id, title: x.title, link: x.link, until: x.until, state: x.review ? (x.review.ok ? "checked" as const : "returned" as const) : "new" as const, note: x.review && !x.review.ok ? x.review.note : "" }));
  const todo = [...papers.filter((x) => x.state === "returned").map((x): Todo => ({ id: `${x.id} paper`, text: `Send a new version: ${x.title}`, due: null, place: "papers" })), ...list.flatMap(({ id, seen }): Todo[] => [
    ...(seen.mayQuote && !seen.quote ? [{ id: `${id} quote`, text: `Send a quote: ${seen.title}`, due: seen.deadline, place: id }] : []),
    ...(seen.mayQuote && seen.quote && seen.quote.spec < seen.spec ? [{ id: `${id} new`, text: `The request changed, send a new quote: ${seen.title}`, due: seen.deadline, place: id }] : []),
    ...(seen.wanted ? [{ id: `${id} change`, text: `Send a changed quote: ${seen.title}`, due: seen.wanted.until, place: id }] : []),
    ...seen.orders.filter((o) => !o.answer && !o.cancelled).map((o) => ({ id: `${o.id} answer`, text: `Confirm order ${o.code}, version ${o.n}`, due: null, place: id })),
    ...seen.orders.flatMap((o) => o.problems.filter((x) => !x.resolution && !x.proposal).map((x) => ({ id: `${o.id} ${x.id}`, text: `Propose a solution: ${x.quantity} × ${x.item}`, due: x.due, place: id }))),
  ])];
  const payments = s.orders.filter((o) => o.vendorId === a.ref && o.scope === a.scope && current(o)).flatMap((o) => paid(d.finance, `order:${o.id}`).map((p) => ({ ...p, order: o.code })));
  return { todo, supplier: { vendorId: a.ref, list, papers, payments } };
}
function artistSide(d: Sources, a: Access) {
  const seen = artistView(d.artists, bookingById(d.artists, a.ref));
  const [money, press] = [has(a, "money"), has(a, "press")];
  const offer = money ? seen.offer : null;
  const approvals = press ? seen.approvals : [];
  const todo: Todo[] = [
    ...(offer && offer.from === "fon" && !offer.answer ? [{ id: "offer", text: `Answer offer version ${offer.n}`, due: offer.terms.expires, place: "offer" }] : []),
    ...approvals.filter((x) => !x.answer).map((x) => ({ id: x.id, text: `Approve or return: ${x.title}`, due: null, place: "approvals" })),
  ];
  const sheet = sheetOf(d, a);
  const read = sheet && d.portal.confirmed.find((c) => c.accessId === a.id && c.key === sheet.key)?.at;
  if (sheet && !read) todo.push({ id: "sheet", text: `Confirm day sheet version ${sheet.n}`, due: null, place: "sheet" });
  return { todo, artist: { sheet: sheet ? { ...sheet, confirmed: read ?? "" } : null, id: a.ref, code: seen.code, set: seen.set, moved: seen.moved, money, press, offer, approvals, paid: money ? paid(d.finance, `artist:${a.ref}`) : [] } };
}
/** Their own agreement, and for a Local Hero the days on site. Names of artists stay out of the times, because they may not be public yet. */
function scopeSide(d: Sources, a: Access) {
  const v = agreementOf(d.commercial, a.ref)?.versions.at(-1);
  const last = a.role === "local-hero" ? d.production.releases.findLast((x) => x.scope === a.scope) : undefined;
  const times = (last?.items ?? []).filter((i) => ["build", "doors", "curfew", "strike"].includes(i.kind)).map((i) => ({ id: i.id, what: kindLabel(i.kind), stage: i.stage, start: i.start, end: i.end, zone: i.zone }));
  // The frozen copy only: the worksheet names other partners and staff.
  const annex = annexFor(d.commercial, a.ref);
  return { annex: annex ? { n: annex.n, name: annex.name, rows: annex.rows, at: annex.at } : null, agreement: v ? { n: v.n, name: v.name, from: v.from, share: v.share, duties: v.duties, extra: v.extra, decides: v.decides } : null, times, timesN: last?.n ?? 0 };
}

/* ---------- What waits for staff ---------- */

export type PortalStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; role: Role };
export function portalSteps(d: Sources, today: string, personId: string): PortalStep[] {
  const each = d.portal.accesses.filter((a) => !a.ended).flatMap((a): PortalStep[] => {
    const r = recordOf(d, a);
    const step = { title: `${contactOf(d.portal, a).name}${r ? `, ${r.title}` : ""}`, scope: a.scope, // Somebody who applied for another role made that access themselves.
      ownerId: a.invitations.at(-1)!.by === PARTY ? r?.contactId ?? "" : a.invitations.at(-1)!.by, role: a.role };
    if (!r || r.closed) return [{ ...step, id: `${a.id} end`, text: "The work is finished. End the access" }];
    return stateOf(a, today) === "expired" ? [{ ...step, id: `${a.id} again`, text: "An invitation was not used in time" }] : [];
  });
  const arrivals = [...new Set(d.portal.arrivals.map((x) => x.scope))].flatMap((scope): PortalStep[] => {
    const x = arrivalOf(d.portal, scope)!;
    const step = { title: "Arrival instructions", scope, ownerId: x.by, role: "vendor" as Role };
    const open = arrivalList(d, scope).filter((y) => !y.at).length;
    return [
      ...(x.plan !== (planOf(d.cases, scope)?.key ?? "") ? [{ ...step, id: `${scope} plan`, text: "The venue plan changed. Check what people were told" }] : []),
      ...(open ? [{ ...step, id: `${scope} open`, text: `${open} ${open === 1 ? "person has" : "people have"} not confirmed how to arrive` }] : []),
    ];
  });
  return [...each, ...arrivals].filter((x) => !personId || x.ownerId === personId);
}
