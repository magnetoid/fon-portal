/** Setup: episodes, the work they need, documents and AI employees. Nothing here signs, sends or runs anything. */
import { CATALOGUE_VERSION, deliverable, forScale, type Deliverable } from "./catalogue";
import { emptyPlan, EXAMPLE_PLAN, STREAMS, type Holder, type Plan } from "./plan";
import { addDays, createItem, type Department, type Scope, type ScopeOption, type WorkItem } from "./work";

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
export type Episode = {
  id: Scope; status: "draft" | "active"; illustrative?: boolean;
  code: string; name: string; dealId: string; formatId: string; ownerId: string; timeZone: string;
  venue: string; venueContact: string; handover: string; city: string;
  /** Null until confirmed. */
  date: string | null; capacity: number | null;
  holders: Record<string, Holder>; parties: string[]; raci: Record<string, "R" | "C" | "I">;
  scope: string[]; plan: Plan;
};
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
  if (all.some((other) => other.id !== e.id && other.status === "active" && other.code === e.code)) return `${e.code} already belongs to another episode.`;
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
];
export const COMPANY_SCOPE: ScopeOption = { id: "company", label: "Company" };
export const scopesOf = (episodes: Episode[]): ScopeOption[] => [COMPANY_SCOPE, ...episodes.filter((e) => e.status === "active").map((e) => ({ id: e.id, label: e.name }))];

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

export type Stationery = { company: string; identity: string; header: string; footer: string; pages: "of" | "number" | "none" };
export type Template = { id: string; name: string; type: string; body: string; version: number };
export type DraftDocument = { id: string; scope: Scope; title: string; templateId: string; templateVersion: number; body: string; values: Record<string, string>; stationery: Stationery; version: number };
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

/* ---------- AI employees ---------- */

export const AI_ROLES: { id: string; does: string; never: string }[] = [
  ["FoN Coordinator", "Finds blocked work and drafts the next step", "Reassign work when two teams own it"],
  ["Partnerships & Research", "Prepares partner profiles with sources", "Create a contact it is not sure about"],
  ["Creative & Brand", "Drafts event identity and creative briefs", "Approve its own work"],
  ["Commercial & Finance", "Models costs and payment terms", "Post to the accounts"],
  ["Production & Experience", "Compares riders, stage times and readiness", "Publish a schedule"],
  ["Growth & Community", "Drafts sends and posts for agreed audiences", "Send or publish"],
  ["Intelligence & Analytics", "Explains changes in the numbers", "Treat missing data as zero"],
  ["AI Customer Service", "Answers visitors from published facts", "Answer sensitive requests alone"],
  ["Artist Liaison", "Sums up riders, arrivals and missing details", "Change a fee or agreed terms"],
  ["Procurement Assistant", "Compares quotes and deliveries", "Mark a supplier as paid"],
  ["Crew & Onboarding", "Finds missing papers and suggests the next step", "Show identity documents"],
  ["Media Librarian", "Suggests tags and finds cleared files", "Offer a file whose rights have ended"],
  ["PR Researcher & Writer", "Tracks coverage and drafts press releases", "Contact the press"],
].map(([id, does, never]) => ({ id, does, never }));
export const AI_RIGHTS = [{ id: "read", label: "Read records its owner may read" }, { id: "draft", label: "Write drafts" }, { id: "suggest", label: "Suggest changes for a person to accept" }];
export type AiProfile = { id: string; roleId: string; scope: Scope; owner: string; rights: string[]; knowledge: string[]; instructions: string; tests: { question: string; expected: string }[]; ready: boolean };
export const aiKey = (roleId: string, scope: Scope) => `${roleId}|${scope}`;
export const newAiProfile = (roleId: string, scope: Scope): AiProfile => ({ id: aiKey(roleId, scope), roleId, scope, owner: "", rights: ["read"], knowledge: [], instructions: "", tests: [], ready: false });
export function aiMissing(p: AiProfile): string[] {
  const tests = p.tests.filter((t) => t.question.trim() && t.expected.trim()).length;
  return [
    !p.owner.trim() && "Name the person responsible", !p.rights.length && "Choose at least one permission", !p.knowledge.length && "Choose what it may know",
    !p.instructions.trim() && "Write its instructions", tests < 3 && `Add ${3 - tests} more test ${tests === 2 ? "question" : "questions"}`,
  ].filter((x): x is string => !!x);
}

export type Setup = { episodes: Episode[]; ideas: Plan[]; stationery: Stationery; templates: Template[]; documents: DraftDocument[]; figma: Record<string, string>; ai: AiProfile[] };
export const SAMPLE_SETUP: Setup = {
  episodes: SAMPLE_EPISODES, ideas: [EXAMPLE_PLAN], templates: SAMPLE_TEMPLATES, documents: [], figma: {}, ai: [],
  stationery: { company: "Freaks of Nature", identity: "Part of Disrupt", header: "", footer: "Draft document", pages: "of" },
};
