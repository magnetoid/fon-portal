/**
 * Hiring and crew: open roles, applications, interviews, offers, shifts and hours.
 * An accepted offer opens a crew case (cases.ts), which holds the contract and the preparation. Nothing is copied back.
 * Every change returns a new record, or a sentence that says why nothing changed.
 */
import { decide, finish, itemState, moveStage, openCase, PARTY, submit, type Act, type Case, type Entry, type HistoryEntry, type Side } from "./cases";
import { isSignedIn, ownerOr } from "./me";
import { codeOf, isSharedId, nextId } from "./numbering";
import { formatDate, safeLink, type Scope } from "./work";

export const PER = [{ id: "hour", label: "per hour" }, { id: "day", label: "per day" }, { id: "fixed", label: "for the whole job" }] as const;
export type Per = (typeof PER)[number]["id"];
export const CONTRACTS = ["Freelance", "Fixed term", "Employee", "Volunteer"].map((c) => ({ id: c, label: c }));
export type Vacancy = {
  id: string; code: string; scope: Scope; teamId: string; title: string; description: string; requirements: string; location: string; contract: string;
  start: string | null; end: string | null; closes: string | null; places: number; fee: number | null; per: Per; ownerId: string; questions: string[]; state: "draft" | "open" | "closed";
  /** Shown on the job page: who answers questions about the role. */
  contact?: string;
  /** What was left out for this person: the fee. */
  hidden?: string;
};
export type Candidate = { id: string; name: string; email: string; phone: string };
export type Stage = "received" | "shortlist" | "interview" | "selected" | "hired" | "reserve" | "declined" | "withdrawn";
export const STAGES: { id: Stage; label: string }[] = [
  { id: "received", label: "Received" }, { id: "shortlist", label: "Shortlist" }, { id: "interview", label: "Interview" }, { id: "selected", label: "Selected" },
  { id: "hired", label: "Hired" }, { id: "reserve", label: "Reserve" }, { id: "declined", label: "Declined" }, { id: "withdrawn", label: "Withdrawn" },
];
export const stageLabel = (id: Stage) => STAGES.find((s) => s.id === id)!.label;
export type Review = { id: string; by: string; at: string; score: number | null; text: string };
/** Offers are never changed. A correction is a new version, and only the last one can be answered. */
export type Offer = { n: number; by: string; at: string; start: string; end: string; fee: number; per: Per; terms: string; answer: null | "accepted" | "declined" | "change" | "replaced"; note: string };
export type Application = {
  id: string; code: string; vacancyId: string; candidateId: string; at: string; stage: Stage; availability: string; experience: string; portfolio: string; /** The address of a file. */ cv?: string; answers: string[];
  /** Staff only. */
  reviews: Review[]; offers: Offer[]; caseId: string | null; history: HistoryEntry[];
  /** Between the hiring team and the candidate. Both read them. */
  messages?: Entry[];
  /** What was left out for this person: the money in the offers. */
  hidden?: string;
};
export type Slot = { id: string; vacancyId: string; at: string; applicationId: string | null; /** Only until the database knows. */ removed?: Act };
/** `start` and `end` are local times at the worksite, in `zone`. `caseId` is the crew case of the person who works it. */
export type Shift = { id: string; scope: Scope; role: string; teamId: string; worksite: string; start: string; end: string; zone: string; caseId: string | null; removed?: Act };
/** One record for each shift, so a corrected one can never be paid twice. */
export type Hours = { shiftId: string; caseId: string; version: number; start: string; end: string; pause: number; expenses: number; receipt: string; note: string; state: "submitted" | "approved" | "returned"; reason: string; by: string; at: string };
export type Hiring = { vacancies: Vacancy[]; candidates: Candidate[]; applications: Application[]; slots: Slot[]; shifts: Shift[]; hours: Hours[] };
type R = Hiring | string;

