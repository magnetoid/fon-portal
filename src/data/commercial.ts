/**
 * Sponsors and partners. One company has one record and one owner; every episode gets its own opportunity.
 * A proposal version never changes. A won deal keeps a copy of the version it came from.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import { finish, itemNamed, itemState, openCase, type Act, type Case } from "./cases";
import { toCsv } from "./csv";
import type { Episode } from "./setup";
import { addDays, createItem, formatDate, personName, safeLink, type Scope, type WorkItem } from "./work";
import type { Sheet } from "./worksheet";

/** One relationship owner for the whole company, whatever the episode. */
export type Account = { id: string; name: string; parent: string; aliases: string; domain: string; contact: string; email: string; ownerId: string };
export const STAGES = [
  { id: "backlog", label: "Backlog" }, { id: "contacted", label: "Contacted" }, { id: "qualified", label: "Qualified" }, { id: "deck", label: "Deck requested" }, { id: "review", label: "Proposal in review" },
  { id: "sent", label: "Proposal sent" }, { id: "negotiation", label: "Negotiation" }, { id: "won", label: "Won" }, { id: "lost", label: "Lost" }, { id: "paused", label: "Paused" },
] as const;
export type Stage = (typeof STAGES)[number]["id"];
export const stageLabel = (id: Stage) => STAGES.find((s) => s.id === id)!.label;
/** The other stages follow from a request, a proposal or a decision, so nobody can pick them by hand. */
export const BY_HAND: Stage[] = ["backlog", "contacted", "qualified", "negotiation"];

export type Placement = { id: string; scope: Scope; name: string; site: string; total: number };
export type Line = { placementId: string; quantity: number };
/** Money, goods in exchange and services stay apart, because only money can be invoiced. */
export type Amounts = { cash: number; contra: number; inKind: number };
export const CHECKS = ["Names and event facts", "Audience numbers have a source", "Benefits match the package", "Prices, tax and validity", "Rights for photos and logos", "Contact and next step"];
export type Proposal = Amounts & {
  n: number; by: string; at: string; link: string; lines: Line[]; validUntil: string | null;
  /** `checks` is what the person looked at. Older reviews do not say. */
  review: null | { ok: boolean; note: string; by: string; at: string; checks?: string[] }; sent: { to: string; by: string; at: string }[];
};
export type Payment = { id: string; label: string; amount: number; when: "signed" | "delivered" | "date"; due: string | null };
export type Proof = { n: number; link: string; by: string; at: string; checked: null | { by: string; at: string }; answer: null | "accepted" | "changes"; note: string; answeredAt?: string };
export type Benefit = { id: string; placementId: string; title: string; quantity: number; due: string | null; ownerId: string; proofs: Proof[]; waived: string };
export type Deal = { n: number; by: string; at: string; caseId: string; benefits: Benefit[]; payments: Payment[]; ended: string };
export type Opportunity = {
  id: string; code: string; accountId: string; scope: Scope; title: string; stage: Stage; value: number; currency: string;
  /** What the sponsor sells. `exclusive` promises that no rival gets a place in the same episode. */
  category: string; exclusive: boolean; next: string; due: string | null; reason: string;
  notes: { id: string; by: string; at: string; text: string }[]; decks: string[]; proposals: Proposal[]; hold: { lines: Line[]; until: string } | null; deal: Deal | null;
};
export type ScopeVersion = { n: number; by: string; at: string; name: string; from: string | null; share: number | null; duties: string[]; extra: string[]; decides: string };
/** The agreed scope of one partner, tied to its case. */
export type Agreement = { id: string; caseId: string; versions: ScopeVersion[] };
export type Intake = { id: string; scope: Scope; organisation: string; email: string; duties: string[]; text: string; at: string; caseId: string | null; closed: string };
export type Guest = { id: string; scope: Scope; name: string; type: string; needs: string; ownerId: string; state: "new" | "arranged" | "declined"; note: string };
export type Commercial = { accounts: Account[]; opportunities: Opportunity[]; placements: Placement[]; agreements: Agreement[]; intakes: Intake[]; guests: Guest[]; /** Missing in what a browser saved earlier. */ joins?: Join[]; sheets?: Sheet[] };
/** Two records of one company, made one. The other record stays whole in here, so a wrong join can be taken back. */
export type Join = { id: string; keep: string; other: Account; moved: string[]; names: string[]; filled: Filled[]; why: string; by: string; at: string; undone: null | { why: string; by: string; at: string } };
const FILL = ["parent", "domain", "contact", "email"] as const;
type Filled = (typeof FILL)[number];
export type R = Commercial | string;

const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
const nextId = (letter: string, list: { id: string }[]) => `${letter}${Math.max(0, ...list.map((x) => Number(x.id.slice(1)))) + 1}`;
export const accountOf = (s: Commercial, o: Pick<Opportunity, "accountId">) => s.accounts.find((a) => a.id === o.accountId)!;
export const opportunity = (s: Commercial, id: string) => s.opportunities.find((o) => o.id === id)!;
const put = (s: Commercial, o: Opportunity): Commercial => ({ ...s, opportunities: swap(s.opportunities, o) });
const log = (o: Opportunity, act: Act, text: string): Opportunity => ({ ...o, notes: [...o.notes, { id: `n${o.notes.length + 1}`, ...act, text }] });
const isEmail = (x: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.trim());
export const isOpen = (o: Opportunity) => o.stage !== "won" && o.stage !== "lost";
const settled = (o: Opportunity) => (o.deal!.ended ? "This deal has ended. Open a new opportunity." : "This deal is won. Changes go through its case.");

/* ---------- Accounts ---------- */

