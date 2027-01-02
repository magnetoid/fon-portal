/** Settings: sample records and the rules behind them. Nothing here grants access, sends mail or connects a service. */
import { hasEnded, type Ends } from "./access-end";
import { SAMPLE_EPISODES, scopesOf } from "./setup";
import type { About } from "./step-mail";
import { SAMPLE_STAFF, type Scope } from "./work";

export type Defaults = { organisation: string; timeZone: string; format: "en-GB" | "en-US"; delay: number; sender: string; replyTo: string; queue: boolean; /** Days for alerts.ts. Missing means the usual ones. */ quiet?: number; above?: number };
export type Team = { id: string; name: string; description: string };
export type User = { id: string; name: string; email: string; title: string; teamId: string; presetId: string; scopes: Scope[]; /** The last day in an episode, where there is one. */ ends?: Ends; active: boolean };

/* ---------- Roles & permissions ---------- */

export const RIGHTS = [
  { id: "read", label: "Read" },
  { id: "edit", label: "Edit" },
  { id: "approve", label: "Approve" },
  { id: "share", label: "Share" },
  { id: "finance", label: "Financial details" },
] as const;
export type Right = (typeof RIGHTS)[number]["id"];
export const PRESETS = [
  { id: "full", label: "Full access" },
  { id: "creative", label: "Creative" },
  { id: "local-hero", label: "Local Hero" },
];
export const AREAS = ["Overview", "Planning", "Operations", "Review", "Reporting"] as const;
export type Area = (typeof AREAS)[number];

const MODULES: Record<string, Partial<Record<Area, string[]>>> = {
  "Creative & Content": { Overview: ["Creative production"], Planning: ["Episode DNA", "Reference bank", "Moodboard"], Operations: ["Media & assets", "Hosted guide"], Review: ["Creative direction"], Reporting: ["Creative learning"] },
  "Marketing & CRM": { Overview: ["Performance"], Planning: ["Customer journey", "Campaign drafts"], Operations: ["Audience CRM", "Automated journeys", "Posts & calendar", "Promoter & creator links", "Customer service", "PR workspace", "Website CMS"], Review: ["Ads & decisions"], Reporting: ["Attribution", "Ticket sales"] },
  Artists: { Overview: ["Bookings"], Planning: ["Offers"], Operations: ["Advancing", "Visual production / LIVUALS"], Review: ["Artist approvals"] },
  Production: { Overview: ["Production overview"], Planning: ["Stage scheduling", "Accreditation planning"], Operations: ["Show day", "Vendors & venue"], Review: ["Readiness & documents"] },
  "Commercial & Partners": { Overview: ["Sponsor pipeline"], Planning: ["Sponsorship proposals"], Operations: ["Partners & Local Heroes", "Forms, consent & access"], Review: ["Sponsorship fulfilment"] },
  Finance: { Operations: ["Budgets, cash & settlements"] },
  Merchandise: { Operations: ["Catalog, stock & orders"] },
  People: { Overview: ["People & organisation"], Planning: ["Crew & freelancers"], Operations: ["My profile", "Contracts & onboarding"] },
  Intelligence: { Operations: ["AI employees", "Integrations"], Reporting: ["Dashboards & reporting"] },
  Procurement: { Operations: ["Purchases"] },
  "Asset Library": { Overview: ["Asset Library"] },
  "Media Library": { Overview: ["Media Library"] },
};
export type PortalFunction = { module: string; area: Area; name: string };
export const MODULE_NAMES = Object.keys(MODULES);
export const FUNCTIONS: PortalFunction[] = MODULE_NAMES.flatMap((module) =>
  AREAS.flatMap((area) => (MODULES[module][area] ?? []).map((name) => ({ module, area, name }))));

const CREATIVE_EDITS = ["Creative & Content", "Asset Library", "Media Library"];
const CREATIVE_READS = ["Marketing & CRM", "Artists", "Production"];
const LOCAL_HERO_READS = ["Partners & Local Heroes", "Stage scheduling", "Readiness & documents"];
function presetAllows(presetId: string, fn: PortalFunction, right: Right) {
  if (presetId === "full") return true;
  if (presetId === "creative") return CREATIVE_EDITS.includes(fn.module) ? right === "read" || right === "edit" : right === "read" && (CREATIVE_READS.includes(fn.module) || fn.name === "AI employees");
  return right === "read" && LOCAL_HERO_READS.includes(fn.name);
}

