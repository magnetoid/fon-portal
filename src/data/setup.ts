/** Setup: episodes, the work they need and documents. Nothing here signs, sends or runs anything. */
import type { Archived } from "./archive";
import type { Act } from "./cases";
import type { ScopeVersion } from "./episode-scope";
import { CATALOGUE_VERSION, deliverable, forScale, type Deliverable } from "./catalogue";
import { emptyPlan, EXAMPLE_PLAN, STREAMS, type Holder, type Plan } from "./plan";
import { addDays, createItem, withPast, type Department, type Scope, type ScopeOption, type WorkItem } from "./work";

/* ---------- Episodes ---------- */

export const FUNCTIONS_OF_AN_EVENT = [
  "Strategy & episode", "Venue & commercial terms", "Brand & creative", "Content & media", "Marketing planning", "CRM & messaging", "Customer journey & service", "Tracking & reporting", "Partners & sponsorship", "Artists & bookings", "Artist advancing", "Artist visual production", "Stage & running order", "Hospitality & dressing rooms", "Site & technical production", "Vendor & concession management", "Safety & readiness", "Security & crowd operations", "Accreditation & access", "Ticketing & front of house", "Finance & procurement", "Merchandise", "People & onboarding", "Live operations", "Learning & AI support",
];
const VENUE_WORK = ["Stage & running order", "Site & technical production", "Vendor & concession management", "Safety & readiness", "Security & crowd operations", "Accreditation & access", "Ticketing & front of house"];
export const DEALS = [
  { id: "venue", label: "Venue runs production and entry" },
  { id: "shared", label: "Shared production and entry" },
  { id: "fon", label: "FoN runs production and entry" },
  { id: "manual", label: "Choose every function by hand" },
];
export function holdersFor(dealId: string): Record<string, Holder> {
  if (dealId === "manual" || !dealId) return {};
  const production: Holder = dealId === "venue" ? "Venue" : dealId === "shared" ? "Shared" : "FoN";
  return Object.fromEntries(FUNCTIONS_OF_AN_EVENT.map((fn) => [fn, VENUE_WORK.includes(fn) ? production : "FoN"]));
}

export const FORMATS = [{ id: "club", label: "Club takeover" }, { id: "venue", label: "Venue show" }, { id: "festival", label: "Festival" }, { id: "other", label: "Other" }];
export const RACI = [{ id: "R", label: "R" }, { id: "C", label: "C" }, { id: "I", label: "I" }] as const;
export type DateMove = Act & { from: string; to: string | null; reason: string };
export type Episode = {
  id: Scope; status: "draft" | "active" | "archived"; illustrative?: boolean;
  archived?: Archived; /** Why it moved in and out of the archive. */ log?: (Act & { text: string })[]; /** The episode this draft took its way of working from. */ copiedFrom?: string;
  code: string; name: string; dealId: string; formatId: string; ownerId: string; timeZone: string;
  venue: string; venueContact: string; handover: string; city: string;
  /** Null until confirmed. */
  date: string | null; capacity: number | null;
  /** Every confirmed date that this event left. */
  moves?: DateMove[];
  /** Every saved list of work, the last one in use. */
  scopeVersions?: ScopeVersion[];
  holders: Record<string, Holder>; parties: string[]; raci: Record<string, "R" | "C" | "I">;
  scope: string[]; plan: Plan;
};
/** Leaving a confirmed date needs a reason, because others already work with it. */
export function moveDate(e: Episode, to: string | null, reason: string, act: Act): Partial<Episode> | string {
  if (!e.date || to === e.date) return { date: to };
  return reason.trim() ? { date: to, moves: [...(e.moves ?? []), { from: e.date, to, reason: reason.trim(), ...act }] } : "Say why the event moves.";
}
export const newEpisode = (id: string): Episode => ({
  id, status: "draft", code: "", name: "", dealId: "", formatId: "", ownerId: "", timeZone: "Europe/Lisbon", venue: "", venueContact: "", handover: "", city: "",
  date: null, capacity: null, holders: {}, parties: ["FoN", "Local partner"], raci: {}, scope: [], plan: emptyPlan(id, "", ""),
});
export const raciKey = (deliverableId: string, party: string) => `${deliverableId}|${party}`;
export const planOf = (e: Episode): Plan => ({ ...e.plan, name: e.name, capacity: e.capacity ?? 0 });