const LEGAL = /\b(ltd|limited|llc|inc|gmbh|ag|sa|srl|sl|bv|lda|plc|doo|co|company|group|the)\b/g;
/** "Sunny Drinks, Lda." and "sunny-drinks" are the same company. */
export const plainName = (name: string) => { const all = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f.]/g, "").replace(/[^\p{L}\p{N}]+/gu, " "); return (all.replace(LEGAL, " ").replace(/\s+/g, "") || all.replace(/\s+/g, "")); };
export const plainDomain = (text: string) => text.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "");
/** Everybody checks this before contact: name, other names, parent company and website. */
export function sameCompany(s: Commercial, input: { name: string; domain?: string; aliases?: string }, exceptId = ""): Account | undefined {
  const names = (a: { name: string; aliases?: string }) => [a.name, ...(a.aliases ?? "").split(",")].map(plainName).filter(Boolean);
  const mine = names(input);
  const domain = plainDomain(input.domain ?? "");
  // The website of a joined record still leads to the company that was kept.
  const sites = (a: Account): string[] => [plainDomain(a.domain), ...joinsOf(s, a.id).flatMap((j) => sites(j.other))];
  return s.accounts.find((a) => a.id !== exceptId && (names(a).some((n) => mine.includes(n)) || (!!domain && sites(a).includes(domain))));
}
/** Same family, but a different company: worth asking its owner first. */
export const relatedCompanies = (s: Commercial, name: string) => { const n = plainName(name); return n.length < 3 ? [] : s.accounts.filter((a) => plainName(a.name) !== n && ([a.name, a.parent, a.aliases].some((x) => x && plainName(x).includes(n)))); };
export const emptyAccount = (ownerId: string): Account => ({ id: "", name: "", parent: "", aliases: "", domain: "", contact: "", email: "", ownerId });
export function saveAccount(s: Commercial, input: Account): R {
  if (!input.name.trim()) return "Enter the company.";
  if (input.email.trim() && !isEmail(input.email)) return "Enter a full email address.";
  const same = sameCompany(s, input, input.id);
  if (same) return `${same.name} is already here. ${personName(same.ownerId)} owns the relationship.`;
  return { ...s, accounts: swap(s.accounts, { ...input, name: input.name.trim(), email: input.email.trim(), domain: plainDomain(input.domain), id: input.id || nextId("a", [...s.accounts, ...(s.joins ?? []).map((j) => j.other)]) }) };
}
/** The whole relationship moves, and every open opportunity remembers why. */
export function handOffAccount(s: Commercial, id: string, to: string, why: string, act: Act): R {
  const a = s.accounts.find((x) => x.id === id)!;
  if (a.ownerId === to) return `${personName(to)} already owns this relationship.`;
  if (!why.trim()) return "Say why the owner changes.";
  const text = `${personName(a.ownerId)} handed the relationship to ${personName(to)}: ${why.trim()}`;
  return { ...s, accounts: swap(s.accounts, { ...a, ownerId: to }), opportunities: s.opportunities.map((o) => (o.accountId === id && isOpen(o) ? log(o, act, text) : o)) };
}

/* ---------- Two records of one company ---------- */

export const joinsOf = (s: Commercial, id: string) => (s.joins ?? []).filter((j) => j.keep === id && !j.undone);
const MAIL = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|proton|protonmail|gmx|sapo|mail)\./;
const mailSite = (a: Account) => { const site = a.email.toLowerCase().split("@")[1] ?? ""; return MAIL.test(site) ? "" : site; };
/** Only a hint: a name inside the other name, or the same address. A parent company is another company, and so is a pair somebody separated. */
export function maybeSameAccounts(s: Commercial, a: Account): Account[] {
  const name = plainName(a.name);
  const family = (x: Account, y: Account) => !!x.parent && plainName(x.parent) === plainName(y.name);
  return s.accounts.filter((b) => {
    if (b.id === a.id || family(a, b) || family(b, a) || (s.joins ?? []).some((j) => j.undone && [j.keep, j.other.id].includes(a.id) && [j.keep, j.other.id].includes(b.id))) return false;
    const other = plainName(b.name);
    const [short, long] = name.length < other.length ? [name, other] : [other, name];
    const sites = [plainDomain(b.domain), mailSite(b)].filter(Boolean);
    return (short.length > 3 && long.includes(short)) || [plainDomain(a.domain), mailSite(a)].some((x) => sites.includes(x));
  });
}
const aliasList = (a: Account) => a.aliases.split(",").map((x) => x.trim()).filter(Boolean);
/** The kept company keeps its own details and its owner. The other one only fills what is empty, and brings its names and opportunities. */
export function joinAccounts(s: Commercial, keepId: string, otherId: string, why: string, act: Act): R {
  const keep = s.accounts.find((a) => a.id === keepId);
  const other = s.accounts.find((a) => a.id === otherId);
  if (!keep || !other || keep === other) return "Choose two companies.";
  if (!why.trim()) return "Say how you know that they are one company.";
  const known = [keep.name, ...aliasList(keep)].map(plainName);
  // A comma in a name would split it in two.
  const names = [other.name.replace(/,/g, " ").replace(/\s+/g, " "), ...aliasList(other)].filter((x, i, all) => !known.includes(plainName(x)) && all.findIndex((y) => plainName(y) === plainName(x)) === i);
  const filled = FILL.filter((k) => !keep[k].trim() && other[k].trim());
  const kept: Account = { ...keep, ...Object.fromEntries(filled.map((k) => [k, other[k]])), aliases: [...aliasList(keep), ...names].join(", ") };
  const moved = s.opportunities.filter((o) => o.accountId === otherId).map((o) => o.id);
  const text = `${other.name} was joined into ${keep.name}${other.ownerId === keep.ownerId ? "" : `, and ${personName(keep.ownerId)} took over from ${personName(other.ownerId)}`}: ${why.trim()}`;
  return {
    ...s, accounts: swap(s.accounts, kept).filter((a) => a.id !== otherId),
    opportunities: s.opportunities.map((o) => (moved.includes(o.id) ? log({ ...o, accountId: keepId }, act, text) : o)),
    joins: [...(s.joins ?? []), { id: nextId("j", s.joins ?? []), keep: keepId, other, moved, names, filled, why: why.trim(), ...act, undone: null }],
  };
}
/** The other record comes back as it was, with the opportunities it brought. What was opened after the join stays. */
export function separateAccounts(s: Commercial, joinId: string, why: string, act: Act): R {
  const j = (s.joins ?? []).find((x) => x.id === joinId);
  const keep = s.accounts.find((a) => a.id === j?.keep);
  if (!j || j.undone || !keep) return "These two are already separate.";
  if (!why.trim()) return "Say why they are two companies.";
  const back: Account = { ...keep, ...Object.fromEntries(j.filled.filter((k) => keep[k] === j.other[k]).map((k) => [k, ""])), aliases: aliasList(keep).filter((x) => !j.names.includes(x)).join(", ") };
  const next: Commercial = { ...s, accounts: swap(s.accounts, back), joins: s.joins!.map((x) => (x.id === joinId ? { ...x, undone: { why: why.trim(), ...act } } : x)) };
  const taken = sameCompany(next, j.other);
  if (taken) return `${taken.name} uses the name or the website of ${j.other.name} now. Change that first.`;
  return { ...next, accounts: [...next.accounts, j.other], opportunities: s.opportunities.map((o) => (j.moved.includes(o.id) ? log({ ...o, accountId: j.other.id }, act, `${j.other.name} was separated from ${keep.name}: ${why.trim()}`) : o)) };
}
/** Open opportunities with one name in one episode: after a join, one of them is probably extra. */
export const doubledOpportunities = (s: Commercial, a: string, b: string) => s.opportunities.filter((o) => isOpen(o) && o.accountId === a).flatMap((o) => s.opportunities.filter((x) => isOpen(x) && x.accountId === b && x.scope === o.scope && x.title.toLowerCase() === o.title.toLowerCase()).map((x) => [o, x] as const));

