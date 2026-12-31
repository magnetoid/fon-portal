/**
 * Production: the timetable, its releases, and control of the show day.
 * The time of a set lives in its booking (artists.ts) and is only read here. A release is a copy that never changes.
 * Every change returns a new state, or a sentence that says why nothing changed.
 */
import { bookingById, caseOf, clashes, cueState, hasSlot, lastRun, riderChanged, riderOf, runLabel, statusOf, type Artists } from "./artists";
import type { Act, Case } from "./cases";
import { momentOf } from "./hiring";
import { isSignedIn, ownerOr } from "./me";
import { codeOf, isSharedId, nextId } from "./numbering";
import type { Deadline, Decision, Requirement } from "./readiness";
import type { Batch, Category, Nomination, Organisation, Plot, SiteDeal, Zone } from "./site";
import { addDays, formatDate, personName, type Scope } from "./work";

export const KINDS = [
  { id: "build", label: "Build" }, { id: "soundcheck", label: "Soundcheck" }, { id: "doors", label: "Doors open" }, { id: "break", label: "Break" },
  { id: "curfew", label: "Curfew" }, { id: "strike", label: "Load-out" }, { id: "other", label: "Other" },
] as const;
export type Kind = (typeof KINDS)[number]["id"] | "set" | "changeover";
export const kindLabel = (kind: Kind) => (kind === "set" ? "Set" : kind === "changeover" ? "Changeover" : KINDS.find((k) => k.id === kind)!.label);
/** These are one moment, without a length. */
const isPoint = (kind: Kind) => kind === "doors" || kind === "curfew";

/** Everything in the timetable except the sets. An empty stage means the whole site. */
export type Block = { id: string; scope: Scope; kind: Exclude<Kind, "set" | "changeover">; stage: string; title: string; start: string; end: string; zone: string; ownerId: string; equipment: string; /** Only until the database knows. */ removed?: Act };
/** What production adds to a booked set. `changeover` is in minutes, before the set. */
export type SetPlan = { bookingId: string; ownerId: string; equipment: string; changeover: number; /** The version of the rider that this plan was last checked against. */ rider?: number };
export type Item = Omit<Block, "kind"> & { kind: Kind; bookingId: string | null; tentative: boolean; /** The operators of its cues, who have to read a change as well. */ also?: string[] };
export type Release = { id: string; scope: Scope; n: number; at: string; by: string; note: string; items: Item[]; changes: Change[]; acks: { by: string; at: string }[] };
export type Change = { id: string; title: string; text: string[]; people: string[] };
export type Incident = { id: string; code: string; scope: Scope; title: string; stage: string; seen: string; by: string; ownerId: string; updates: { by: string; at: string; text: string }[]; closed: { by: string; at: string; text: string } | null };
export type Handover = { id: string; scope: Scope; from: string | null; to: string; at: string; note: string; open: string[]; taken: string | null; removed?: Act };
export type Production = {
  /** Changes written down while there was no network. Missing in older saves. */
  offline?: import("./offline").OfflineNote[]; maps?: import("./sitemap").SiteMap[];
  /** By when each opening is decided, and by whom. */
  deadlines?: Deadline[];
  blocks: Block[]; plans: SetPlan[]; releases: Release[]; incidents: Incident[]; handovers: Handover[];
  requirements: Requirement[]; decisions: Decision[];
  plots: Plot[]; deals: SiteDeal[]; zones: Zone[]; categories: Category[]; organisations: Organisation[]; nominations: Nomination[]; batches: Batch[];
};
export type R = Production | string;

export const swap = <T extends { id: string }>(list: T[], next: T) => (list.some((x) => x.id === next.id) ? list.map((x) => (x.id === next.id ? next : x)) : [...list, next]);
export { nextId };
export const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/* ---------- Timetable ---------- */

/** Moves a venue time by minutes, on the clock of the venue. */
export const shiftTime = (local: string, minutes: number) => new Date(Date.parse(`${local}:00Z`) + minutes * 60_000).toISOString().slice(0, 16);
/** A show day lasts until six in the morning, so a set at 00:30 belongs to the evening before. */
export const showDay = (local: string) => (local.slice(11) < "06:00" ? addDays(local.slice(0, 10), -1) : local.slice(0, 10));
export const planFor = (s: Production, bookingId: string): SetPlan => s.plans.find((p) => p.bookingId === bookingId) ?? { bookingId, ownerId: ownerOr("production-lead"), equipment: "", changeover: 0 };