const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
export const appById = (h: Hiring, id: string) => h.applications.find((a) => a.id === id)!;
export const vacancyOf = (h: Hiring, a: Pick<Application, "vacancyId">) => h.vacancies.find((v) => v.id === a.vacancyId)!;
export const candidateOf = (h: Hiring, a: Pick<Application, "candidateId">) => h.candidates.find((c) => c.id === a.candidateId)!;
const withApp = (h: Hiring, a: Application): Hiring => ({ ...h, applications: swap(h.applications, a) });
const log = (a: Application, act: Act, text: string, notify?: Side): Application => ({ ...a, history: [...a.history, { id: `h${a.history.length + 1}`, ...act, text, ...(notify ? { notify } : {}) }] });

/* ---------- Open roles ---------- */

/** Selected and hired people each hold a place. */
export const placesHeld = (h: Hiring, vacancyId: string) => h.applications.filter((a) => a.vacancyId === vacancyId && ["selected", "hired"].includes(a.stage)).length;
export const isOpen = (v: Vacancy, today: string) => v.state === "open" && (!v.closes || v.closes >= today);
export const newVacancy = (h: Hiring, scope: Scope, ownerId: string): Vacancy => {
  const id = nextId("v", h.vacancies);
  return { id, code: codeOf("J", id), scope, teamId: "production", title: "", description: "", requirements: "", location: "", contract: "Freelance", start: null, end: null, closes: null, places: 1, fee: null, per: "day", ownerId, questions: [], state: "draft" };
};
export function saveVacancy(h: Hiring, input: Vacancy): R {
  const v = { ...input, title: input.title.trim(), questions: input.questions.map((q) => q.trim()).filter(Boolean) };
  const held = placesHeld(h, v.id);
  if (!v.title) return "Enter the role.";
  if (!Number.isInteger(v.places) || v.places < 1) return "Enter at least one place.";
  if (v.places < held) return `${held} places are already taken.`;
  if (v.fee !== null && !(v.fee >= 0)) return "The fee cannot be below 0.";
  if (v.start && v.end && v.end < v.start) return "The last day is before the first day.";
  if (v.state === "open") {
    const missing = [[v.description.trim(), "a description"], [v.start && v.end, "the working dates"], [v.closes, "a closing date"], [v.fee !== null || v.hidden, "the fee"]].filter(([ok]) => !ok).map(([, name]) => name);
    if (missing.length) return `Before it opens, add ${missing.join(", ")}.`;
  }
  const old = h.vacancies.find((x) => x.id === v.id);
  if (old && v.questions.join("\n") !== old.questions.join("\n") && h.applications.some((a) => a.vacancyId === v.id)) return "People have already answered these questions, so they cannot change.";
  return { ...h, vacancies: swap(h.vacancies, v) };
}

/** What a job page may show. */
export const publicJob = (v: Vacancy) => ({ code: v.code, title: v.title, description: v.description, requirements: v.requirements, location: v.location, contract: v.contract, start: v.start, end: v.end, closes: v.closes, fee: v.fee, per: v.per, questions: v.questions, contact: v.contact?.trim() ?? "" });
export const jobSlug = (v: Pick<Vacancy, "code">) => v.code.toLowerCase();
/** The public list, the first to close on top. Drafts and closed roles are not on it. */
export const openJobs = (h: Pick<Hiring, "vacancies">, today: string) => h.vacancies.filter((v) => isOpen(v, today)).toSorted((a, b) => (a.closes ?? "9").localeCompare(b.closes ?? "9") || a.code.localeCompare(b.code));

/* ---------- Applications ---------- */