/** What stops the episode from being created. Everything else may stay open. */
export function checkEpisode(e: Episode, all: Episode[]): string {
  if (!e.name.trim()) return "Enter a working name.";
  if (e.status === "active") return ""; // The ID never changes after creation.
  if (!/^S\d{1,2}\/E\d{2}$/.test(e.code)) return "Enter a permanent ID such as S2/E04.";
  if (all.some((other) => other.id !== e.id && other.status !== "draft" && other.code === e.code)) return `${e.code} already belongs to another episode.`;
  return "";
}
export function stillOpen(e: Episode): string[] {
  const unset = FUNCTIONS_OF_AN_EVENT.filter((fn) => !e.holders[fn]).length;
  return [
    !e.dealId && "Deal", !e.formatId && "Format", !e.ownerId && "Owner", !e.venue.trim() && "Venue", !e.city.trim() && "City", !e.date && "Date", !e.capacity && "Capacity",
    unset && `${unset} ${unset === 1 ? "function has" : "functions have"} no holder`,
    STREAMS.some((s) => !e.plan.streams[s.id].holder) && "Some revenue rights",
    !e.scope.length && "No work chosen",
  ].filter((x): x is string => !!x);
}

const sampleEpisode = (id: string, code: string, name: string, change: Partial<Episode>): Episode => ({ ...newEpisode(id), status: "active", code, name, plan: emptyPlan(id, name, ""), ...change });
export const SAMPLE_EPISODES: Episode[] = [
  sampleEpisode("s2-demo", "S2/DEMO", "Club Takeover", {
    illustrative: true, dealId: "venue", formatId: "club", ownerId: "commercial-lead", venue: "Sample club", city: "Sample city", capacity: 900, holders: holdersFor("venue"), scope: forScale(2),
    plan: { ...EXAMPLE_PLAN, id: "s2-demo", streams: { ...EXAMPLE_PLAN.streams, bar: { holder: "Venue", value: 12, share: 25, payDay: 14 } } },
  }),
  sampleEpisode("s2-e03", "S2/E03", "Lis Be Freaks", { formatId: "festival", ownerId: "creative-lead", city: "Lisbon, Portugal" }),
  { ...sampleEpisode("s1-sample", "S1/E90", "Sample Warehouse Night", { illustrative: true, formatId: "venue", venue: "Sample warehouse", city: "Sample city", date: "2026-06-20" }), status: "archived",
    archived: { kind: "held", note: "Doors opened 40 minutes late, because the bar was not ready. Check the bar two hours before doors.", link: "", openTasks: 0, from: "records", by: "production-lead", at: "2026-12-10T10:00:00.000Z" } },
  { ...sampleEpisode("s2-sample", "S2/E90", "Sample Boat Party", { illustrative: true, formatId: "club", city: "Sample city" }), status: "archived",
    archived: { kind: "never", note: "The boat could not take our sound system. The budget never reached breakeven.", link: "", openTasks: 0, from: "records", by: "commercial-lead", at: "2026-12-11T10:00:00.000Z" } },
];
export const COMPANY_SCOPE: ScopeOption = { id: "company", label: "Company" };
/** The places new work can belong to. Records of an archived episode still show its name. */
export function scopesOf(episodes: Episode[]): ScopeOption[] {
  const option = (e: Episode) => ({ id: e.id, label: e.name });
  return withPast([COMPANY_SCOPE, ...episodes.filter((e) => e.status === "active").map(option)], episodes.filter((e) => e.status === "archived").map(option));
}