/* ---------- Opportunities ---------- */

export type NewOpportunity = { accountId: string; scope: Scope; title: string };
export function addOpportunity(s: Commercial, input: NewOpportunity, act: Act): R {
  if (!s.accounts.some((a) => a.id === input.accountId)) return "Choose the company.";
  const title = input.title.trim() || "Sponsorship";
  const same = s.opportunities.find((o) => isOpen(o) && o.accountId === input.accountId && o.scope === input.scope && o.title.toLowerCase() === title.toLowerCase());
  if (same) return `This opportunity is already open: ${same.code}.`;
  const id = nextId("o", s.opportunities);
  return put(s, log({ ...input, title, id, code: `S-${id.slice(1).padStart(3, "0")}`, stage: "backlog", value: 0, currency: "EUR", category: "", exclusive: false, next: "", due: null, reason: "", notes: [], decks: [], proposals: [], hold: null, deal: null }, act, "Opened the opportunity"));
}
/** The add row: a new name makes the company and its opportunity in one step. A known name stops with its owner. */
export function claim(s: Commercial, name: string, scope: Scope, act: Act): R {
  const next = saveAccount(s, { ...emptyAccount(act.by), name });
  return typeof next === "string" ? next : addOpportunity(next, { accountId: next.accounts.at(-1)!.id, scope, title: "" }, act);
}
export type OpportunityChange = Partial<Pick<Opportunity, "title" | "value" | "currency" | "category" | "exclusive" | "next" | "due">>;
export function editOpportunity(s: Commercial, id: string, change: OpportunityChange, today: string): R {
  const o = opportunity(s, id);
  if (o.deal) return settled(o);
  const next = { ...o, ...change };
  if (!next.title.trim()) return "Enter what this is about.";
  if (!(next.value >= 0)) return "The value cannot be below zero.";
  if (change.currency && change.currency !== o.currency && o.proposals.length) return "A proposal already uses this currency.";
  if ((change.category !== undefined || change.exclusive !== undefined) && liveHold(next, today)) { const rival = rivalOf(s, next, today); if (rival) return rivalText(s, rival); }
  return put(s, { ...next, title: next.title.trim() });
}
export function setStage(s: Commercial, id: string, stage: Stage, act: Act): R {
  const o = opportunity(s, id);
  if (o.deal) return settled(o);
  if (!BY_HAND.includes(stage)) return "This stage follows from a request, a proposal or a decision.";
  return o.stage === stage ? s : put(s, log({ ...o, stage, reason: "" }, act, `Moved to ${stageLabel(stage)}`));
}
export function addNote(s: Commercial, id: string, text: string, act: Act): R {
  return text.trim() ? put(s, log(opportunity(s, id), act, text.trim())) : "Write something first.";
}
/** A lost or paused opportunity gives its held places back. */
export function stop(s: Commercial, id: string, kind: "lost" | "paused", reason: string, contactAgain: string | null, today: string, act: Act): R {
  const o = opportunity(s, id);
  if (o.deal) return settled(o);
  if (!reason.trim()) return kind === "lost" ? "Say why it was lost." : "Say why it waits.";
  if (kind === "paused" && (!contactAgain || contactAgain <= today)) return "Choose a later day for the next contact.";
  return put(s, log({ ...o, stage: kind, reason: reason.trim(), hold: null, due: contactAgain, next: kind === "paused" ? "Contact again" : "" }, act, `${kind === "lost" ? "Lost" : `Paused until ${formatDate(contactAgain!)}`}: ${reason.trim()}`));
}