const over = (a: Application) => a.stage === "declined" || a.stage === "withdrawn";
export type NewApplication = { vacancyId: string; name: string; email: string; phone: string; availability: string; experience: string; portfolio: string; cv?: string; answers: string[] };
/** The same email is the same person. They may apply for many roles, but once for each. */
export function apply(h: Hiring, input: NewApplication, today: string, act: Act): R {
  const v = vacancyOf(h, input);
  const email = input.email.trim().toLowerCase();
  if (!isOpen(v, today)) return "This role does not take applications now.";
  if (!input.name.trim()) return "Enter a name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a full email address.";
  if (!input.availability.trim()) return "Say when this person can work.";
  if (v.questions.some((_, i) => !input.answers[i]?.trim())) return "Answer every question.";
  const portfolio = input.portfolio.trim() ? safeLink(input.portfolio) : "";
  const cv = input.cv?.trim() ? safeLink(input.cv) : "";
  if (portfolio === null || cv === null) return "Paste a full link that starts with https://";
  // A sample person never gets a real application.
  const known = h.candidates.find((c) => c.email === email && (!isSignedIn() || isSharedId(c.id) === isSharedId(v.id)));
  const same = known && h.applications.find((a) => a.candidateId === known.id && a.vacancyId === v.id && !over(a));
  if (same) return `${known.name} already applied for this role: ${same.code}.`;
  const candidate = known ?? { id: nextId("p", h.candidates), name: input.name.trim(), email, phone: input.phone.trim() };
  const id = nextId("a", h.applications);
  const made: Application = { id, code: codeOf("A", id), vacancyId: v.id, candidateId: candidate.id, at: act.at, stage: "received", availability: input.availability.trim(), experience: input.experience.trim(), portfolio, ...(cv ? { cv } : {}), answers: input.answers.map((a) => a.trim()), reviews: [], offers: [], caseId: null, history: [] };
  return withApp({ ...h, candidates: known ? h.candidates : [...h.candidates, candidate] }, log(made, act, `Applied for ${v.title}`, "fon"));
}

/** Sent from the public job page. A visitor never learns the name or the number of an earlier application. */
export function applyInPublic(h: Hiring, input: NewApplication, today: string, act: Act): R {
  const email = input.email.trim().toLowerCase();
  const known = h.candidates.find((c) => c.email === email);
  if (known && h.applications.some((a) => a.candidateId === known.id && a.vacancyId === input.vacancyId && !over(a))) return "We already have an application for this role from this email address.";
  return apply(h, input, today, act);
}

/** Moves an application. "Hired" comes only from an accepted offer. */
export function moveTo(h: Hiring, id: string, stage: Stage, act: Act): R {
  const a = appById(h, id);
  const v = vacancyOf(h, a);
  if (a.stage === stage) return `This is already in ${stageLabel(stage)}.`;
  if (a.stage === "withdrawn") return "This application was withdrawn. The person has to apply again.";
  if (a.stage === "hired") return "This person is hired. End the engagement instead.";
  if (stage === "hired") return "This happens when the person accepts an offer.";
  if (stage === "selected" && placesHeld(h, v.id) >= v.places) return `All ${v.places} places are taken. Add a place, or free one first.`;
  const offers = a.offers.map((o, i) => (i === a.offers.length - 1 && o.answer === null ? { ...o, answer: "replaced" as const } : o));
  const ends = stage === "declined" || stage === "withdrawn";
  // An ended application gives its interview time back.
  const slots = ends ? h.slots.map((s) => (s.applicationId === id ? { ...s, applicationId: null } : s)) : h.slots;
  const said = act.by === PARTY ? "Withdrew the application" : `Moved to ${stageLabel(stage)}`;
  return withApp({ ...h, slots }, log({ ...a, stage, offers }, act, said, act.by === PARTY ? "fon" : stage === "interview" || stage === "declined" ? "them" : undefined));
}

export function review(h: Hiring, id: string, score: number | null, text: string, act: Act): R {
  const a = appById(h, id);
  if (!text.trim() && score === null) return "Write a note or pick a score.";
  return withApp(h, { ...a, reviews: [...a.reviews, { id: `r${a.reviews.length + 1}`, ...act, score, text: text.trim() }] });
}

/** A message that both sides read. Reviews stay with the hiring team. */
export function write(h: Hiring, id: string, text: string, act: Act): R {
  const a = appById(h, id);
  if (!text.trim()) return "Write a message.";
  if (over(a) && act.by === PARTY) return "This application is closed.";
  const messages = a.messages ?? [];
  return withApp(h, log({ ...a, messages: [...messages, { id: `m${messages.length + 1}`, ...act, text: text.trim() }] }, act, "Sent a message", act.by === PARTY ? "fon" : "them"));
}

/* ---------- Interviews ---------- */