/* ---------- Task generator ---------- */

export const taskId = (episodeId: string, deliverableId: string) => `gen-${episodeId}-${deliverableId}`;
const dueFor = (e: Episode, d: Deliverable) => (e.date ? addDays(e.date, d.day) : null);
export const holderOf = (e: Episode, d: Deliverable): Holder => e.holders[d.category.fn] ?? "";
/** Work that a venue or partner holds, or nobody does, is not ours to plan by default. */
export const isOurs = (holder: Holder) => holder === "" || holder === "FoN" || holder === "Shared";

export type Pick = { id: string; ownerId: string | null; department: Department };
/** The tasks that do not exist yet, with a project for each category. Running it twice adds nothing, and existing work is never touched. */
export function newTasks(work: WorkItem[], e: Episode, picks: Pick[]): WorkItem[] {
  const known = new Set(work.map((i) => i.id));
  const added: WorkItem[] = [];
  for (const pick of picks) {
    const d = deliverable(pick.id);
    const id = taskId(e.id, pick.id);
    if (!d || known.has(id)) continue;
    const projectId = `gen-${e.id}-${d.category.id}`;
    if (!known.has(projectId)) {
      added.push(createItem(projectId, { type: "project", title: d.category.name, scope: e.id, department: d.category.department }));
      known.add(projectId);
    }
    const due = dueFor(e, d);
    added.push(createItem(id, {
      type: "task", title: d.name, scope: e.id, department: pick.department, ownerId: pick.ownerId, due, projectId,
      brief: d.category.steps.map((s, n) => `${n + 1}. ${s}`).join("\n"), template: { id: d.id, version: CATALOGUE_VERSION, due },
      // Some of these may be created later, or never. Only the ones that exist count.
      ...(d.after.length ? { after: d.after.map((x) => taskId(e.id, x)) } : {}),
    }));
    known.add(id);
  }
  return added;
}

/** Chosen tasks that wait for work nobody has chosen or created. */
export function missingDependencies(work: WorkItem[], e: Episode, picks: Pick[]) {
  const there = new Set([...picks.map((p) => p.id), ...work.filter((i) => i.scope === e.id && i.template).map((i) => i.template!.id)]);
  return picks.flatMap((p) => {
    const d = deliverable(p.id);
    return (d?.after ?? []).filter((id) => !there.has(id)).map((id) => ({ task: d!.name, needs: deliverable(id)!.name }));
  });
}

/** New deadlines after the event date moves. A deadline that somebody changed, and finished work, stay as they are. */
export function dueChanges(work: WorkItem[], e: Episode) {
  return work.flatMap((item) => {
    const d = item.template && deliverable(item.template.id);
    if (!d || item.scope !== e.id || item.status === "done" || item.due !== item.template!.due) return [];
    const to = dueFor(e, d);
    return to === item.due ? [] : [{ item, to }];
  });
}

/* ---------- Documents ---------- */