/** Whether an event has production records or bookings that people made who were signed in. */
export const isReal = (s: Partial<Production>, bookings: { id: string; scope: string }[], scope: Scope) => bookings.some((b) => b.scope === scope && isSharedId(b.id))
  || [s.blocks, s.requirements, s.plots, s.zones, s.incidents].some((list) => list?.some((x) => x.scope === scope && isSharedId(x.id)))
  || !!s.deadlines?.some((d) => d.scope === scope && d.id) || !!s.deals?.some((d) => d.scope === scope && isSharedId(d.id) && isSharedId(d.vendorId));
/** For somebody signed in, sample artists never get into the timetable of an event that has its own. */
const bookingsIn = (s: Production, artists: Artists, scope: Scope) => {
  const here = artists.bookings.filter((b) => b.scope === scope && !b.ended);
  return isSignedIn() && isReal(s, here, scope) ? here.filter((b) => isSharedId(b.id)) : here;
};

/** The working timetable of one episode. Sets without agreed terms are tentative and are never released. */
export function timetable(s: Production, artists: Artists, cases: Case[], today: string, scope: Scope): Item[] {
  const sets = bookingsIn(s, artists, scope).filter((b) => hasSlot(b.slot)).flatMap((b): Item[] => {
    const status = statusOf(b, cases, today);
    if (["enquiry", "hold-expired", "offer-expired"].includes(status)) return [];
    const plan = planFor(s, b.id);
    const also = [...new Set(artists.cues.filter((q) => q.bookingId === b.id && q.operatorId && q.operatorId !== plan.ownerId).map((q) => q.operatorId))].sort();
    const set: Item = { ...(also.length ? { also } : {}), id: b.id, scope, kind: "set", title: b.artist, ...b.slot, stage: b.slot.stage.trim(), ownerId: plan.ownerId, equipment: plan.equipment, bookingId: b.id, tentative: !["confirmed", "contracting"].includes(status) };
    return plan.changeover ? [{ ...set, also: undefined, id: `${b.id}-change`, kind: "changeover", title: `Changeover for ${b.artist}`, start: shiftTime(set.start, -plan.changeover), end: set.start }, set] : [set];
  });
  const own = s.blocks.filter((b) => b.scope === scope).map((b): Item => ({ ...b, bookingId: null, tentative: false }));
  return [...sets, ...own].sort((a, b) => momentOf(a.start, a.zone) - momentOf(b.start, b.zone) || a.stage.localeCompare(b.stage));
}

export type Conflict = { a: Item; b: Item; why: "stage" | "curfew" | "person" | "equipment"; blocks: boolean };
/** A stage can hold one thing at a time, so that stops a release. One person or one device in two places is a warning. */
export function conflicts(items: Item[]): Conflict[] {
  const found: Conflict[] = [];
  const from = (x: Item) => momentOf(x.start, x.zone);
  const to = (x: Item) => momentOf(x.end, x.zone);
  items.forEach((a, i) => items.slice(i + 1).forEach((b) => {
    const add = (why: Conflict["why"]) => found.push({ a, b, why, blocks: (why === "stage" || why === "curfew") && !a.tentative && !b.tentative });
    const curfew = [a, b].find((x) => x.kind === "curfew");
    if (curfew) {
      const other = curfew === a ? b : a;
      if (!["curfew", "strike"].includes(other.kind) && (!curfew.stage || same(curfew.stage, other.stage)) && showDay(other.start) === showDay(curfew.start) && to(other) > from(curfew)) add("curfew");
      return;
    }
    if (!(from(a) < to(b) && from(b) < to(a))) return;
    if (a.stage && same(a.stage, b.stage)) add("stage");
    if (a.ownerId && a.ownerId === b.ownerId && !(a.stage && same(a.stage, b.stage))) add("person");
    if (a.equipment.trim() && same(a.equipment, b.equipment)) add("equipment");
  }));
  return found;
}
export const conflictText = ({ a, b, why }: Conflict) =>
  why === "stage" ? `${a.title} and ${b.title} overlap on ${a.stage}` : why === "curfew" ? `${(a.kind === "curfew" ? b : a).title} ends after the curfew`
    : why === "person" ? `${personName(a.ownerId)} is needed at ${a.title} and ${b.title}` : `${a.equipment} is needed at ${a.title} and ${b.title}`;