export const slotOf = (h: Hiring, id: string) => h.slots.find((s) => s.applicationId === id);
export function addSlot(h: Hiring, vacancyId: string, at: string, act: Act): R {
  if (!at || Number.isNaN(Date.parse(at))) return "Pick a day and a time.";
  if (at <= act.at) return "Pick a time that has not passed.";
  if (h.slots.some((s) => s.vacancyId === vacancyId && s.at === at)) return "This time is already on the list.";
  return { ...h, slots: [...h.slots, { id: nextId("s", h.slots), vacancyId, at, applicationId: null }] };
}
export function removeSlot(h: Hiring, slotId: string): R {
  if (h.slots.find((s) => s.id === slotId)?.applicationId) return "Somebody booked this time. Move the interview first.";
  return { ...h, slots: h.slots.filter((s) => s.id !== slotId) };
}
/** One booking for each application: a new time gives the old one back. */
export function book(h: Hiring, id: string, slotId: string, act: Act): R {
  const a = appById(h, id);
  const slot = h.slots.find((s) => s.id === slotId && s.vacancyId === a.vacancyId);
  if (a.stage !== "interview") return "This application is not in the interview stage.";
  if (!slot || (slot.applicationId && slot.applicationId !== id)) return "This time was just taken. Pick another one.";
  if (slot.applicationId === id) return "This time is already booked for this person.";
  if (slot.at <= act.at) return "This time has passed.";
  const moved = !!slotOf(h, id);
  const slots = h.slots.map((s) => (s.id === slotId ? { ...s, applicationId: id } : s.applicationId === id ? { ...s, applicationId: null } : s));
  return withApp({ ...h, slots }, log(a, act, moved ? "Moved the interview" : "Booked an interview", act.by === PARTY ? "fon" : "them"));
}

/* ---------- Offers ---------- */

export type OfferInput = Pick<Offer, "start" | "end" | "per" | "terms"> & { fee: number | null };
export const currentOffer = (a: Application) => a.offers.findLast((o) => o.answer !== "replaced");
export function makeOffer(h: Hiring, id: string, input: OfferInput, act: Act): R {
  const a = appById(h, id);
  if (a.stage !== "selected") return "Select this person first. That keeps a place for them.";
  if (!input.start || !input.end) return "Enter the working dates.";
  if (input.end < input.start) return "The last day is before the first day.";
  if (input.fee === null || !(input.fee >= 0)) return "Enter the fee.";
  if (!input.terms.trim()) return "Enter the payment terms.";
  const n = a.offers.length + 1;
  const offers = [...a.offers.map((o) => (o.answer === null ? { ...o, answer: "replaced" as const } : o)), { ...input, fee: input.fee, terms: input.terms.trim(), n, ...act, answer: null, note: "" }];
  return withApp(h, log({ ...a, offers }, act, `Made offer version ${n}`, "them"));
}
export const feeText = (fee: number, per: Per) => `€${fee.toLocaleString("en-IE")} ${PER.find((p) => p.id === per)!.label}`;
export const offerText = (title: string, o: Pick<Offer, "start" | "end" | "fee" | "per" | "terms">) => `${title}, ${formatDate(o.start)} to ${formatDate(o.end)} ${o.end.slice(0, 4)}, ${feeText(o.fee, o.per)}. ${o.terms}`;