/** `logo` is a small picture kept as text. */
export type Stationery = { company: string; identity: string; header: string; footer: string; pages: "of" | "number" | "none"; logo?: string };
/** `signers` are the lines to sign on. `past` holds every earlier version. */
type TemplateText = { name: string; type: string; body: string; version: number; signers?: string[] };
export type PastTemplate = TemplateText & Act;
/** Without a `scope` it is for every event. */
export type Template = TemplateText & { id: string; scope?: Scope; ownerId?: string; past?: PastTemplate[] };
export const templatesFor = (all: Template[], scope: Scope) => all.filter((t) => !t.scope || t.scope === "company" || t.scope === scope);
/** The next version of a template. The one before stays readable. */
export function nextTemplate(old: Template | undefined, t: Template, act: Act): Template | string {
  if (!t.name.trim() || !t.type.trim() || !t.body.trim()) return "Enter a name, a type and the text.";
  const signers = (t.signers ?? []).map((x) => x.trim()).filter(Boolean);
  if ([t.body, ...signers].join(" ").replace(/{{\s*\w+\s*}}/g, "").includes("{{")) return "Write each blank as {{one_word}}, with letters, numbers and _ only.";
  const { id: _id, scope: _scope, ownerId: _ownerId, past, ...before } = old ?? { ...t, past: undefined };
  return { ...t, signers, version: (old?.version ?? 0) + 1, past: old ? [...(past ?? []), { ...before, ...act }] : [] };
}
/** The text of a document together with its lines to sign, where blanks can be. */
export const wordingOf = (d: { body: string; signers?: string[] }) => [d.body, ...(d.signers ?? [])].join("\n");
export type DraftDocument = { id: string; scope: Scope; title: string; templateId: string; templateVersion: number; body: string; values: Record<string, string>; stationery: Stationery; version: number; signers?: string[]; creatorId?: string };
/** A plan before there is an event. `removed` is only for one that others have seen. */
export type Idea = Plan & { creatorId?: string; removed?: boolean };
const NOT_LEGAL = "Sample wording. A lawyer must check it before use.";
const outline = (type: string, body: string): Template => ({ id: type.toLowerCase().replaceAll(" ", "-"), name: `${type} outline`, type, version: 1, body: `${body}\n\n${NOT_LEGAL}` });
export const SAMPLE_TEMPLATES: Template[] = [
  outline("Artist offer", "Offer to {{artist}}\n\nEvent: {{event}}\nDate: {{date}}\nFee: {{fee}}\nPayment: {{payment_terms}}\n\nPlease answer by {{answer_by}}."),
  outline("NDA", "Agreement between {{company}} and {{recipient}}\n\nBoth sides keep what they learn about {{subject}} private until {{end_date}}."),
  outline("Engagement agreement", "{{company}} engages {{person}} as {{role}} for {{event}}.\n\nStart: {{start_date}}\nPay: {{pay}}"),
  outline("Onboarding agreement", "Welcome, {{person}}.\n\nRole: {{role}}\nFirst day: {{start_date}}\nContact: {{manager}}"),
  outline("Vendor contract", "{{vendor}} supplies {{service}} for {{event}}.\n\nPrice: {{price}}\nPayment: {{payment_terms}}"),
  outline("Partner contract", "{{company}} and {{partner}} work together on {{event}}.\n\nPartner's work: {{partner_scope}}\nRevenue share: {{share}}"),
  outline("Production document", "{{event}} · {{title}}\n\nPerson in charge: {{owner}}\n\n{{details}}"),
  outline("Custom document", "{{title}}\n\n{{details}}"),
];
export const fieldsIn = (body: string) => [...new Set([...body.matchAll(/{{\s*(\w+)\s*}}/g)].map((m) => m[1]))];
export const fieldLabel = (field: string) => { const text = field.replaceAll("_", " "); return text[0].toUpperCase() + text.slice(1); };

export const FIGMA_TEMPLATES = [
  { id: "photo", name: "Photography coverage brief", use: "What a photographer must bring back" },
  { id: "video", name: "Videography storyboard brief", use: "Shots and order for a film" },
  { id: "hero", name: "Hero announcement", use: "The first post for an episode" },
  { id: "artist", name: "Artist reveal", use: "One card for each artist" },
  { id: "story", name: "Story sequence", use: "Vertical frames for stories" },
];

export type Setup = { episodes: Episode[]; ideas: Idea[]; stationery: Stationery; templates: Template[]; documents: DraftDocument[]; figma: Record<string, string> };
export const SAMPLE_SETUP: Setup = {
  episodes: SAMPLE_EPISODES, ideas: [EXAMPLE_PLAN], templates: SAMPLE_TEMPLATES, documents: [], figma: {},
  stationery: { company: "Freaks of Nature", identity: "Part of Disrupt", header: "", footer: "Draft document", pages: "of" },
};
