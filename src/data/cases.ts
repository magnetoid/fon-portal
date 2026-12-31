/**
 * A case follows one agreement with one outside party in one episode, from the first request to the close.
 * Staff and the outside party read the same record; `outsideView` is the only thing the party may ever receive.
 * Every change returns a new case, or a sentence that says why nothing changed.
 */
import { codeOf, nextId } from "./numbering";
import { SAMPLE_PERSON_ID, personName, safeLink, type Scope } from "./work";

export type Side = "fon" | "them";
type ItemPlan = [title: string, stage: number, side: Side, criteria: string, after?: number, more?: { ownerId?: string; private?: boolean }];
export type CaseType = { id: string; label: string; fn: string; stages: [name: string, accountableId: string][]; items: ItemPlan[] };

/** `private` items are read only by people who may edit the case. `fn` is the portal function whose permissions apply. `after` is the position of an item that must be accepted first. */
export const CASE_TYPES: CaseType[] = [
  { id: "crew", label: "Crew member", fn: "Contracts & onboarding", stages: [["Offer", "people-lead"], ["Contract", "people-lead"], ["First shift", "production-lead"], ["Closeout", "finance-lead"]], items: [
    ["Offer with role, dates and fee", 0, "fon", "The role, working dates, fee, currency and payment terms are stated."],
    ["Answer to the offer", 0, "them", "Accepted, or a clear request to change it.", 0],
    ["Signed contract", 1, "them", "Every page, signed by the person named in the offer.", 1, { private: true }],
    ["Badge photo", 1, "them", "Face visible, plain background.", undefined, { private: true }],
    ["Briefing and call time", 2, "fon", "Entrance, call time and contact person are included."],
    ["Briefing confirmed", 2, "them", "The person confirms they have read it.", 4],
    ["Approved hours and expenses", 3, "them", "Hours by date, with receipts for expenses."],
  ] },
  { id: "vendor", label: "Vendor", fn: "Vendors & venue", stages: [["Quote", "production-lead"], ["Order", "finance-lead"], ["Delivery", "production-lead"], ["Settlement", "finance-lead"]], items: [
    ["Request with quantities and dates", 0, "fon", "Units, quantities, delivery point and the date needed are stated."],
    ["Quote", 0, "them", "Unit prices, freight, tax, validity and payment terms are shown separately.", 0],
    ["Insurance and registration papers", 1, "them", "Valid on the event date."],
    ["Purchase order", 1, "fon", "Refers to the accepted quote and its version.", 1],
    ["Order confirmed", 1, "them", "The delivery date is confirmed.", 3],
    ["Delivery note", 2, "them", "Lists what was delivered, line by line."],
    ["Invoice", 3, "them", "Only accepted quantities, with the order number.", 5],
  ] },
  { id: "artist", label: "Artist or agent", fn: "Advancing", stages: [["Offer", "artist-liaison"], ["Contract", "artist-liaison"], ["Advancing", "artist-liaison"], ["Show day", "production-lead"], ["Settlement", "finance-lead"]], items: [
    ["Offer", 0, "fon", "Fee, currency, payment terms, slot and expiry are stated."],
    ["Answer to the offer", 0, "them", "Accepted, declined, or changes to named terms.", 0],
    ["Signed contract", 1, "them", "Matches the accepted offer.", 1, { private: true }],
    ["Technical rider and stage plot", 2, "them", "Current for this show, with input list and backline.", undefined, { ownerId: "production-lead" }],
    ["Travel and transfers", 2, "them", "Flights with terminals, luggage and pickup point.", undefined, { private: true }],
    ["Touring party and rooms", 2, "them", "Names, roles and rooming list.", undefined, { private: true }],
    ["Hospitality", 2, "them", "Dressing room, food and allergies.", undefined, { private: true }],
    ["Press photos and biography", 2, "them", "Credit and permitted use are stated.", undefined, { ownerId: "marketing-lead" }],
    ["Day sheet", 3, "fon", "Pickup, load-in, soundcheck, show time and contacts.", 4],
    ["Final invoice", 4, "them", "The balance after the deposit.", undefined, { private: true }],
  ] },
  { id: "partner", label: "Partner", fn: "Partners & Local Heroes", stages: [["Scope", "commercial-lead"], ["Delivery", "commercial-lead"], ["Closeout", "commercial-lead"]], items: [
    ["Agreed scope and exclusions", 0, "fon", "Who does what, and what is not included."],
    ["Scope confirmed", 0, "them", "Confirmed by the person who can sign.", 0],
    ["Logo files", 1, "them", "Vector files for light and dark backgrounds."],
    ["Announcement text", 1, "them", "Uses the agreed credit line."],
    ["Results", 2, "them", "What was delivered, with links."],
  ] },
  { id: "local-hero", label: "Local Hero", fn: "Partners & Local Heroes", stages: [["Scope", "commercial-lead"], ["Preparation", "production-lead"], ["Handover", "production-lead"], ["Closeout", "production-lead"]], items: [
    ["Local responsibilities", 0, "fon", "One name for every responsibility."],
    ["Responsibilities confirmed", 0, "them", "Confirmed by the local lead.", 0],
    ["Venue and access plan", 1, "them", "Shows load-in, holding area and accessible routes."],
    ["Permits and insurance", 1, "them", "Valid on the event date."],
    ["Local crew list", 1, "them", "Name, role and arrival time."],
    ["Handover notes", 2, "them", "Open problems and who decides on site."],
    ["Venue sign-off", 3, "them", "Signed by the venue after load-out."],
  ] },
  { id: "sponsor", label: "Sponsor", fn: "Sponsorship fulfilment", stages: [["Agreement", "commercial-lead"], ["Preparation", "creative-lead"], ["Proof", "commercial-lead"], ["Billing", "finance-lead"]], items: [
    ["Agreement with the list of benefits", 0, "fon", "Every benefit can be seen or counted."],
    ["Signed agreement", 0, "them", "Signed by the sponsor.", 0],
    ["Logo and brand rules", 1, "them", "Vector files and the current brand guide."],
    ["Signage design", 1, "fon", "Follows the sponsor's brand rules.", 2],
    ["Proof of delivered benefits", 2, "fon", "A photo or link for every agreed benefit."],
    ["Proof confirmed", 2, "them", "The sponsor agrees each benefit was delivered.", 4],
    ["Invoice", 3, "fon", "Refers to the agreement."],
  ] },
];
export const caseType = (id: string) => CASE_TYPES.find((t) => t.id === id)!;