/** One request is one task for Creative. A second one waits until the first deck is finished. */
export function requestDeck(s: Commercial, work: WorkItem[], id: string, input: { objective: string; due: string | null; ownerId: string }, act: Act): { commercial: Commercial; task: WorkItem } | string {
  const o = opportunity(s, id);
  if (!isOpen(o)) return "This opportunity is closed.";
  const open = work.find((w) => o.decks.includes(w.id) && w.status !== "done");
  if (open) return `The deck was already requested. ${personName(open.ownerId)} has the task${open.due ? `, due ${formatDate(open.due)}` : ""}.`;
  if (!input.objective.trim()) return "Say what the deck has to achieve.";
  if (!input.due) return "Choose the day you need it.";
  const account = accountOf(s, o);
  const taskId = `deck-${o.id}-${o.decks.length + 1}`;
  const task = createItem(taskId, { type: "task", title: `Sponsorship deck for ${account.name}`, scope: o.scope, department: "Creative", ownerId: input.ownerId, status: "requested", due: input.due, brief: `${input.objective.trim()}\n\nOpportunity ${o.code}, ${o.title}.` });
  return { commercial: put(s, log({ ...o, decks: [...o.decks, taskId], stage: ["backlog", "contacted", "qualified", "paused"].includes(o.stage) ? "deck" : o.stage }, act, `Asked ${personName(input.ownerId)} for deck ${o.decks.length + 1}`)), task };
}

/* ---------- Places, holds and exclusivity ---------- */

export function savePlacement(s: Commercial, input: Placement, today: string): R {
  if (!input.name.trim()) return "Enter the place.";
  if (!Number.isInteger(input.total) || input.total < 0) return "Enter how many there are.";
  if (s.placements.some((p) => p.id !== input.id && p.scope === input.scope && p.name.trim().toLowerCase() === input.name.trim().toLowerCase() && p.site.trim().toLowerCase() === input.site.trim().toLowerCase())) return "This place is already on the list.";
  const used = input.id ? stockOf(s, input.id, today) : null;
  if (used && input.total < used.held + used.sold) return `${used.held + used.sold} are already held or sold.`;
  return { ...s, placements: swap(s.placements, { ...input, name: input.name.trim(), site: input.site.trim(), id: input.id || nextId("p", s.placements) }) };
}
const amountIn = (lines: Line[] | undefined, id: string) => (lines ?? []).filter((l) => l.placementId === id).reduce((n, l) => n + l.quantity, 0);
export const liveHold = (o: Opportunity, today: string) => (o.hold && isOpen(o) && (!today || o.hold.until >= today) ? o.hold : null);
export const benefitDone = (b: Benefit) => !!b.waived || b.proofs.at(-1)?.answer === "accepted";
/** `exceptId` leaves one opportunity out, to see what it could take. */
export function stockOf(s: Commercial, placementId: string, today: string, exceptId = "") {
  const p = s.placements.find((x) => x.id === placementId)!;
  const others = s.opportunities.filter((o) => o.id !== exceptId && o.scope === p.scope);
  const total = (f: (o: Opportunity) => number) => others.reduce((n, o) => n + f(o), 0);
  const proposed = total((o) => (isOpen(o) ? amountIn(o.proposals.at(-1)?.lines, p.id) : 0));
  const held = total((o) => amountIn(liveHold(o, today)?.lines, p.id));
  const mine = (o: Opportunity) => (o.deal && !o.deal.ended ? o.deal.benefits.filter((b) => b.placementId === p.id && !b.waived) : []);
  const sold = total((o) => mine(o).reduce((n, b) => n + b.quantity, 0));
  const delivered = total((o) => mine(o).filter(benefitDone).reduce((n, b) => n + b.quantity, 0));
  return { proposed, held, sold, delivered, available: p.total - held - sold };
}
/** Another sponsor of the same kind who already has a hold or a deal, when one of the two was promised exclusivity. */
export const rivalOf = (s: Commercial, o: Opportunity, today: string) => {
  const kind = o.category.trim().toLowerCase();
  return kind ? s.opportunities.find((x) => x.id !== o.id && x.accountId !== o.accountId && x.scope === o.scope && x.category.trim().toLowerCase() === kind && (x.exclusive || o.exclusive) && (x.stage === "won" || !!liveHold(x, today))) : undefined;
};
const rivalText = (s: Commercial, x: Opportunity) => `${accountOf(s, x).name} already has a place for ${x.category.toLowerCase()} in this episode, and one of you was promised exclusivity.`;
function cannotTake(s: Commercial, o: Opportunity, lines: Line[], today: string): string {
  const rival = rivalOf(s, o, today);
  if (rival) return rivalText(s, rival);
  const short = lines.map((l) => ({ l, left: stockOf(s, l.placementId, today, o.id).available })).find((x) => x.left < x.l.quantity);
  return short ? `${placementName(s, short.l.placementId)}: only ${Math.max(0, short.left)} left.` : "";
}
export const placementName = (s: Commercial, id: string) => { const p = s.placements.find((x) => x.id === id); return p ? `${p.name}${p.site ? `, ${p.site}` : ""}` : "Unknown place"; };
/** Holds everything in the latest proposal, or nothing. */
export function holdPlaces(s: Commercial, id: string, until: string | null, today: string, act: Act): R {
  const o = opportunity(s, id);
  if (!isOpen(o) || o.stage === "paused") return "Only a running opportunity can hold places.";
  const lines = o.proposals.at(-1)?.lines ?? [];
  if (!lines.length) return "Add a proposal with places first.";
  if (!until || until < today) return "Choose a day that has not passed.";
  return cannotTake(s, o, lines, today) || put(s, log({ ...o, hold: { lines, until } }, act, `Held the places until ${formatDate(until)}`));
}
export const freePlaces = (s: Commercial, id: string, act: Act): Commercial => put(s, log({ ...opportunity(s, id), hold: null }, act, "Gave the held places back"));

/* ---------- Proposals ---------- */