export function saveBlock(s: Production, input: Block): R {
  if (!input.title.trim()) return "Enter a name.";
  if (!input.start) return "Enter when it starts.";
  const end = isPoint(input.kind) ? input.start : input.end;
  if (!end) return "Enter when it ends.";
  if (!isPoint(input.kind) && momentOf(end, input.zone) <= momentOf(input.start, input.zone)) return "It ends before it starts.";
  const block = { ...input, id: input.id || nextId("k", s.blocks), title: input.title.trim(), stage: input.stage.trim(), end };
  return { ...s, blocks: swap(s.blocks, block) };
}
export const removeBlock = (s: Production, id: string): Production => ({ ...s, blocks: s.blocks.filter((b) => b.id !== id) });
export function savePlan(s: Production, plan: SetPlan): R {
  if (!Number.isInteger(plan.changeover) || plan.changeover < 0 || plan.changeover > 240) return "A changeover can last up to 240 minutes.";
  return { ...s, plans: [...s.plans.filter((p) => p.bookingId !== plan.bookingId), plan] };
}

/* ---------- Releases ---------- */

export const releasesOf = (s: Production, scope: Scope) => s.releases.filter((r) => r.scope === scope).sort((a, b) => a.n - b.n);
export const lastRelease = (s: Production, scope: Scope) => releasesOf(s, scope).at(-1);
export const timeText = (x: Pick<Item, "start" | "end">) => `${formatDate(x.start.slice(0, 10))}, ${x.start.slice(11)}${x.end === x.start ? "" : ` to ${x.end.slice(11)}`}`;
export function changesBetween(before: Item[], now: Item[]): Change[] {
  const stage = (x: Item) => x.stage || "Whole site";
  const ids = [...new Set([...before, ...now].map((x) => x.id))];
  return ids.flatMap((id): Change[] => {
    const a = before.find((x) => x.id === id);
    const b = now.find((x) => x.id === id);
    if (!a || !b) { const x = (a ?? b)!; return [{ id, title: x.title, text: [b ? `Added: ${stage(x)}, ${timeText(x)}` : "Removed"], people: [...new Set([x.ownerId, ...(x.also ?? [])])].filter(Boolean) }]; }
    const text = [
      ...(a.title !== b.title ? [`Name: ${a.title} to ${b.title}`] : []),
      ...(timeText(a) !== timeText(b) || a.zone !== b.zone ? [`Time: ${timeText(a)} to ${timeText(b)}`] : []),
      ...(!same(a.stage, b.stage) ? [`Stage: ${stage(a)} to ${stage(b)}`] : []),
      ...(a.ownerId !== b.ownerId ? [`Person: ${personName(a.ownerId)} to ${personName(b.ownerId)}`] : []),
      ...(a.equipment !== b.equipment ? [`Equipment: ${a.equipment || "none"} to ${b.equipment || "none"}`] : []),
    ];
    return text.length ? [{ id, title: b.title, text, people: [...new Set([a.ownerId, b.ownerId, ...(a.also ?? []), ...(b.also ?? [])].filter(Boolean))] }] : [];
  });
}
export const unreleased = (s: Production, items: Item[], scope: Scope) => changesBetween(lastRelease(s, scope)?.items ?? [], items.filter((x) => !x.tentative));
/** `seen` is the version the person was looking at, so two people cannot release over each other. */
export function release(s: Production, scope: Scope, items: Item[], seen: number, note: string, act: Act): R {
  const last = lastRelease(s, scope);
  if ((last?.n ?? 0) !== seen) return `Version ${last!.n} was already released. Read it first.`;
  const firm = items.filter((x) => !x.tentative);
  if (!firm.length) return "There is nothing agreed to release.";
  const stop = conflicts(firm).find((c) => c.blocks);
  if (stop) return `${conflictText(stop)}. Solve this first.`;
  const changes = changesBetween(last?.items ?? [], firm);
  if (!changes.length) return "Nothing changed since the last release.";
  return { ...s, releases: [...s.releases, { id: nextId("r", s.releases), scope, n: seen + 1, ...act, note: note.trim(), items: firm, changes, acks: [] }] };
}
/** People whose items changed in this version. */
export const affected = (r: Release) => [...new Set(r.changes.flatMap((c) => c.people))];
export const waitingAcks = (r: Release) => affected(r).filter((p) => p !== r.by && !r.acks.some((a) => a.by === p));
export function acknowledge(s: Production, releaseId: string, act: Act): R {
  const r = s.releases.find((x) => x.id === releaseId)!;
  if (lastRelease(s, r.scope)!.id !== releaseId) return "A newer version was released. Read that one.";
  if (!waitingAcks(r).includes(act.by)) return "Nothing here waits for you.";
  return { ...s, releases: swap(s.releases, { ...r, acks: [...r.acks, act] }) };
}