export const ADMIN_ID = "admin";
/** The main administrator can open every episode, also new ones. */
export const canOpen = (user: User, scope: Scope) => user.active && (user.id === ADMIN_ID || (user.scopes.includes(scope) && !hasEnded(user.ends, scope)));

export type Grants = Record<string, "allow" | "deny">;
/** A subject is "role:<preset>" or "person:<user>". */
export const grantKey = (scope: Scope, subject: string, fn: PortalFunction, right: Right) => [scope, subject, fn.name, right].join("|");

export type Access = { allowed: boolean; source: "Full access" | "Person" | "Role in this episode" | "Role preset" | "No access to this episode" | "Needs Read" };
/** Person first, then the role in that episode, then the preset. Nothing works without Read. */
export function accessFor(grants: Grants, scope: Scope, who: { presetId: string; user?: User }, fn: PortalFunction, right: Right): Access {
  const { presetId, user } = who;
  if (user && !canOpen(user, scope)) return { allowed: false, source: "No access to this episode" };
  if (presetId === "full") return { allowed: true, source: "Full access" };
  if (right !== "read" && !accessFor(grants, scope, who, fn, "read").allowed) return { allowed: false, source: "Needs Read" };
  const person = user && grants[grantKey(scope, `person:${user.id}`, fn, right)];
  if (person) return { allowed: person === "allow", source: "Person" };
  const role = grants[grantKey(scope, `role:${presetId}`, fn, right)];
  if (role) return { allowed: role === "allow", source: "Role in this episode" };
  return { allowed: presetAllows(presetId, fn, right), source: "Role preset" };
}

/* ---------- Lifecycle emails ---------- */

/** A star marks messages that go to the outside contact instead of the staff owner. */
const TRIGGERS: Record<string, string[]> = {
  "Recruitment & crew": ["Application received", "Interview scheduled*", "Offer ready*", "Offer change requested", "Offer accepted", "Onboarding or registration invitation*", "Access reset requested", "Worker intake submitted", "Worker profile decision*", "Agreement ready for review*", "Agreement reviewed / signed", "Team signature recorded*", "First shift confirmed*", "Onboarding checklist completed"],
  Vendors: ["Quote requested*", "Quote received", "Quote or order feedback released*", "Quote approved*", "Purchase order issued*", "Shipment status updated", "Receipt recorded*", "Order closed or reconciled*", "Supplier invoice recorded", "Supplier settlement recorded*"],
  "Artists & agents": ["Artist offer issued*", "Artist offer change requested", "Artist offer acknowledged", "Advancing access prepared*", "Advance section submitted", "Advance section returned*", "Advance section approved*", "Itinerary issued*", "Itinerary response received", "Manual advancing reminder recorded*"],
  Partners: ["Scope accepted", "Partner work released*", "Partner submission received", "Partner changes requested*", "Partner work approved*"],
  "Local Heroes": ["Local Hero assignment released*", "Local Hero submission received", "Local Hero changes requested*", "Local Hero work approved*", "Local Hero response received"],
  "Sponsors & fulfilment": ["Proposal approved for release", "Deal confirmed", "Approved proof or make-good recorded*", "Proof access prepared*", "Sponsor proof feedback received", "Sponsor feedback response released*"],
  "Cross-role access": ["Staff account invitation*", "Contract details or correction requested*", "Contract revision ready*", "Contract recipient response", "Contract demo countersigned*"],
};
export const WORKFLOWS = Object.keys(TRIGGERS);
export type EmailRule = { id: string; workflow: string; trigger: string; recipient: "staff" | "external"; delay: number | null; followUp: number | null; subject: string; body: string; enabled: boolean; version: number };
export const DEFAULT_RULES: EmailRule[] = WORKFLOWS.flatMap((workflow) =>
  TRIGGERS[workflow].map((name) => {
    const trigger = name.replace("*", "");
    return { id: trigger, workflow, trigger, recipient: name.endsWith("*") ? "external" : "staff", delay: null, followUp: null, subject: "{{trigger}} · {{record}}", body: "Hi {{recipient}},\n\n{{trigger}} for {{record}} in {{episode}}.\n\n{{organisation}}", enabled: true, version: 1 };
  }));