/* ---------- The record ---------- */

export type Decision = { kind: "accepted" | "returned"; by: string; at: string; note: string };
/** Revisions are never changed or removed. The last decision on the last revision gives the item its state. */
export type Revision = { n: number; at: string; by: string; text: string; link: string; decisions: Decision[] };
export type CaseItem = {
  id: string; title: string; criteria: string; stage: number; side: Side; ownerId: string; due: string | null;
  afterId: string | null; waived: string; revisions: Revision[];
  /** Why the outside party cannot go on. It ends when somebody solves it or the item is sent. */
  stuck?: Entry | null;
};
export type Entry = { id: string; at: string; by: string; text: string };
/** `notify` is a message somebody should get. It stays listed until an email service sends it. */
/** Who said yes for the other side, to one version of the offer. */
export type Signature = { n: number; name: string; role: string };
/** `swap` is the other booking of two sets that changed places. */
export type HistoryEntry = Entry & { notify?: Side; signed?: Signature; swap?: string };
export type CaseDocument = { id: string; title: string; link: string; shared: boolean };
export type Case = {
  id: string; code: string; typeId: string; scope: Scope; party: string; contact: string; ownerId: string; stage: number;
  outcome: { kind: "completed" | "cancelled"; reason: string; at: string } | null;
  items: CaseItem[]; documents: CaseDocument[];
  /** Kept apart on purpose: notes are staff only, messages are seen by the party. */
  notes: Entry[]; messages: Entry[]; history: HistoryEntry[];
  hidden?: Hidden;
};
/** What the database left out, because this person may not see it. */
export type Hidden = string;
export type Act = { by: string; at: string };
export type Result = Case | string;
/** The author of anything the outside party did. */
export const PARTY = "party";
export const authorName = (c: Pick<Case, "party">, by: string) => (by === PARTY ? c.party : personName(by));