export type ProposalInput = Amounts & Pick<Proposal, "link" | "lines" | "validUntil">;
export function addProposal(s: Commercial, id: string, seen: number, input: ProposalInput, act: Act): R {
  const o = opportunity(s, id);
  if (!isOpen(o)) return "This opportunity is closed.";
  if (o.proposals.length !== seen) return `Version ${o.proposals.length} was already added. Read it first.`;
  const link = safeLink(input.link);
  if (!link) return "Paste a full link to the presentation that starts with https://";
  const lines = input.lines.filter((l) => l.quantity > 0);
  if (!lines.length) return "Choose at least one place.";
  if (lines.some((l) => !Number.isInteger(l.quantity) || s.placements.find((p) => p.id === l.placementId)?.scope !== o.scope)) return "Choose places from this episode, in whole numbers.";
  if (![input.cash, input.contra, input.inKind].every((n) => n >= 0)) return "Amounts cannot be below zero.";
  const p: Proposal = { ...input, link, lines, n: seen + 1, ...act, review: null, sent: [] };
  // The hold was made for the earlier package, so it ends with it.
  const changed = o.hold && JSON.stringify(o.hold.lines) !== JSON.stringify(lines);
  return put(s, log({ ...o, proposals: [...o.proposals, p], stage: "review", hold: changed ? null : o.hold, value: input.cash + input.contra + input.inKind }, act, `Added proposal version ${p.n}${changed ? ". The earlier hold ended" : ""}`));
}
const changeLast = (o: Opportunity, change: Partial<Proposal>): Opportunity => ({ ...o, proposals: o.proposals.with(-1, { ...o.proposals.at(-1)!, ...change }) });
const newer = "A newer version was added. Read that one.";
export function reviewProposal(s: Commercial, id: string, n: number, ok: boolean, checks: string[], note: string, act: Act): R {
  const o = opportunity(s, id);
  const last = o.proposals.at(-1);
  if (last?.n !== n) return newer;
  if (last.review) return "This version was already reviewed.";
  if (ok && CHECKS.some((c) => !checks.includes(c))) return `Not checked yet: ${CHECKS.filter((c) => !checks.includes(c)).join(", ")}.`;
  if (!ok && !note.trim()) return "Say what should change.";
  return put(s, log(changeLast(o, { review: { ok, note: note.trim(), ...(ok ? { checks: CHECKS.filter((c) => checks.includes(c)) } : {}), ...act } }), act, ok ? `Approved proposal version ${n}` : `Returned proposal version ${n}: ${note.trim()}`));
}
export function sendProposal(s: Commercial, id: string, n: number, to: string, today: string, act: Act): R {
  const o = opportunity(s, id);
  const last = o.proposals.at(-1);
  if (!isOpen(o)) return "This opportunity is closed.";
  if (last?.n !== n) return newer;
  if (!last.review?.ok) return "Somebody has to approve this version first.";
  if (last.validUntil && last.validUntil < today) return "This version is no longer valid. Add a new one.";
  if (!isEmail(to)) return "Enter the full email address of the person who gets it.";
  if (last.sent.some((x) => x.to.toLowerCase() === to.trim().toLowerCase())) return "This person already has this version.";
  return put(s, log({ ...changeLast(o, { sent: [...last.sent, { to: to.trim(), ...act }] }), stage: "sent" }, act, `Recorded that ${to.trim()} got proposal version ${n}`));
}
export type ProposalState = "review" | "returned" | "approved" | "sent" | "replaced" | "won";
export function proposalState(o: Opportunity, p: Proposal): ProposalState {
  if (o.deal?.n === p.n) return "won";
  if (o.proposals.at(-1)!.n !== p.n) return "replaced";
  return p.sent.length ? "sent" : !p.review ? "review" : p.review.ok ? "approved" : "returned";
}

/* ---------- The deal ---------- */

export const caseOf = (o: Opportunity, cases: Case[]) => cases.find((c) => c.id === o.deal?.caseId);