export const safe = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export type PackedCue = { id: string; at: string; stage: string; artist: string; title: string; fileVersion: number; operatorId: string; fallback: string; note: string; ready: boolean; last: string };
/** The cues of a released timetable, at the released times. A cue without its own minute stands at the start of the set. */
export const cuePack = (artists: Artists, items: Item[]): PackedCue[] => items.filter((x) => x.kind === "set").flatMap((x) => artists.cues.filter((q) => q.bookingId === x.bookingId && !bookingById(artists, q.bookingId)?.ended).map((q): PackedCue => {
  const run = lastRun(q);
  return { id: q.id, at: shiftTime(x.start, q.offset ?? 0), stage: x.stage, artist: x.title, title: q.title, fileVersion: q.fileVersion, operatorId: q.operatorId, fallback: q.fallback, note: [q.format, q.timebase].filter(Boolean).join(", "), ready: cueState(artists, q) === "ready", last: run ? runLabel(run) : "" };
})).sort((a, b) => a.at.localeCompare(b.at));

/** One file that opens without a network. */
export function releaseFile(r: Release, episode: string, cues: PackedCue[] = []): string {
  const pack = cues.length ? `<h2>Visual cues</h2><table><tr><th>Time</th><th>Stage and set</th><th>Cue</th><th>Operator</th><th>If it fails</th></tr>${cues.map((q) => `<tr><td>${safe(`${formatDate(q.at.slice(0, 10))}, ${q.at.slice(11)}`)}</td><td>${safe(`${q.stage}, ${q.artist}`)}</td><td>${safe(`${q.title}, file version ${q.fileVersion}${q.note ? `, ${q.note}` : ""}${q.ready ? "" : ". Not tested"}`)}</td><td>${safe(personName(q.operatorId))}</td><td>${safe(q.fallback || "Nothing yet")}</td></tr>`).join("")}</table>` : "";
  const zone = r.items[0]?.zone ?? "";
  const days = [...new Set(r.items.map((x) => showDay(x.start)))].sort();
  const day = (d: string) => `<h2>${safe(`${formatDate(d)} ${d.slice(0, 4)}`)}</h2><table><tr><th>Time</th><th>Stage</th><th>What</th><th>Person</th><th>Equipment</th></tr>${r.items.filter((x) => showDay(x.start) === d).map((x) => `<tr><td>${safe(timeText(x))}</td><td>${safe(x.stage || "Whole site")}</td><td>${safe(x.title)}</td><td>${safe(personName(x.ownerId))}</td><td>${safe(x.equipment)}</td></tr>`).join("")}</table>`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(episode)}, timetable ${r.n}</title><style>body{font:15px/1.5 sans-serif;margin:24px}table{border-collapse:collapse;width:100%}td,th{padding:6px 8px;border:1px solid #999;text-align:left}</style><h1>${safe(episode)}, timetable version ${r.n}</h1><p>Released ${safe(r.at.slice(0, 16).replace("T", " "))} UTC by ${safe(personName(r.by))}. Times are local, ${safe(zone)}. A newer version may exist.</p>${days.map(day).join("")}${pack}</html>`;
}

/** What happens now and what comes next. `now` is in milliseconds, and 0 means not known yet. */
export function nowAndNext(items: Item[], now: number) {
  const timed = items.filter((x) => !x.tentative);
  const next = timed.find((x) => momentOf(x.start, x.zone) > now);
  return { current: now ? timed.filter((x) => momentOf(x.start, x.zone) <= now && momentOf(x.end, x.zone) > now) : [], next: now ? next : undefined };
}

/* ---------- Incidents and handover ---------- */