export type ItemState = "requested" | "submitted" | "returned" | "accepted" | "waived";
export const STATE_LABELS: Record<ItemState, string> = { requested: "Not received", submitted: "To review", returned: "Changes asked", accepted: "Accepted", waived: "Not needed" };
export function itemState(item: CaseItem): ItemState {
  if (item.waived) return "waived";
  const last = item.revisions.at(-1);
  return last ? last.decisions.at(-1)?.kind ?? "submitted" : "requested";
}
/** Contracts, identity and travel. Staff who can only read a case do not see what was sent. */
export const isPrivate = (c: Pick<Case, "typeId">, item: CaseItem) => !!caseType(c.typeId).items.find(([title]) => title === item.title)?.[5]?.private;
export const itemNamed = (c: Case, title: string) => c.items.find((i) => i.title === title);
export const isDone = (item: CaseItem) => ["accepted", "waived"].includes(itemState(item));
export const receiptOf = (c: Pick<Case, "code">, item: { id: string }, n: number) => `${c.code}/${item.id.split("-").at(-1)}/${n}`;
/** The version in force. An older one keeps counting while a newer one waits for review. */
export const acceptedRevision = (item: CaseItem) => item.revisions.findLast((r) => r.decisions.at(-1)?.kind === "accepted");

export function progress(c: Pick<Case, "items">) {
  const states = c.items.map(itemState);
  const waived = states.filter((s) => s === "waived").length;
  return { accepted: states.filter((s) => s === "accepted").length, needed: states.length - waived, waived };
}