const VARIABLES = ["recipient", "trigger", "record", "episode", "organisation"];
export const unknownVariables = (text: string) => [...text.matchAll(/{{\s*(.*?)\s*}}/g)].map((m) => m[1]).filter((name) => !VARIABLES.includes(name));
export const fillIn = (text: string, values: Record<string, string>) => text.replace(/{{\s*(\w+)\s*}}/g, (whole, name) => values[name] ?? whole);
export const testValues = (rule: EmailRule, defaults: Defaults) => ({ recipient: "Alex Example", trigger: rule.trigger, record: "Sample record", episode: "Lis Be Freaks", organisation: defaults.organisation });

export type Message = { id: string; ruleId: string; subject: string; body: string; sender: string; dueAt: string; outcome: null | "Simulated" | "Blocked" | "Skipped"; reason: string;
  /** Only for a message that a step in a case or in hiring wrote (step-mail.ts). `key` keeps one step from writing twice. */
  key?: string; about?: About; to?: string; side?: EmailRule["recipient"]; ruleVersion?: number; reminder?: boolean;
  /** When it was last worked out, and the attempts that were blocked before. */
  checkedAt?: string; tries?: { at: string; reason: string }[];
};
export const messageStatus = (m: Message, now: number) => m.outcome ?? (Date.parse(m.dueAt) <= now ? "Due" : "Scheduled");
/** Works out what would happen to every message that is due. Finished messages never change again. */
export function simulateDue(messages: Message[], rules: EmailRule[], now: number, problem: (m: Message) => Pick<Message, "outcome" | "reason"> | null = () => null): Message[] {
  const checkedAt = new Date(now).toISOString();
  return messages.map((m) => {
    if (messageStatus(m, now) !== "Due") return m;
    if (!rules.find((r) => r.id === m.ruleId)?.enabled) return { ...m, checkedAt, outcome: "Skipped", reason: "The rule is switched off" };
    const no = problem(m);
    if (no) return { ...m, checkedAt, ...no };
    if (!m.sender) return { ...m, checkedAt, outcome: "Blocked", reason: "No sender address was set when this was queued" };
    return { ...m, checkedAt, outcome: "Simulated", reason: "Nothing was sent" };
  });
}

/* ---------- Integrations ---------- */

export const PROVIDERS: { id: string; use: string }[] = [
  ["Gmail", "Chat, lifecycle emails and customer service"],
  ["Google Drive", "Original files for the asset and media libraries"],
  ["Google Docs", "Pages & guides"],
  ["Google Sheets", "Budgets and readiness lists"],
  ["OpenAI", "AI employees and the assistant"],
  ["Zendesk / Customer service", "Customer service inbox"],
  ["CRM / Brevo", "Audience, consent and journeys"],
  ["Meta / Instagram / Facebook", "Posts, ads and results"],
  ["Other social", "Posts & calendar"],
  ["Ads reporting", "Spend and performance"],
  ["Analytics & pixels", "Website measurement"],
  ["Ticketing", "Orders, refunds and scans"],
  ["Figma", "Design files and templates"],
  ["E-sign", "Contracts & onboarding"],
  ["Publishing / CMS", "Public website"],
  ["Accounting / POS", "Finance and merchandise"],
  ["Calendar / ICS", "Schedules and calls"],
  ["AI research", "Research with sources"],
  ["Image generation", "Creative drafts"],
  ["File storage", "Previews and temporary uploads"],
  ["Cloudflare R2", "Encrypted backups outside the server"],
  ["WhatsApp", "Journeys and customer service"],
  ["SMS", "Journeys and urgent notices"],
  ["Push notifications", "Journeys"],
  ["Supplier / procurement API", "Quotes and orders"],
  ["Identity / account provisioning", "Accounts and invitations"],
].map(([id, use]) => ({ id, use }));
export type Connection = {
  /** `account` and `secretRef` are for the test account. The live one is kept apart, so a test never touches real guests. */
  baseUrl: string; account: string; secretRef: string; owner: string; scopes: string; disabled: boolean;
  liveAccount?: string; liveSecretRef?: string;
  /** What the service reports back, how work goes on without it, and who compares both sides. */
  events?: string; fallback?: string; reconciler?: string;
  /** The last time a person checked it, and what they found. */
  checkedOn?: string | null; checkNote?: string;
};
export const MORE_OF_CONNECTION = ["liveAccount", "liveSecretRef", "events", "fallback", "reconciler", "checkNote"] as const;
/** What is still missing in the record. It looks only at what is written here and calls nobody. */
export function connectionGaps(c: Connection): string[] {
  const gaps: [unknown, string][] = [
    [c.owner, "Name an owner"], [c.account, "Enter the test account"], [c.secretRef, "Say where the test secret is kept"], [c.scopes, "Write the permissions it needs"], [c.liveAccount, "Enter the live account"], [c.liveSecretRef, "Say where the live secret is kept"],
    [c.events, "Write which events it reports"], [c.fallback, "Say how work goes on without it"], [c.reconciler, "Name who compares the records"], [c.checkedOn, "Nobody has checked it yet"],
  ];
  return [...gaps.filter(([x]) => !x).map(([, text]) => text), ...(c.secretRef && c.secretRef === c.liveSecretRef ? ["Test and live use the same secret"] : [])];
}
export const EMPTY_CONNECTION: Connection = { baseUrl: "", account: "", secretRef: "", owner: "", scopes: "", disabled: false };
export const connectionKey = (scope: Scope, provider: string) => `${scope}|${provider}`;
export function connectionStatus(c?: Connection) {
  if (c?.disabled) return "Switched off here";
  return c?.account && c.owner && c.secretRef ? "Configured, not connected" : "Missing configuration";
}
/** The place a secret is kept, such as vault/gmail/staging. Rejects anything shaped like the secret itself. */
export const isSecretRef = (text: string) => /^[a-z][a-z0-9-]*(\/[a-z0-9-]{1,40}){1,5}$/.test(text);