/** Accepting opens one crew case. The fee stays in the offer, because more people may read the case. */
export function answerOffer(h: Hiring, cases: Case[], id: string, n: number, answer: "accepted" | "declined" | "change", note: string, act: Act): { hiring: Hiring; cases: Case[] } | string {
  const a = appById(h, id);
  const last = a.offers.at(-1);
  if (a.stage === "hired") return "This offer was already accepted.";
  if (a.stage !== "selected" || !last || last.answer === "replaced") return "There is no offer to answer.";
  if (last.n !== n) return `Offer version ${last.n} replaced this one. Read that one.`;
  if (last.answer) return "This offer was already answered.";
  if (answer === "change" && !note.trim()) return "Say what should change.";
  const v = vacancyOf(h, a);
  const answered = { ...a, offers: a.offers.with(-1, { ...last, answer, note: note.trim() }) };
  if (answer !== "accepted") {
    const next = withApp(h, log(answered, act, answer === "change" ? `Asked to change offer version ${n}` : `Declined offer version ${n}`, "fon"));
    if (answer === "change") return { hiring: next, cases };
    const freed = moveTo(next, id, "declined", act);
    return typeof freed === "string" ? freed : { hiring: freed, cases };
  }
  const person = candidateOf(h, a);
  const input = { typeId: "crew", scope: v.scope, party: person.name, contact: v.title, ownerId: ownerOr("people-lead") };
  const staff = { by: last.by, at: act.at };
  let made = openCase(cases, input, staff);
  // The same person, or a namesake, may already work in this episode in another role.
  if (typeof made === "string") made = openCase(cases, { ...input, party: `${person.name} (${a.code})` }, staff);
  const steps: ((c: Case) => Case | string)[] = [
    (c) => submit(c, c.items[0].id, 0, { text: `${v.title}, ${formatDate(last.start)} to ${formatDate(last.end)} ${last.end.slice(0, 4)}. The fee and payment terms are in the accepted offer ${a.code}, version ${n}.`, link: "" }, staff),
    (c) => submit(c, c.items[1].id, 0, { text: `Accepted offer version ${n}.`, link: "" }, act),
    (c) => decide(c, c.items[1].id, 1, "accepted", "", staff),
    (c) => moveStage(c, 1, staff),
  ];
  for (const step of steps) if (typeof made !== "string") made = step(made);
  if (typeof made === "string") return made;
  return { hiring: withApp(h, log({ ...answered, stage: "hired", caseId: made.id }, act, `Accepted offer version ${n}. Case ${made.code} opened`, "fon")), cases: [...cases, made] };
}

/** Frees the place and stops the case together. Work in other episodes is not touched. */
export function endEngagement(h: Hiring, cases: Case[], id: string, reason: string, act: Act): { hiring: Hiring; cases: Case[] } | string {
  const a = appById(h, id);
  if (a.stage !== "hired") return "This person is not hired for this role.";
  if (!reason.trim()) return "Say why it ends.";
  const c = cases.find((x) => x.id === a.caseId);
  const stopped = c && !c.outcome ? finish(c, "cancelled", reason, act) : c;
  if (typeof stopped === "string") return stopped;
  return { hiring: withApp(h, log({ ...a, stage: "withdrawn" }, act, `Ended the engagement: ${reason.trim()}`, "them")), cases: stopped ? cases.map((x) => (x.id === stopped.id ? stopped : x)) : cases };
}

export type CandidateStep = { label: string; state: "done" | "now" | "next" };
/** How far an application is, in the words of the candidate. A selected person without an offer reads the same as one in review. */
function candidateSteps(a: Application, offered: boolean): CandidateStep[] {
  const met = a.stage === "interview" || a.history.some((e) => e.text === "Moved to Interview" || e.text === "Booked an interview");
  const labels = ["Received", "In review", "Interview", "Offer", "Accepted"];
  const reached = a.stage === "hired" ? 5 : offered ? 3 : a.stage === "interview" ? 2 : met ? 3 : a.stage === "received" ? 0 : a.stage === "reserve" ? 2 : 1;
  const running = a.stage === "hired" ? -1 : offered ? 3 : a.stage === "interview" ? 2 : met || a.stage === "reserve" ? -1 : reached;
  return labels.map((label, i): CandidateStep => ({ label, state: i === running ? "now" : i < reached ? "done" : "next" }))
    // Nobody is told they missed an interview that was never planned, and an ended application has no next step.
    .filter((x) => !(x.label === "Interview" && !met && reached > 2) && !(over(a) && x.state !== "done"));
}