export type NextStep = { caseId: string; itemId: string | null; side: Side; personId: string | null; text: string; due: string | null };
/** Worked out from the items, so it can never disagree with them or appear twice. The most urgent comes first. */
export function nextSteps(c: Case): NextStep[] {
  if (c.outcome) return [];
  const steps = c.items.flatMap((item): NextStep[] => {
    const state = itemState(item);
    const step = { caseId: c.id, itemId: item.id, due: item.due };
    if (state === "submitted") return [{ ...step, side: "fon", personId: item.ownerId, text: `Review: ${item.title}` }];
    if (isDone(item) || item.stage > c.stage || waitsFor(c, item)) return [];
    if (item.stuck) return [{ ...step, side: "fon", personId: item.ownerId, text: `Help with: ${item.title}` }];
    const text = state === "returned" ? `Correct: ${item.title}` : `Send: ${item.title}`;
    return [{ ...step, side: item.side, personId: item.side === "fon" ? item.ownerId : null, text }];
  });
  if (steps.length) return steps.toSorted((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const next = caseType(c.typeId).stages[c.stage + 1];
  return [{ caseId: c.id, itemId: null, side: "fon", personId: c.ownerId, due: null, text: next ? `Move the case to ${next[0]}` : "Close the case" }];
}
export const waitsFor = (c: Case, item: CaseItem) => c.items.find((i) => i.id === item.afterId && !isDone(i));
/** Open items of this stage and the earlier ones. */
export const blockers = (c: Case) => c.items.filter((i) => i.stage <= c.stage && !isDone(i));

/* ---------- Changes ---------- */

const CLOSED = "This case is closed. Reopen it first.";
const log = (c: Case, act: Act, text: string, notify?: Side): Case => ({ ...c, history: [...c.history, { id: `h${c.history.length + 1}`, ...act, text, ...(notify ? { notify } : {}) }] });
const withItem = (c: Case, id: string, change: Partial<CaseItem>): Case => ({ ...c, items: c.items.map((i) => (i.id === id ? { ...i, ...change } : i)) });

export type NewCase = { typeId: string; scope: Scope; party: string; contact: string; ownerId: string };
export function openCase(cases: Case[], input: NewCase, act: Act): Result {
  const party = input.party.trim();
  if (!party) return "Enter the name of the person or organisation.";
  const same = cases.find((c) => !c.outcome && c.typeId === input.typeId && c.scope === input.scope && c.party.toLowerCase() === party.toLowerCase());
  if (same) return `${party} already has an open case in this episode: ${same.code}.`;
  const id = nextId("c", cases);
  const type = caseType(input.typeId);
  const items = type.items.map(([title, stage, side, criteria, after, more], i): CaseItem => ({
    id: `${id}-${i + 1}`, title, criteria, stage, side, ownerId: more?.ownerId ?? type.stages[stage][1], due: null, afterId: after === undefined ? null : `${id}-${after + 1}`, waived: "", revisions: [],
  }));
  return log({ ...input, party, contact: input.contact.trim(), id, code: codeOf("C", id), stage: 0, outcome: null, items, documents: [], notes: [], messages: [], history: [] }, act, "Opened the case");
}

/** `seen` is the number of versions the sender saw. A second send of the same form is refused, so it cannot create a second version. */
export function submit(c: Case, itemId: string, seen: number, input: { text: string; link: string }, act: Act): Result {
  if (c.outcome) return CLOSED;
  const item = c.items.find((i) => i.id === itemId)!;
  if (item.waived) return "This is no longer needed.";
  if (item.revisions.length !== seen) return `Version ${item.revisions.length} was already sent. Nothing was sent twice.`;
  const wait = waitsFor(c, item);
  if (wait) return `“${wait.title}” has to be accepted first.`;
  const text = input.text.trim();
  const link = input.link.trim() ? safeLink(input.link) : "";
  if (link === null) return "Paste a full link that starts with https://";
  if (!text && !link) return "Write a note or add a link.";
  const n = seen + 1;
  // What FoN sends needs no review by FoN. The party answers in its own item.
  const decisions: Decision[] = item.side === "fon" ? [{ kind: "accepted", ...act, note: "" }] : [];
  return log(withItem(c, itemId, { stuck: null, revisions: [...item.revisions, { n, ...act, text, link, decisions }] }), act, `Sent “${item.title}”, version ${n}. Receipt ${receiptOf(c, item, n)}`, item.side === "fon" ? "them" : "fon");
}

/** The party says what stops them, and FoN gets it as a step. An empty text means it is solved. */
export function flagBlock(c: Case, itemId: string, reason: string, act: Act): Result {
  if (c.outcome) return CLOSED;
  const item = c.items.find((i) => i.id === itemId)!;
  const text = reason.trim();
  const other = act.by === PARTY ? "fon" : "them";
  if (!text) return item.stuck ? log(withItem(c, itemId, { stuck: null }), act, `Solved the problem with “${item.title}”`, other) : "There is no problem to solve.";
  if (item.side !== "them" || isDone(item) || itemState(item) === "submitted") return "Nothing is waiting for this item.";
  return log(withItem(c, itemId, { stuck: { id: `${itemId} stuck`, ...act, text } }), act, `Cannot go on with “${item.title}”`, other);
}

/** Accepts or returns one exact version. Returning an accepted one reopens the item. */
export function decide(c: Case, itemId: string, n: number, kind: Decision["kind"], note: string, act: Act): Result {
  if (c.outcome) return CLOSED;
  const item = c.items.find((i) => i.id === itemId)!;
  const last = item.revisions.at(-1);
  if (item.waived || !last) return "There is nothing to review.";
  if (last.n !== n) return `Version ${last.n} arrived in the meantime. Look at that one.`;
  if (itemState(item) === kind) return `Version ${n} is already ${kind}.`;
  if (kind === "returned" && !note.trim()) return "Say what needs to change.";
  const wasAccepted = itemState(item) === "accepted";
  const revisions = item.revisions.with(-1, { ...last, decisions: [...last.decisions, { kind, ...act, note: note.trim() }] });
  return log(withItem(c, itemId, { revisions }), act, `${kind === "accepted" ? "Accepted" : wasAccepted ? "Reopened" : "Asked for changes to"} “${item.title}”, version ${n}`, item.side === "them" ? "them" : undefined);
}

/** A reason takes the item out of the count. An empty reason puts it back. */
export function waive(c: Case, itemId: string, reason: string, act: Act): Result {
  if (c.outcome) return CLOSED;
  const item = c.items.find((i) => i.id === itemId)!;
  const text = reason.trim();
  return log(withItem(c, itemId, { waived: text }), act, text ? `Marked “${item.title}” as not needed: ${text}` : `Asked for “${item.title}” again`, "them");
}

export function editItem(c: Case, itemId: string, change: { ownerId?: string; due?: string | null }, act: Act): Result {
  if (c.outcome) return CLOSED;
  const item = c.items.find((i) => i.id === itemId)!;
  if (change.ownerId !== undefined) return log(withItem(c, itemId, change), act, `Gave “${item.title}” to ${personName(change.ownerId)}`);
  return log(withItem(c, itemId, change), act, change.due ? `Set the date for “${item.title}” to ${change.due}` : `Removed the date for “${item.title}”`, "them");
}
export function addItem(c: Case, input: { title: string; criteria: string; side: Side; ownerId: string; due: string | null }, act: Act): Result {
  if (c.outcome) return CLOSED;
  if (!input.title.trim()) return "Enter a title.";
  const item: CaseItem = { ...input, title: input.title.trim(), criteria: input.criteria.trim(), id: `${c.id}-${c.items.length + 1}`, stage: c.stage, afterId: null, waived: "", revisions: [] };
  return log({ ...c, items: [...c.items, item] }, act, `Added “${item.title}”`, "them");
}

/** One stage at a time. Forward only when nothing up to this stage is open. */
export function moveStage(c: Case, step: 1 | -1, act: Act): Result {
  if (c.outcome) return CLOSED;
  const { stages } = caseType(c.typeId);
  const open = blockers(c);
  if (!stages[c.stage + step]) return "There is no further stage.";
  if (step === 1 && open.length) return `Still open: ${open.map((i) => i.title).join(", ")}.`;
  return log({ ...c, stage: c.stage + step }, act, `Moved to ${stages[c.stage + step][0]}`, "them");
}
export function finish(c: Case, kind: "completed" | "cancelled", reason: string, act: Act): Result {
  if (c.outcome) return "This case is already closed.";
  const open = c.items.filter((i) => !isDone(i));
  if (kind === "completed" && open.length) return `Still open: ${open.map((i) => i.title).join(", ")}.`;
  if (kind === "cancelled" && !reason.trim()) return "Say why the case stops here.";
  return log({ ...c, outcome: { kind, reason: reason.trim(), at: act.at } }, act, kind === "completed" ? "Closed the case, everything accepted" : `Stopped the case: ${reason.trim()}`, "them");
}
export const reopen = (c: Case, act: Act): Result => (c.outcome ? log({ ...c, outcome: null }, act, "Reopened the case", "them") : "This case is open.");

export function say(c: Case, where: "notes" | "messages", text: string, act: Act): Result {
  if (!text.trim()) return "Write something first.";
  const next = { ...c, [where]: [...c[where], { id: `${where[0]}${c[where].length + 1}`, ...act, text: text.trim() }] };
  return where === "notes" ? next : log(next, act, "Sent a message", act.by === PARTY ? "fon" : "them");
}
export function addDocument(c: Case, title: string, address: string, act: Act): Result {
  const link = safeLink(address);
  if (!title.trim()) return "Enter a name.";
  if (!link) return "Paste a full link that starts with https://";
  return log({ ...c, documents: [...c.documents, { id: `d${c.documents.length + 1}`, title: title.trim(), link, shared: false }] }, act, `Added the document “${title.trim()}”`);
}
export function shareDocument(c: Case, id: string, shared: boolean, act: Act): Result {
  const doc = c.documents.find((d) => d.id === id)!;
  return log({ ...c, documents: c.documents.map((d) => (d.id === id ? { ...d, shared } : d)) }, act, shared ? `Shared “${doc.title}”` : `Stopped sharing “${doc.title}”`, shared ? "them" : undefined);
}

/* ---------- What the outside party sees ---------- */

/** Picks the allowed fields one by one, so a new staff field stays private until someone adds it here. */
export function outsideView(c: Case) {
  const type = caseType(c.typeId);
  return {
    code: c.code, party: c.party, type: type.label, stage: c.outcome ? "Closed" : type.stages[c.stage][0], contact: personName(c.ownerId), closed: !!c.outcome,
    /** The same numbers on both sides. */
    progress: progress(c) as ReturnType<typeof progress> | null,
    items: c.items.filter((i) => i.side === "them" || i.revisions.length > 0).map((i) => ({
      id: i.id, title: i.title, criteria: i.criteria, side: i.side, due: i.due, state: itemState(i), waitsFor: waitsFor(c, i)?.title ?? "", later: i.stage > c.stage, stuck: i.stuck?.text ?? "",
      revisions: i.revisions.map((r) => ({ n: r.n, at: r.at, text: r.text, link: r.link, receipt: receiptOf(c, i, r.n), answer: r.decisions.at(-1)?.kind ?? "", note: r.decisions.at(-1)?.note ?? "" })),
    })),
    messages: c.messages.map((m) => ({ id: m.id, at: m.at, from: authorName(c, m.by), text: m.text })),
    documents: c.documents.filter((d) => d.shared).map((d) => ({ id: d.id, title: d.title, link: d.link })),
  };
}
export type OutsideView = ReturnType<typeof outsideView>;

/* ---------- Sample: invented parties, built with the same rules ---------- */

function sample(): Case[] {
  const cases: Case[] = [];
  const ok = (r: Result) => { if (typeof r === "string") throw new Error(r); return r; };
  const day = (d: number, by: string = SAMPLE_PERSON_ID): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const open = (input: NewCase, ...steps: ((c: Case) => Result)[]) => cases.push(steps.reduce((c, step) => ok(step(c)), ok(openCase(cases, input, day(10, input.ownerId)))));
  const send = (item: number, text: string, d: number, by = PARTY) => (c: Case) => { const i = c.items[item]; return submit(c, i.id, i.revisions.length, { text, link: "" }, day(d, by)); };
  const answer = (item: number, kind: Decision["kind"], note: string, d: number) => (c: Case) => { const i = c.items[item]; return decide(c, i.id, i.revisions.length, kind, note, day(d, i.ownerId)); };
  const due = (item: number, date: string) => (c: Case) => editItem(c, c.items[item].id, { due: date }, day(11, c.ownerId));
  const forward = (d: number) => (c: Case) => moveStage(c, 1, day(d, c.ownerId));

  open({ typeId: "partner", scope: "s2-e03", party: "Harbour Arts Collective", contact: "Programme manager", ownerId: "commercial-lead" },
    send(0, "Joint promotion and one shared workshop. Ticketing is not included.", 11, "commercial-lead"), send(1, "Confirmed.", 12), answer(1, "accepted", "", 13), forward(13),
    due(2, "2026-12-29"), due(3, "2026-12-28"),
    send(2, "Logo files, light and dark.", 16), answer(2, "accepted", "", 17), send(3, "First draft of the announcement.", 18), answer(3, "returned", "Please add the step-free entrance and the shared credit.", 19),
    (c) => editItem(c, c.items[3].id, { ownerId: SAMPLE_PERSON_ID }, day(19, "commercial-lead")),
    (c) => say(c, "messages", "We will send the new text before the weekend.", day(20, PARTY)), (c) => say(c, "notes", "They are slow with text. Have our own version ready.", day(20, "commercial-lead")));
  open({ typeId: "vendor", scope: "s2-demo", party: "Riverside Sound Hire", contact: "Hire desk", ownerId: "production-lead" },
    send(0, "Two wedge monitors and one mixer, delivered by 10:00.", 11, "production-lead"), due(1, "2026-12-24"), send(1, "Quote attached. Freight is included in the unit prices.", 21));
  open({ typeId: "artist", scope: "s2-e03", party: "Nova Prado", contact: "Northline Agency", ownerId: "artist-liaison" },
    send(0, "Main stage, 13 Mar 2027. The terms are in the agreed offer B-001, version 2.", 14, "artist-liaison"), send(1, "Agreed to version 2.", 15), answer(1, "accepted", "", 15), forward(15),
    send(2, "Signed copy.", 17), answer(2, "accepted", "", 18), forward(18), due(4, "2027-01-15"), due(3, "2027-01-20"),
    send(3, "Rider and stage plot for four musicians.", 20), send(4, "Arrival 12 March, 14:20.", 20), answer(4, "returned", "Please add the terminal, and say whether the keyboard fits the transfer.", 21));
  open({ typeId: "sponsor", scope: "s2-e03", party: "Sunny Drinks", contact: "Brand manager", ownerId: "commercial-lead" },
    send(0, "Bar signage, two posts and one tasting stand.", 12, "commercial-lead"), send(1, "Signed copy.", 15), answer(1, "accepted", "", 15), forward(15),
    due(2, "2026-12-22"), send(2, "Logo pack and brand guide.", 22), (c) => editItem(c, c.items[2].id, { ownerId: SAMPLE_PERSON_ID }, day(22, "commercial-lead")));
  open({ typeId: "crew", scope: "s2-e03", party: "Ana Vale", contact: "Stage hand", ownerId: "people-lead" },
    send(0, "Stage hand, 10 Mar to 14 Mar 2027. The fee and payment terms are in the accepted offer A-003, version 1.", 15, "people-lead"), send(1, "Accepted offer version 1.", 16), answer(1, "accepted", "", 16), forward(16),
    due(2, "2027-01-08"), send(3, "Badge photo.", 18), answer(3, "accepted", "", 19));
  open({ typeId: "local-hero", scope: "s2-e03", party: "Casa do Cais", contact: "Local lead", ownerId: "production-lead" },
    send(0, "Venue access, local crew, permits and the handover on site.", 11, "production-lead"), send(1, "Confirmed.", 12), answer(1, "accepted", "", 13), forward(13),
    due(2, "2026-12-30"), due(3, "2027-01-20"), due(4, "2027-02-10"),
    send(2, "Load-in through the river gate. Holding area behind the stage.", 15), answer(2, "accepted", "", 16),
    send(2, "New holding area next to the garden.", 20), answer(2, "returned", "Please mark the revised holding area and the accessible turning point.", 21),
    send(3, "Event permit and liability insurance.", 21));
  open({ typeId: "local-hero", scope: "s2-demo", party: "Casa do Cais", contact: "Local lead", ownerId: "production-lead" },
    send(0, "Local crew and the handover on site.", 18, "production-lead"));
  return cases;
}
export const SAMPLE_CASES: Case[] = sample();