/* ---------- Company knowledge ---------- */

export const KNOWLEDGE_ACCESS = [{ id: "staff", label: "Staff" }, { id: "admin", label: "Administrators" }, { id: "public", label: "Public" }];
export const KNOWLEDGE_RIGHTS = [{ id: "internal", label: "Internal use" }, { id: "cleared", label: "Cleared for public use" }, { id: "hold", label: "Rights hold" }];
export const KNOWLEDGE_KINDS = ["Brand", "Season", "Event fact", "Procedure", "Tone example", "Visitor information"].map((k) => ({ id: k, label: k }));
export type Release = { title: string; text: string; version: number };
export type Knowledge = {
  id: string; scope: Scope; access: string; rights: string; owner: string; source: string; reviewBy: string | null;
  title: string; text: string; version: number; released: Release | null;
  kind?: string; /** The days the released text counts, both included. */ from?: string | null; until?: string | null;
  /** Once this record is released, the one it replaces is no longer used. */ replaces?: string;
  /** Earlier released versions, kept for checking. */ past?: Release[];
};
export const isPublic = (k: Knowledge) => !!k.released && k.access === "public" && k.rights === "cleared";
/** Without a day, dates are not checked. */
const inDates = (k: Knowledge, today: string) => !today || ((k.from ?? "") <= today && (!k.until || k.until >= today));
const name = (k: Knowledge) => (k.released ?? k).title.trim().toLowerCase();
/** Released, inside its dates and not replaced by another one. */
export const inForce = (records: Knowledge[], k: Knowledge, today = "") => !!k.released && inDates(k, today) && !records.some((x) => x.replaces === k.id && x.id !== k.id && x.released && inDates(x, today));
/** Another record in force that says something else under the same title, in the same place. */
export const conflictOf = (records: Knowledge[], k: Knowledge, today = "") => (inForce(records, k, today) ? records.find((x) => x.id !== k.id && x.scope === k.scope && x.access === k.access && name(x) === name(k) && inForce(records, x, today) && x.released!.text.trim() !== k.released!.text.trim()) : undefined);
export const releaseRecord = (k: Knowledge): Knowledge => ({ ...k, past: k.released ? [...(k.past ?? []), k.released] : k.past, released: { title: k.title, text: k.text, version: k.version } });
export type Audience = "staff" | "admin" | "public";
/** Who may read a record at all, before anything is searched. */
export const mayRead = (k: Knowledge, audience: Audience) => (audience === "public" ? isPublic(k) : k.rights !== "hold" && (audience === "admin" || k.access !== "admin"));
export type Answer = { id: string; title: string; text: string; version: number; draft: boolean; source: string; owner: string };
const STOP = ["the", "and", "what", "when", "where", "does", "are", "for", "how", "who", "can", "there", "this", "that", "with", "have", "has", "will", "you", "your", "any", "from", "about", "would", "could", "please", "tell", "want", "need", "may"];
export const wordsOf = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !STOP.includes(w));
/**
 * Finds records that share words with the question. Visitors only ever get released, cleared text, and only when it covers more than half of what they asked: one shared word is a guess.
 * When two public records disagree, visitors get neither, so a person answers.
 */