/** Everything a candidate may see: their own status, times, offer and messages. Reviews and other people never appear. */
export function candidateView(h: Hiring, a: Application, now: string) {
  const v = vacancyOf(h, a);
  const offer = a.stage === "selected" || a.stage === "hired" ? currentOffer(a) : undefined;
  const mine = slotOf(h, a.id);
  const status: Record<Stage, string> = { received: "Received", shortlist: "In review", interview: "Interview", selected: offer ? "Offer" : "In review", hired: "Accepted", reserve: "On the reserve list", declined: "Not selected", withdrawn: "Withdrawn" };
  return {
    code: a.code, name: candidateOf(h, a).name, job: publicJob(v), status: status[a.stage], canWithdraw: !over(a) && a.stage !== "hired",
    interview: a.stage === "interview" && mine ? mine.at : null,
    times: a.stage === "interview" ? h.slots.filter((s) => s.vacancyId === v.id && !s.applicationId && s.at > now).map((s) => ({ id: s.id, at: s.at })).sort((x, y) => x.at.localeCompare(y.at)) : [],
    offer: offer ? { n: offer.n, text: offerText(v.title, offer), answer: offer.answer } : null,
    steps: candidateSteps(a, !!offer), mayWrite: !over(a),
    messages: (a.messages ?? []).map((m) => ({ id: m.id, at: m.at, us: m.by === PARTY, text: m.text })),
  };
}

/* ---------- Shifts ---------- */

/** The real moment of a local time, also around the change to summer or winter time. */
export function momentOf(local: string, zone: string): number {
  const asUtc = Date.parse(`${local}:00Z`);
  const offset = (ms: number) => Date.parse(`${new Date(ms).toLocaleString("sv-SE", { timeZone: zone }).replace(" ", "T")}Z`) - ms;
  return asUtc - offset(asUtc - offset(asUtc));
}
const LOCAL = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
export const crewCases = (cases: Case[], scope?: Scope) => cases.filter((c) => c.typeId === "crew" && (!scope || c.scope === scope));
/** The person on a shift. A stopped case leaves the shift open again. */
export const workerOn = (s: Shift, cases: Case[]) => cases.find((c) => c.id === s.caseId && c.typeId === "crew" && c.scope === s.scope && c.outcome?.kind !== "cancelled");
const whoIs = (h: Hiring, c: Case) => h.applications.find((a) => a.caseId === c.id && a.stage === "hired")?.candidateId ?? c.party.toLowerCase();

export function saveShift(h: Hiring, cases: Case[], input: Shift): R {
  if (!input.role.trim()) return "Enter the role.";
  if (!LOCAL.test(input.start) || !LOCAL.test(input.end)) return "Enter when the shift starts and ends.";
  const [from, to] = [momentOf(input.start, input.zone), momentOf(input.end, input.zone)];
  if (to <= from) return "The shift ends before it starts.";
  if (to - from > 24 * 3_600_000) return "A shift can last up to 24 hours.";
  if (h.hours.some((x) => x.shiftId === input.id)) return "Hours were already entered for this shift.";
  const worker = input.caseId ? workerOn(input, cases) : undefined;
  if (input.caseId && !worker) return "This person has no active agreement in this episode.";
  if (worker && isSignedIn() && isSharedId(input.id) !== isSharedId(worker.id)) return "This is a sample person. Choose somebody with a real agreement, or leave the shift open.";
  const clash = worker && h.shifts.find((s) => {
    const other = s.id !== input.id && workerOn(s, cases);
    return other && whoIs(h, other) === whoIs(h, worker) && momentOf(s.start, s.zone) < to && momentOf(s.end, s.zone) > from;
  });
  if (clash) return `${worker.party} already works then: ${clash.role}, ${clash.start.replace("T", " ")}.`;
  return { ...h, shifts: swap(h.shifts, { ...input, role: input.role.trim(), worksite: input.worksite.trim() }) };
}
export const newShiftId = (h: Hiring) => nextId("t", h.shifts);
export const removeShift = (h: Hiring, id: string): R => (h.hours.some((x) => x.shiftId === id) ? "Hours were already entered for this shift." : { ...h, shifts: h.shifts.filter((s) => s.id !== id) });

/** Each part has its own state. A signed contract says nothing about the badge. */
export function readiness(c: Case, h: Hiring) {
  const item = (n: number) => { const found = c.items.find((i) => i.id === `${c.id}-${n}`); return !!found && ["accepted", "waived"].includes(itemState(found)); };
  return [
    { label: "Contract", done: item(3) }, { label: "Badge", done: item(4) }, { label: "Briefing", done: item(6) },
    { label: "Shift", done: h.shifts.some((s) => s.caseId === c.id) },
  ];
}