export const WHEN = [{ id: "signed", label: "After the signature" }, { id: "delivered", label: "After every benefit is delivered" }, { id: "date", label: "On a day" }];
export function win(s: Commercial, cases: Case[], id: string, n: number, input: { payments: Omit<Payment, "id">[]; due: string | null }, today: string, act: Act): { commercial: Commercial; cases: Case[] } | string {
  const o = opportunity(s, id);
  const p = o.proposals.at(-1);
  if (o.deal) return settled(o);
  if (!isOpen(o)) return "This opportunity is closed.";
  if (p?.n !== n) return newer;
  if (!p.sent.length) return "The sponsor has not received this version yet.";
  const no = cannotTake(s, o, p.lines, today);
  if (no) return no;
  const payments = input.payments.filter((x) => x.amount > 0 || x.label.trim());
  if (payments.some((x) => !x.label.trim() || !(x.amount > 0))) return "Every payment needs a name and an amount.";
  if (payments.some((x) => x.when === "date" && !x.due)) return "Enter the day of the payment.";
  if (Math.round(payments.reduce((sum, x) => sum + x.amount, 0) * 100) !== Math.round(p.cash * 100)) return `The payments have to add up to ${p.cash} ${o.currency}.`;
  const account = accountOf(s, o);
  const opened = openCase(cases, { typeId: "sponsor", scope: o.scope, party: account.name, contact: account.contact, ownerId: account.ownerId }, act);
  if (typeof opened === "string") return opened;
  const benefits = p.lines.map((l, i): Benefit => ({ id: `b${i + 1}`, placementId: l.placementId, title: placementName(s, l.placementId), quantity: l.quantity, due: input.due, ownerId: account.ownerId, proofs: [], waived: "" }));
  const deal: Deal = { n, ...act, ended: "", caseId: opened.id, benefits, payments: payments.map((x, i) => ({ ...x, label: x.label.trim(), id: `m${i + 1}` })) };
  return { cases: [...cases, opened], commercial: put(s, log({ ...o, deal, stage: "won", hold: null, next: "", due: null, value: p.cash + p.contra + p.inKind }, act, `Won with proposal version ${n}. Case ${opened.code} opened`)) };
}
/** The deal and its case stop together, and the places are free again. */
export function endDeal(s: Commercial, cases: Case[], id: string, reason: string, act: Act): { commercial: Commercial; cases: Case[] } | string {
  const o = opportunity(s, id);
  if (!o.deal || o.deal.ended) return "There is no running deal.";
  if (!reason.trim()) return "Say why the deal ends.";
  const c = caseOf(o, cases);
  const stopped = c && !c.outcome ? finish(c, "cancelled", reason, act) : c;
  if (typeof stopped === "string") return stopped;
  return { cases: cases.map((x) => (x.id === c?.id ? stopped! : x)), commercial: put(s, log({ ...o, stage: "lost", reason: reason.trim(), deal: { ...o.deal, ended: reason.trim() } }, act, `Ended the deal: ${reason.trim()}`)) };
}
const withBenefit = (s: Commercial, id: string, benefitId: string, change: Partial<Benefit>, act: Act, text: string): Commercial => {
  const o = opportunity(s, id);
  return put(s, log({ ...o, deal: { ...o.deal!, benefits: o.deal!.benefits.map((b) => (b.id === benefitId ? { ...b, ...change } : b)) } }, act, text));
};
const benefitOf = (s: Commercial, id: string, benefitId: string) => opportunity(s, id).deal!.benefits.find((b) => b.id === benefitId)!;
export const editBenefit = (s: Commercial, id: string, benefitId: string, change: Pick<Benefit, "due" | "ownerId">, act: Act): R => withBenefit(s, id, benefitId, change, act, `Changed the plan for ${benefitOf(s, id, benefitId).title}`);
export function addProof(s: Commercial, id: string, benefitId: string, address: string, act: Act): R {
  const b = benefitOf(s, id, benefitId);
  if (opportunity(s, id).deal!.ended) return "This deal has ended.";
  const link = safeLink(address);
  if (benefitDone(b)) return "This benefit is already closed.";
  if (!link) return "Paste a full link that starts with https://";
  return withBenefit(s, id, benefitId, { proofs: [...b.proofs, { n: b.proofs.length + 1, link, ...act, checked: null, answer: null, note: "" }] }, act, `Added proof ${b.proofs.length + 1} for ${b.title}`);
}
/** The sponsor sees a proof only after somebody from FoN checked it. */
export function checkProof(s: Commercial, id: string, benefitId: string, n: number, act: Act): R {
  const b = benefitOf(s, id, benefitId);
  const last = b.proofs.at(-1);
  if (last?.n !== n) return "A newer proof was added. Look at that one.";
  if (last.checked) return "This proof was already checked.";
  return withBenefit(s, id, benefitId, { proofs: b.proofs.with(-1, { ...last, checked: act }) }, act, `Showed proof ${n} for ${b.title} to the sponsor`);
}
export function answerProof(s: Commercial, id: string, benefitId: string, n: number, answer: "accepted" | "changes", note: string, act: Act): R {
  const b = benefitOf(s, id, benefitId);
  const last = b.proofs.at(-1);
  if (last?.n !== n) return "A newer proof was added. Look at that one.";
  if (!last.checked) return "The sponsor has not seen this proof yet.";
  if (last.answer) return "The sponsor already answered.";
  if (answer === "changes" && !note.trim()) return "Say what the sponsor wants changed.";
  return withBenefit(s, id, benefitId, { proofs: b.proofs.with(-1, { ...last, answer, note: note.trim(), answeredAt: act.at }) }, act, answer === "accepted" ? `The sponsor accepted ${b.title}` : `The sponsor asked for a change to ${b.title}`);
}
export function waiveBenefit(s: Commercial, id: string, benefitId: string, text: string, act: Act): R {
  const b = benefitOf(s, id, benefitId);
  if (benefitDone(b)) return "This benefit is already closed.";
  if (!text.trim()) return "Say what was agreed instead. The sponsor reads this.";
  return withBenefit(s, id, benefitId, { waived: text.trim() }, act, `Agreed something else for ${b.title}: ${text.trim()}`);
}
export function isSigned(o: Opportunity, cases: Case[]): boolean {
  const c = caseOf(o, cases);
  const item = c && itemNamed(c, "Signed agreement");
  return !!item && itemState(item) === "accepted" && c.outcome?.kind !== "cancelled";
}
/** Whether Finance may invoice a payment. Worked out from the signature, the proofs and the day. */
export function paymentState(o: Opportunity, p: Payment, cases: Case[], today: string): { ready: boolean; text: string } {
  if (o.deal!.ended) return { ready: false, text: "The deal has ended" };
  if (!isSigned(o, cases)) return { ready: false, text: "Waits for the signature" };
  if (p.when === "signed") return { ready: true, text: "Ready to invoice" };
  if (p.when === "date") return today && p.due! <= today ? { ready: true, text: "Ready to invoice" } : { ready: false, text: `On ${formatDate(p.due!)} ${p.due!.slice(0, 4)}` };
  const open = o.deal!.benefits.filter((b) => !benefitDone(b)).length;
  return open ? { ready: false, text: `Waits for ${open} ${open === 1 ? "benefit" : "benefits"}` } : { ready: true, text: "Ready to invoice" };
}
/** The only thing a sponsor may receive: the signed benefits, checked proofs and agreed changes. */
export const sponsorView = (s: Commercial, o: Opportunity) => ({
  company: accountOf(s, o).name, contact: personName(accountOf(s, o).ownerId),
  benefits: o.deal!.benefits.map((b) => ({ id: b.id, title: b.title, quantity: b.quantity, due: b.due, done: benefitDone(b), instead: b.waived, proofs: b.proofs.filter((p) => p.checked).map((p) => ({ n: p.n, link: p.link, answer: p.answer, note: p.note, at: p.at, checkedBy: personName(p.checked!.by), answeredAt: p.answeredAt ?? "" })) })),
});
export const PLACE_STATES = { proposed: "Proposed", held: "Held", deliver: "To deliver", check: "Proof to check", sponsor: "Waits for the sponsor", changes: "Changes asked", delivered: "Delivered", instead: "Agreed instead" };
export type PlaceState = keyof typeof PLACE_STATES;
export type PlaceRow = { key: string; o: Opportunity; sponsor: string; place: string; placementId: string; quantity: number; state: PlaceState; ownerId: string; due: string | null; proof: string; late: boolean };
export function benefitState(b: Benefit): PlaceState {
  const p = b.proofs.at(-1);
  return b.waived ? "instead" : p?.answer === "accepted" ? "delivered" : p?.answer === "changes" ? "changes" : p?.checked ? "sponsor" : p ? "check" : "deliver";
}
/** Every place with every sponsor, from the first proposal until it is delivered. */
export function placeRows(s: Commercial, today: string): PlaceRow[] {
  return s.opportunities.flatMap((o): PlaceRow[] => {
    const sponsor = accountOf(s, o).name, base = { o, sponsor, proof: "", late: false };
    if (o.deal) return o.deal.ended ? [] : o.deal.benefits.map((b) => {
      const state = benefitState(b);
      return { ...base, key: `${o.id} ${b.id}`, place: b.title, placementId: b.placementId, quantity: b.quantity, state, ownerId: b.ownerId, due: b.due, proof: b.proofs.at(-1)?.link ?? "", late: !benefitDone(b) && !!b.due && !!today && b.due < today };
    });
    if (!isOpen(o)) return [];
    const hold = liveHold(o, today), last = o.proposals.at(-1), ownerId = accountOf(s, o).ownerId;
    const row = (l: Line, state: PlaceState, due: string | null) => ({ ...base, key: `${o.id} ${state} ${l.placementId}`, place: placementName(s, l.placementId), placementId: l.placementId, quantity: l.quantity, state, ownerId, due });
    return [...(hold?.lines ?? []).map((l) => row(l, "held", hold!.until)), ...(last?.lines ?? []).filter((l) => !amountIn(hold?.lines, l.placementId)).map((l) => row(l, "proposed", last!.validUntil))];
  }).toSorted((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.sponsor.localeCompare(b.sponsor));
}
export const placeProgress = (list: { done: boolean; instead: unknown }[]) => ({ accepted: list.filter((b) => b.done && !b.instead).length, needed: list.filter((b) => !b.instead).length, waived: list.filter((b) => b.instead).length });
export const placesCsv = (list: PlaceRow[], episode: (scope: Scope) => string) => toCsv([["Sponsor", "Place", "Episode", "Quantity", "State", "Who delivers", "Deadline", "Late", "Proof"], ...list.map((x) => [x.sponsor, x.place, episode(x.o.scope), x.quantity, PLACE_STATES[x.state], personName(x.ownerId), x.due ?? "", x.late ? "Yes" : "", x.proof])]);
/** Sums by currency, with the kinds of value kept apart. */
export function totals(list: Opportunity[]) {
  const currencies = [...new Set(list.map((o) => o.currency))].sort();
  return currencies.map((currency) => {
    const mine = list.filter((o) => o.currency === currency);
    const won = mine.filter((o) => o.stage === "won").map((o) => o.proposals.find((p) => p.n === o.deal!.n)!);
    const sum = (f: (p: Proposal) => number) => won.reduce((n, p) => n + f(p), 0);
    return { currency, open: mine.filter((o) => isOpen(o) && o.stage !== "paused").reduce((n, o) => n + o.value, 0), cash: sum((p) => p.cash), contra: sum((p) => p.contra), inKind: sum((p) => p.inKind) };
  });
}

/* ---------- Partners and Local Heroes ---------- */

/** What Setup gives to this side. Shared work belongs to a partner agreement only when somebody writes it in. */
export const dutiesFromSetup = (e: Episode | undefined, typeId: string) => (typeId === "local-hero" ? Object.keys(e?.holders ?? {}).filter((fn) => e!.holders[fn] === "Local Hero") : []);
export const agreementOf = (s: Commercial, caseId: string) => s.agreements.find((a) => a.caseId === caseId);
export type ScopeInput = Omit<ScopeVersion, "n" | "by" | "at" | "extra"> & { extra: string };
/** The earlier version stays as it was agreed. */
export function saveScope(s: Commercial, caseId: string, seen: number, input: ScopeInput, act: Act): R {
  const old = agreementOf(s, caseId);
  const last = old?.versions.at(-1);
  if ((last?.n ?? 0) !== seen) return `Version ${last!.n} was already saved. Read it first.`;
  if (!input.name.trim()) return "Enter the full name of the organisation that signs.";
  if (!input.from) return "Enter the first day of the agreement.";
  if (input.share !== null && !(input.share >= 0 && input.share <= 100)) return "The share is between 0 and 100%.";
  const extra = input.extra.split("\n").map((x) => x.trim()).filter(Boolean);
  if (!input.duties.length && !extra.length) return "Add at least one responsibility.";
  const next: ScopeVersion = { ...input, extra, name: input.name.trim(), decides: input.decides.trim(), n: seen + 1, ...act };
  if (last && !scopeChanges(last, next).length) return "Nothing changed.";
  return { ...s, agreements: swap(s.agreements, { id: old?.id ?? nextId("g", s.agreements), caseId, versions: [...(old?.versions ?? []), next] }) };
}
export function scopeChanges(a: ScopeVersion, b: ScopeVersion): string[] {
  const all = (v: ScopeVersion) => [...v.duties, ...v.extra];
  return [
    ...all(b).filter((x) => !all(a).includes(x)).map((x) => `Added: ${x}`), ...all(a).filter((x) => !all(b).includes(x)).map((x) => `Removed: ${x}`),
    ...(a.name !== b.name ? [`Signs: ${b.name}`] : []), ...(a.from !== b.from ? [`From: ${b.from ? formatDate(b.from) : "no date"}`] : []),
    ...(a.share !== b.share ? ["Revenue share changed"] : []), ...(a.decides !== b.decides ? [`Decides: ${b.decides || "nobody"}`] : []),
  ];
}
/** Setup moved on after the agreement. The agreement does not change by itself. */
export const drift = (v: ScopeVersion, now: string[]) => ({ added: now.filter((x) => !v.duties.includes(x)), removed: v.duties.filter((x) => !now.includes(x)) });

/* ---------- Forms ---------- */

export function submitIntake(s: Commercial, input: Pick<Intake, "scope" | "organisation" | "email" | "duties" | "text">, act: Act): R {
  if (!input.organisation.trim()) return "Enter the organisation.";
  if (!isEmail(input.email)) return "Enter a full email address.";
  if (s.intakes.some((i) => !i.caseId && !i.closed && i.scope === input.scope && plainName(i.organisation) === plainName(input.organisation))) return "We already have your form. We will answer by email.";
  return { ...s, intakes: [...s.intakes, { ...input, organisation: input.organisation.trim(), email: input.email.trim(), text: input.text.trim(), id: nextId("i", s.intakes), at: act.at, caseId: null, closed: "" }] };
}
export function acceptIntake(s: Commercial, cases: Case[], id: string, typeId: "partner" | "local-hero", ownerId: string, act: Act): { commercial: Commercial; cases: Case[] } | string {
  const i = s.intakes.find((x) => x.id === id)!;
  if (i.caseId || i.closed) return "This form was already answered.";
  const opened = openCase(cases, { typeId, scope: i.scope, party: i.organisation, contact: i.email, ownerId }, act);
  if (typeof opened === "string") return opened;
  return { cases: [...cases, opened], commercial: { ...s, intakes: swap(s.intakes, { ...i, caseId: opened.id }) } };
}
export function closeIntake(s: Commercial, id: string, reason: string): R {
  const i = s.intakes.find((x) => x.id === id)!;
  if (i.caseId || i.closed) return "This form was already answered.";
  return reason.trim() ? { ...s, intakes: swap(s.intakes, { ...i, closed: reason.trim() }) } : "Say why not.";
}
export const GUEST_TYPES = ["Step-free access", "Companion", "Quiet place", "Hearing or sight support", "Help on arrival", "Other"].map((t) => ({ id: t, label: t }));
export const emptyGuest = (scope: Scope, ownerId: string): Guest => ({ id: "", scope, name: "", type: GUEST_TYPES[0].id, needs: "", ownerId, state: "new", note: "" });
export function saveGuest(s: Commercial, input: Guest): R {
  if (!input.name.trim()) return "Enter the name on the ticket.";
  if (!input.needs.trim()) return "Say what has to be ready.";
  if (input.state === "declined" && !input.note.trim()) return "Say why, and what the guest can do instead.";
  return { ...s, guests: swap(s.guests, { ...input, name: input.name.trim(), id: input.id || nextId("u", s.guests) }) };
}

/* ---------- What waits for somebody ---------- */

export type CommercialStep = { id: string; text: string; title: string; scope: Scope; ownerId: string; href: string; fn: string; right: "edit" | "approve" };
export function commercialSteps(s: Commercial, today: string, personId: string): CommercialStep[] {
  const reviewer = "commercial-lead";
  const soon = (d: string | null, days: number) => !!today && !!d && d <= addDays(today, days);
  return [
    ...s.opportunities.flatMap((o): CommercialStep[] => {
      const { name, ownerId } = accountOf(s, o);
      const base = { title: `${name}, ${o.title}`, scope: o.scope, ownerId, right: "edit" as const };
      const sale = { ...base, href: `/sponsors?opportunity=${o.id}`, fn: "Sponsor pipeline" };
      const last = o.proposals.at(-1);
      const state = last && isOpen(o) && o.stage !== "paused" ? proposalState(o, last) : null;
      const hold = liveHold(o, today);
      return [
        ...(isOpen(o) && soon(o.due, 0) ? [{ ...sale, id: `${o.id} next`, text: o.next || "Contact the sponsor" }] : []),
        ...(state === "review" ? [{ ...base, id: `${o.id} review`, text: "Review a proposal", ownerId: reviewer, right: "approve" as const, href: "/proposals", fn: "Sponsorship proposals" }] : []),
        ...(state === "returned" ? [{ ...sale, id: `${o.id} fix`, text: "Correct a proposal" }] : []),
        ...(state === "approved" ? [{ ...base, id: `${o.id} send`, text: "Send the approved proposal", href: "/proposals", fn: "Sponsorship proposals" }] : []),
        ...(hold && soon(hold.until, 3) ? [{ ...sale, id: `${o.id} hold`, text: "A hold on places ends soon" }] : []),
        ...(o.stage === "won" ? o.deal!.benefits : []).flatMap((b): CommercialStep[] => {
          const proof = b.proofs.at(-1);
          const step = { ...base, id: `${o.id} ${b.id}`, title: `${name}, ${b.title}`, ownerId: b.ownerId, href: `/fulfilment?opportunity=${o.id}`, fn: "Sponsorship fulfilment" };
          if (benefitDone(b)) return [];
          if (proof && !proof.checked) return [{ ...step, text: "Check a proof for the sponsor", ownerId: reviewer, right: "approve" }];
          if (proof?.answer === "changes") return [{ ...step, text: "Correct a delivered benefit" }];
          return !proof && soon(b.due, 7) ? [{ ...step, text: "Deliver a benefit and add the proof" }] : [];
        }),
      ];
    }),
    ...s.intakes.filter((i) => !i.caseId && !i.closed).map((i): CommercialStep => ({ id: i.id, text: "Answer a partner form", title: i.organisation, scope: i.scope, ownerId: reviewer, href: "/forms", fn: "Forms, consent & access", right: "edit" })),
    ...s.guests.filter((g) => g.state === "new").map((g): CommercialStep => ({ id: g.id, text: "Answer a guest access request", title: g.type, scope: g.scope, ownerId: g.ownerId, href: "/forms?view=guests", fn: "Forms, consent & access", right: "edit" })),
  ].filter((x) => !personId || x.ownerId === personId);
}