export function lookUp(records: Knowledge[], question: string, scope: Scope, audience: Audience, today = ""): Answer[] {
  const words = wordsOf(question);
  return records
    .filter((k) => (k.scope === scope || k.scope === "company") && mayRead(k, audience))
    .filter((k) => (audience === "public" ? inForce(records, k, today) && !conflictOf(records, k, today) : !k.released || inForce(records, k, today)))
    .map((k) => ({ id: k.id, source: k.source, owner: k.owner, draft: k.released?.version !== k.version, ...(audience === "public" ? k.released! : { title: k.title, text: k.text, version: k.version }) }))
    .map((a) => ({ ...a, draft: audience !== "public" && a.draft, score: words.filter((w) => `${a.title} ${a.text}`.toLowerCase().includes(w)).length }))
    .filter((a) => (audience === "public" ? a.score * 2 > words.length : a.score))
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...answer }) => answer);
}

/* ---------- Sample ---------- */

const TEAM_NAMES = ["Artists", "Commercial", "Creative", "Digital", "Finance", "Marketing", "People", "Production"];
const EVERYWHERE = scopesOf(SAMPLE_EPISODES).map((s) => s.id);
const TEAM_OF: Record<string, string> = { "artist-liaison": "artists", "digital-team": "digital" };
export type Settings = { defaults: Defaults; teams: Team[]; users: User[]; grants: Grants; rules: EmailRule[]; messages: Message[]; connections: Record<string, Connection>; knowledge: Knowledge[] };
export const SAMPLE_SETTINGS: Settings = {
  defaults: { organisation: "Freaks of Nature", timeZone: "Europe/Lisbon", format: "en-GB", delay: 0, sender: "", replyTo: "", queue: true },
  teams: TEAM_NAMES.map((name) => ({ id: name.toLowerCase(), name, description: "" })),
  users: [
    { id: ADMIN_ID, name: "Administrator", email: "", title: "Administrator", teamId: "", presetId: "full", scopes: EVERYWHERE, active: true },
    ...SAMPLE_STAFF.map((p): User => ({ id: p.id, name: p.name, email: "", title: p.name, teamId: TEAM_OF[p.id] ?? p.id.replace("-lead", ""), presetId: "creative", scopes: EVERYWHERE, active: true })),
  ],
  grants: {}, rules: DEFAULT_RULES, messages: [], connections: {},
  knowledge: [
    { id: "k-tone", kind: "Tone example", scope: "company", access: "staff", rights: "internal", owner: "Marketing lead", source: "Sample", reviewBy: null, title: "Tone of voice", text: "Write short, warm sentences. Say what a guest can do next.", version: 1, released: { title: "Tone of voice", text: "Write short, warm sentences. Say what a guest can do next.", version: 1 } },
    { id: "k-entry", scope: "s2-e03", access: "public", rights: "cleared", owner: "Production lead", source: "Sample", reviewBy: null, title: "Step-free entrance", text: "The venue and entrance details are not confirmed yet.", version: 1, released: null },
  ],
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isEmail = (text: string) => EMAIL.test(text);
export function isTimeZone(zone: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return !!zone;
  } catch {
    return false;
  }
}
export function checkDefaults(d: Defaults): string {
  if (!d.organisation.trim()) return "Enter the organisation name.";
  if (!isTimeZone(d.timeZone)) return "Enter a time zone such as Europe/Lisbon.";
  if (!Number.isInteger(d.delay) || d.delay < 0) return "The delay must be a whole number of minutes, 0 or more.";
  if ([d.quiet, d.above].some((n) => n !== undefined && (!Number.isInteger(n) || n < 1 || n > 60))) return "The days for late and stuck work must be whole numbers from 1 to 60.";
  if ([d.sender, d.replyTo].some((e) => e && !isEmail(e))) return "Enter a full email address, such as hello@example.com.";
  return "";
}
export function checkUser(user: User, users: User[]): string {
  if (!user.name.trim()) return "Enter a name.";
  if (user.email && !isEmail(user.email)) return "Enter a full email address.";
  if (user.email && users.some((u) => u.id !== user.id && u.email.toLowerCase() === user.email.toLowerCase())) return "Another user already has this email.";
  if (user.id === ADMIN_ID && (!user.active || user.presetId !== "full")) return "The main administrator must stay active with full access.";
  return "";
}