/* ---------- Hours ---------- */

export type HoursInput = Pick<Hours, "start" | "end" | "pause" | "expenses" | "receipt" | "note">;
export const workedHours = (x: Pick<Hours, "start" | "end" | "pause">, zone: string) => Math.round(((momentOf(x.end, zone) - momentOf(x.start, zone)) / 60_000 - x.pause) / 0.6) / 100;
export function enterHours(h: Hiring, cases: Case[], shiftId: string, input: HoursInput, act: Act): R {
  const shift = h.shifts.find((s) => s.id === shiftId)!;
  const old = h.hours.find((x) => x.shiftId === shiftId);
  if (!workerOn(shift, cases)) return "Nobody is on this shift.";
  if (old?.state === "approved") return "These hours are approved. Return them first.";
  if (!LOCAL.test(input.start) || !LOCAL.test(input.end)) return "Enter when the work started and ended.";
  if (!(input.pause >= 0) || !(input.expenses >= 0)) return "Breaks and expenses cannot be below 0.";
  const worked = workedHours(input, shift.zone);
  if (worked <= 0) return "The end has to be after the start and the breaks.";
  if (worked > 24) return "One shift can have up to 24 hours.";
  const receipt = input.receipt.trim() ? safeLink(input.receipt) : "";
  if (receipt === null) return "Paste a full link that starts with https://";
  if (input.expenses && !receipt) return "Add a link to the receipt for the expenses.";
  const next: Hours = { ...input, receipt, note: input.note.trim(), shiftId, caseId: shift.caseId!, version: (old?.version ?? 0) + 1, state: "submitted", reason: "", ...act };
  return { ...h, hours: [...h.hours.filter((x) => x.shiftId !== shiftId), next] };
}
export function decideHours(h: Hiring, shiftId: string, version: number, state: "approved" | "returned", reason: string): R {
  const x = h.hours.find((y) => y.shiftId === shiftId);
  if (!x || x.version !== version) return "These hours changed in the meantime. Look at them again.";
  if (x.state === state) return `These hours are already ${state}.`;
  if (state === "returned" && !reason.trim()) return "Say what needs to change.";
  return { ...h, hours: h.hours.map((y) => (y === x ? { ...x, state, reason: reason.trim() } : y)) };
}
/** Approved hours only, one row for each shift. */
export function hoursRows(h: Hiring, cases: Case[], scope: Scope): (string | number)[][] {
  const rows = h.hours.filter((x) => x.state === "approved").flatMap((x) => {
    const s = h.shifts.find((y) => y.id === x.shiftId);
    const c = cases.find((y) => y.id === x.caseId);
    if (!s || !c || (scope !== "all" && s.scope !== scope)) return [];
    const offer = h.applications.find((a) => a.caseId === c.id && a.stage === "hired")?.offers.findLast((o) => o.answer === "accepted");
    return [[s.id, c.code, c.party, s.role, x.start, x.end, workedHours(x, s.zone), x.expenses, offer ? feeText(offer.fee, offer.per) : "See the contract", x.receipt]];
  });
  return [["Shift", "Case", "Person", "Role", "Start", "End", "Hours", "Expenses EUR", "Agreed fee", "Receipt"], ...rows];
}

/* ---------- What waits for one person ---------- */

/** Worked out from the applications, so it disappears when the work is done. */
export function hiringSteps(h: Hiring, personId: string) {
  return h.vacancies.filter((v) => !personId || v.ownerId === personId).flatMap((v) => {
    const apps = h.applications.filter((a) => a.vacancyId === v.id);
    const count = (n: number, one: string, many: string) => (n ? [{ id: `${v.id} ${one}`, vacancyId: v.id, scope: v.scope, text: `${n} ${n === 1 ? one : many}`, title: v.title, code: v.code }] : []);
    return [
      ...count(apps.filter((a) => a.stage === "received").length, "new application to review", "new applications to review"),
      ...count(apps.filter((a) => a.stage === "selected" && !currentOffer(a)).length, "selected person needs an offer", "selected people need an offer"),
      ...count(apps.filter((a) => a.stage === "selected" && currentOffer(a)?.answer === "change").length, "offer change to answer", "offer changes to answer"),
    ];
  });
}