export type NewIncident = Pick<Incident, "scope" | "title" | "stage" | "ownerId"> & { seen: string; zone: string };
export function openIncident(s: Production, input: NewIncident, act: Act): R {
  if (!input.title.trim()) return "Say what happened.";
  if (!input.seen) return "Enter when it was seen.";
  const seen = momentOf(input.seen, input.zone);
  if (seen > Date.parse(act.at) + 60_000) return "That time has not come yet.";
  const id = nextId("i", s.incidents);
  return { ...s, incidents: [...s.incidents, { id, code: codeOf("I", id), scope: input.scope, title: input.title.trim(), stage: input.stage.trim(), seen: new Date(seen).toISOString(), by: act.by, ownerId: input.ownerId, updates: [], closed: null }] };
}
export function updateIncident(s: Production, id: string, text: string, ownerId: string, close: boolean, act: Act): R {
  const i = s.incidents.find((x) => x.id === id)!;
  if (i.closed) return "This incident is closed.";
  if (!text.trim()) return close ? "Say how it was solved." : "Write what was decided.";
  const entry = { ...act, text: text.trim() };
  const next: Incident = close ? { ...i, closed: entry } : { ...i, ownerId, updates: [...i.updates, { ...entry, text: ownerId === i.ownerId ? entry.text : `${entry.text} Now with ${personName(ownerId)}.` }] };
  return { ...s, incidents: swap(s.incidents, next) };
}
export const openIncidents = (s: Production, scope: Scope) => s.incidents.filter((i) => i.scope === scope && !i.closed);

const handoversOf = (s: Production, scope: Scope) => s.handovers.filter((h) => h.scope === scope);
export const inControl = (s: Production, scope: Scope) => handoversOf(s, scope).findLast((h) => h.taken)?.to ?? null;
export const pendingHandover = (s: Production, scope: Scope) => handoversOf(s, scope).find((h) => !h.taken);
/** Control never disappears: the earlier person has it until the next one takes it. */
export function handOver(s: Production, scope: Scope, to: string, note: string, act: Act): R {
  const holder = inControl(s, scope);
  if (pendingHandover(s, scope)) return "A handover is already waiting.";
  if (holder && holder !== act.by) return `${personName(holder)} has control, so only they can hand it over.`;
  if (holder && to === act.by) return "You already have control.";
  if (holder && !note.trim()) return "Write what the next person has to know.";
  const own = !holder && to === act.by;
  return { ...s, handovers: [...s.handovers, { id: nextId("h", s.handovers), scope, from: holder, to, at: act.at, note: note.trim(), open: openIncidents(s, scope).map((i) => i.id), taken: own ? act.at : null }] };
}
export function takeOver(s: Production, id: string, act: Act): R {
  const h = s.handovers.find((x) => x.id === id)!;
  if (h.taken) return "This handover is finished.";
  if (h.to !== act.by) return `This handover is for ${personName(h.to)}.`;
  // Open incidents go with the control only when the person before had them.
  const incidents = s.incidents.map((i) => (!i.closed && i.scope === h.scope && i.ownerId === h.from ? { ...i, ownerId: h.to, updates: [...i.updates, { ...act, text: `Taken over from ${personName(h.from)}.` }] } : i));
  return { ...s, incidents, handovers: swap(s.handovers, { ...h, taken: act.at }) };
}
export function recallHandover(s: Production, id: string, act: Act): R {
  const h = s.handovers.find((x) => x.id === id)!;
  if (h.taken) return "The next person already has control.";
  if (h.from !== act.by) return "Only the person who sent it can take it back.";
  return { ...s, handovers: s.handovers.filter((x) => x.id !== id) };
}

/** Sets whose rider changed after production last looked at it. */
export const changedRiders = (s: Production, artists: Artists, cases: Case[], scope: Scope) => bookingsIn(s, artists, scope).filter((b) => b.dealN !== null && !caseOf(b, cases)?.outcome).flatMap((b) => {
  const n = riderOf(b, cases), plan = planFor(s, b.id);
  return riderChanged(n, plan.rider) ? [{ booking: b, n, seen: Math.max(1, plan.rider ?? 1), ownerId: plan.ownerId }] : [];
});
export const checkedRider = (s: Production, bookingId: string, n: number): Production => ({ ...s, plans: [...s.plans.filter((p) => p.bookingId !== bookingId), { ...planFor(s, bookingId), rider: n }] });

/** Holds of other artists for the same time, for people who may read bookings. */
export const rivalsOf = (artists: Artists, bookingId: string) => { const b = artists.bookings.find((x) => x.id === bookingId); return b ? clashes(artists, b).map((x) => x.artist) : []; };