/* ---------- Sample: invented people, built with the same rules ---------- */

function sample(): Hiring {
  let h: Hiring = { vacancies: [], candidates: [], applications: [], slots: [], shifts: [], hours: [] };
  const ok = (r: R) => { if (typeof r === "string") throw new Error(r); h = r; };
  const day = (d: number, by: string): Act => ({ by, at: `2026-12-${String(d).padStart(2, "0")}T10:00:00.000Z` });
  const job = (ownerId: string, change: Partial<Vacancy>) => ok(saveVacancy(h, { ...newVacancy(h, "s2-e03", ownerId), location: "Lisbon, Portugal", contact: "Crew desk, crew@example.com", ...change }));
  const person = (vacancyId: string, name: string, d: number, availability: string, experience: string, answers: string[] = []) =>
    ok(apply(h, { vacancyId, name, email: `${name.toLowerCase().replace(" ", ".")}@example.com`, phone: "", availability, experience, portfolio: "", answers }, "2026-12-12", day(d, PARTY)));
  job("creative-lead", { title: "Illustrator", teamId: "creative", state: "open", places: 1, fee: 1200, per: "fixed", start: "2027-01-18", end: "2027-02-12", closes: "2027-01-10", description: "Draw the characters and the poster for the episode.", requirements: "A portfolio with character work.", questions: ["Which tools do you use?"] });
  job("production-lead", { title: "Stage hand", state: "open", places: 2, fee: 180, per: "day", start: "2027-03-10", end: "2027-03-14", closes: "2027-02-01", description: "Build, changeovers and load-out on the main stage.", requirements: "Able to lift 25 kg. Safety shoes." });
  job("people-lead", { title: "Box office host", places: 3, per: "hour" });
  person("v1", "Mira Sol", 18, "From 18 January, full time", "Six years of poster and character work.", ["Procreate and Illustrator"]);
  person("v1", "Tomas Reed", 16, "Evenings until 1 February", "Comics and stickers.", ["Ink and Photoshop"]);
  person("v2", "Ana Vale", 12, "All dates", "Three festivals as a stage hand.");
  person("v2", "Leo Marsh", 14, "11 to 14 March", "Theatre crew.");
  person("v2", "Mira Sol", 18, "13 and 14 March", "Helped at two club nights.");
  ok(moveTo(h, "a2", "interview", day(19, "creative-lead")));
  for (const t of ["2027-01-12T10:00", "2027-01-12T11:00", "2027-01-13T15:00"]) ok(addSlot(h, "v1", `${t}:00.000Z`, day(19, "creative-lead")));
  ok(review(h, "a2", 4, "Strong line work. Ask about deadlines.", day(19, "creative-lead")));
  const terms = { start: "2027-03-10", end: "2027-03-14", fee: 180, per: "day" as const, terms: "Paid 14 days after the event." };
  for (const [id, d] of [["a3", 15], ["a4", 20]] as const) { ok(moveTo(h, id, "selected", day(d, "people-lead"))); ok(makeOffer(h, id, terms, day(d, "people-lead"))); }
  // Ana's crew case is C-005 in the sample cases.
  h = { ...h, applications: h.applications.map((a) => (a.id === "a3" ? log({ ...a, stage: "hired", caseId: "c5", offers: [{ ...a.offers[0], answer: "accepted" }] }, day(16, PARTY), "Accepted offer version 1. Case C-005 opened", "fon") : a)) };
  const shift = (id: string, start: string, end: string, caseId: string | null): Shift => ({ id, scope: "s2-e03", role: "Stage hand", teamId: "production", worksite: "Main stage", start, end, zone: "Europe/Lisbon", caseId });
  h = { ...h, shifts: [shift("t1", "2027-03-12T08:00", "2027-03-12T16:00", "c5"), shift("t2", "2027-03-12T16:00", "2027-03-13T01:00", null), shift("t3", "2027-03-14T00:30", "2027-03-14T08:30", null)] };
  return h;
}
export const SAMPLE_HIRING: Hiring = sample();
