/** Projects and tasks: sample records and the rules for showing them. */

export const STATUSES = [
  { id: "requested", label: "Requests" },
  { id: "backlog", label: "Backlog" },
  { id: "in-progress", label: "In progress" },
  { id: "blocked", label: "Blocked" },
  { id: "review", label: "Pending approval" },
  { id: "done", label: "Done" },
] as const;
export type Status = (typeof STATUSES)[number]["id"];

export const PRIORITIES = ["Low", "Normal", "High", "Urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const DEPARTMENTS = ["Artists", "Commercial", "Creative", "Digital", "Finance", "Marketing", "Merchandise", "People", "Production"] as const;
export type Department = (typeof DEPARTMENTS)[number];

type Name = { id: string; name: string };
export const SAMPLE_STAFF: Name[] = [
  { id: "artist-liaison", name: "Artist liaison" },
  { id: "commercial-lead", name: "Commercial lead" },
  { id: "creative-lead", name: "Creative lead" },
  { id: "digital-team", name: "Digital team" },
  { id: "finance-lead", name: "Finance lead" },
  { id: "marketing-lead", name: "Marketing lead" },
  { id: "people-lead", name: "People lead" },
  { id: "production-lead", name: "Production lead" },
];

/** Everybody who can own work or be mentioned: real colleagues first, then the sample roles. */
export const PEOPLE: Name[] = [...SAMPLE_STAFF];
/** Stands in for the signed-in person where sign-in is off. Sample records always belong to this one. */
export const SAMPLE_PERSON_ID = "creative-lead";
/** The person who works now. Read it when it is needed, never while a file loads: it changes at sign-in. */
export let CURRENT_PERSON_ID = SAMPLE_PERSON_ID;
/** Only for signInAs in me.ts. */
export function setCurrentPerson(person: Name | null, colleagues: Name[]) {
  CURRENT_PERSON_ID = person?.id ?? SAMPLE_PERSON_ID;
  const real = person ? [{ id: person.id, name: person.name }, ...colleagues.filter((c) => c.id !== person.id)] : [];
  PEOPLE.splice(0, PEOPLE.length, ...real, ...SAMPLE_STAFF);
}

/** Where work belongs: "company" or the id of an episode. */
export type Scope = string;
export type ScopeOption = { id: Scope; label: string };

export type Comment = { id: string; authorId: string; text: string; at: string; /** Written here and not yet in the database. */ unsent?: true };
export type WorkType = "project" | "task";
export type WorkItem = {
  id: string;
  type: WorkType;
  title: string;
  scope: Scope;
  department: Department;
  ownerId: string | null;
  status: Status;
  priority: Priority;
  /** Calendar date, YYYY-MM-DD. */
  due: string | null;
  brief: string;
  projectId: string | null;
  comments: Comment[];
  links: string[];
  /** Set on generated tasks. `due` is the deadline the generator gave, so a changed deadline can be recognised. */
  template?: { id: string; version: number; due: string | null };
  /** Tasks that have to be done first. Missing when it waits for nothing. */
  after?: string[];
  /** Who made it. Missing on sample work and where sign-in is off. */
  creatorId?: string;
  /** When the database last saved a change. Missing where it never did. */
  movedAt?: string;
};
export type NewWork = Pick<WorkItem, "type" | "title"> & Partial<Omit<WorkItem, "id" | "type" | "title">>;

export function createItem(id: string, input: NewWork): WorkItem {
  return {
    scope: "company", department: "Creative", ownerId: null, status: "backlog", priority: "Normal",
    due: null, brief: "", projectId: null, comments: [], links: [], ...input, id,
  };
}

type SampleTask = [title: string, ownerId: string | null, status: Status, due: string | null];
function sampleProject(id: string, project: Omit<NewWork, "type">, tasks: SampleTask[]): WorkItem[] {
  const parent = createItem(id, { type: "project", ...project });
  return [
    parent,
    ...tasks.map(([title, ownerId, status, due], i) =>
      createItem(`${id}-${i + 1}`, { type: "task", title, ownerId, status, due, scope: parent.scope, department: parent.department, projectId: id })),
  ];
}

export const SAMPLE_WORK: WorkItem[] = [
  ...sampleProject("announcement", { title: "Artist announcement", scope: "s2-demo", department: "Creative", ownerId: "creative-lead", status: "review", due: "2026-12-23", priority: "High", brief: "Announce the first acts for Club Takeover once the artwork and copy are agreed." }, [
    ["Approve the artist announcement", "creative-lead", "review", "2026-12-23"],
    ["Prepare the announcement artwork", "creative-lead", "done", "2026-12-18"],
    ["Schedule the announcement posts", "marketing-lead", "backlog", "2026-12-28"],
  ]),
  ...sampleProject("identity", { title: "Episode identity", scope: "s2-e03", department: "Creative", ownerId: "creative-lead", status: "in-progress", due: "2027-01-15" }, [
    ["Complete the six DNA fields", "creative-lead", "in-progress", "2026-12-29"],
    ["Choose the visual direction", "creative-lead", "backlog", "2027-01-08"],
    ["Brief the illustrator", "creative-lead", "backlog", "2027-01-11"],
  ]),
  ...sampleProject("booking", { title: "Booking and advancing", scope: "s2-e03", department: "Artists", ownerId: "artist-liaison", status: "in-progress", due: "2027-01-22" }, [
    ["Send the first artist offers", "artist-liaison", "in-progress", "2027-01-05"],
    ["Request technical riders", "artist-liaison", "backlog", "2027-01-14"],
    ["Issue artist day sheets", "artist-liaison", "backlog", null],
  ]),
  ...sampleProject("partners", { title: "Partner selection", scope: "s2-e03", department: "Commercial", ownerId: "commercial-lead", status: "in-progress", due: "2027-01-12" }, [
    ["Shortlist venue and local partners", "commercial-lead", "in-progress", "2026-12-30"],
    ["Request commercial terms", "commercial-lead", "backlog", "2027-01-06"],
    ["Record the go / no-go decision", "commercial-lead", "requested", "2027-01-12"],
  ]),
  ...sampleProject("sponsor-deck", { title: "Sponsorship deck", scope: "company", department: "Commercial", ownerId: "commercial-lead", status: "requested", due: "2027-01-19", brief: "A master deck that each sponsor proposal can start from." }, [
    ["Design the master deck", "creative-lead", "requested", "2027-01-13"],
    ["Confirm the benefits and prices", "commercial-lead", "backlog", "2027-01-08"],
  ]),
  ...sampleProject("tickets", { title: "Website and ticket handover", scope: "company", department: "Digital", ownerId: "digital-team", status: "in-progress", due: "2026-12-24" }, [
    ["Improve the ticket handover", "digital-team", "in-progress", "2026-12-24"],
    ["Check the event page copy", "creative-lead", "backlog", "2026-12-24"],
  ]),
  ...sampleProject("site", { title: "Site and safety", scope: "s2-demo", department: "Production", ownerId: "production-lead", status: "blocked", due: "2026-12-23", priority: "Urgent" }, [
    ["Review the technical rider", "production-lead", "blocked", "2026-12-23"],
    ["Confirm guest services staffing", "production-lead", "backlog", "2027-01-04"],
    ["Publish accessibility information", "production-lead", "backlog", "2027-01-07"],
  ]),
  ...sampleProject("campaign", { title: "Customer journey and campaigns", scope: "s2-demo", department: "Marketing", ownerId: "marketing-lead", status: "backlog", due: "2026-12-27" }, [
    ["Hand over the partner newsletter", "marketing-lead", "backlog", "2026-12-27"],
    ["Plan entry and scanning messages", "marketing-lead", "backlog", "2027-01-09"],
  ]),
  ...sampleProject("merch", { title: "Merchandise collection", scope: "company", department: "Merchandise", ownerId: "creative-lead", status: "backlog", due: "2026-12-27" }, [
    ["Write the collection artwork brief", "creative-lead", "backlog", "2026-12-27"],
  ]),
  ...sampleProject("crew", { title: "Crew and accreditation", scope: "s2-e03", department: "People", ownerId: "people-lead", status: "backlog", due: "2027-02-01" }, [
    ["Allocate responsibilities by function", "people-lead", "backlog", "2027-01-18"],
    ["Collect crew and guest names", null, "backlog", null],
  ]),
  ...sampleProject("budget", { title: "Budget and settlement", scope: "s2-demo", department: "Finance", ownerId: "finance-lead", status: "in-progress", due: "2027-01-10" }, [
    ["Agree the revenue shares", "finance-lead", "in-progress", "2027-01-05"],
    ["Set up the settlement statement", "finance-lead", "backlog", null],
  ]),
  ...sampleProject("templates", { title: "Document templates", scope: "company", department: "Creative", ownerId: null, status: "backlog", due: null }, []),
];

const SAMPLE_IDS = new Set(SAMPLE_WORK.map((i) => i.id));
export const isSample = (item: { id: string }) => SAMPLE_IDS.has(item.id);

export const statusLabel = (status: Status) => STATUSES.find((s) => s.id === status)!.label;
/** Names of archived episodes, kept beside the list so that nobody can choose one for new work. */
const PAST = new WeakMap<ScopeOption[], ScopeOption[]>();
export const pastOf = (scopes: ScopeOption[]) => PAST.get(scopes) ?? [];
export const withPast = (scopes: ScopeOption[], past: ScopeOption[]) => { PAST.set(scopes, past); return scopes; };
export const scopeLabel = (scopes: ScopeOption[], id: Scope) => [...scopes, ...pastOf(scopes)].find((s) => s.id === id)?.label ?? "Unknown episode";
/** Somebody who was switched off is not on the list any more, but their work still has an owner. */
export const personName = (id: string | null) => (id ? PEOPLE.find((p) => p.id === id)?.name ?? "Former colleague" : "No owner");

export const inEpisode = (item: { scope: Scope }, episodeId: string) =>
  episodeId === "all" || item.scope === (episodeId === "global" ? "company" : episodeId);

const matches = (item: WorkItem, query: string, scopes: ScopeOption[]) => {
  const text = `${item.title} ${item.department} ${scopeLabel(scopes, item.scope)} ${personName(item.ownerId)}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
};

export type Sort = "title" | "due-first" | "due-last";
/** Undated work always comes last. Equal dates fall back to the title. */
export function sortWork(items: WorkItem[], sort: Sort): WorkItem[] {
  const byTitle = (a: WorkItem, b: WorkItem) => a.title.localeCompare(b.title);
  if (sort === "title") return items.toSorted(byTitle);
  return items.toSorted((a, b) => {
    if (a.due === b.due) return byTitle(a, b);
    if (!a.due) return 1;
    if (!b.due) return -1;
    return a.due.localeCompare(b.due) * (sort === "due-first" ? 1 : -1);
  });
}

export type WorkFilter = { type: WorkType; episodeId: string; scopes: ScopeOption[]; query?: string; ownerId?: string; department?: string; status?: string; sort?: Sort };
/** An owner filter for work that nobody has taken yet. */
export const NO_OWNER = "none";
/** Empty filters mean "all". */
export function filterWork(items: WorkItem[], f: WorkFilter): WorkItem[] {
  const found = items.filter((item) =>
    item.type === f.type && inEpisode(item, f.episodeId) && matches(item, f.query ?? "", f.scopes) &&
    (!f.ownerId || (f.ownerId === NO_OWNER ? !item.ownerId : item.ownerId === f.ownerId)) &&
    (!f.department || item.department === f.department) &&
    (!f.status || item.status === f.status));
  return sortWork(found, f.sort ?? "title");
}

const WAITING: Status[] = ["in-progress", "blocked", "review"];
export type DueFilter = "due-first" | "due-last" | "overdue" | "next-7" | "none";
export type QueueFilter = { episodeId: string; scopes: ScopeOption[]; today: string; ownerId?: string; query?: string; due?: DueFilter; showCompleted?: boolean };

/** The personal queue. Tasks only: projects are followed in Projects & Tasks. */
export function workQueue(items: WorkItem[], f: QueueFilter) {
  const due = f.due ?? "due-first";
  const tasks = filterWork(items, { type: "task", episodeId: f.episodeId, scopes: f.scopes, ownerId: f.ownerId, query: f.query, sort: due === "due-last" ? "due-last" : "due-first" })
    .filter((item) => {
      if (due === "none") return !item.due;
      if (due === "overdue") return isOverdue(item, f.today);
      if (due === "next-7") return !!item.due && item.due >= f.today && item.due <= addDays(f.today, 7);
      return true;
    });
  return {
    waiting: tasks.filter((t) => WAITING.includes(t.status)),
    ready: tasks.filter((t) => t.status === "requested" || t.status === "backlog"),
    completed: f.showCompleted ? tasks.filter((t) => t.status === "done") : [],
  };
}

export const tasksOf = (items: WorkItem[], projectId: string) => items.filter((i) => i.projectId === projectId);

/* Dates are plain calendar days, counted in UTC so no time zone can shift them. */
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday to Sunday of the week that contains the date. */
export function weekOf(date: string): string[] {
  const day = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => addDays(date, i - day));
}

/** The first day of the month that many months away. */
export function addMonths(date: string, months: number) {
  const [year, month] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
}
/** Every day of the whole weeks that cover the month, Monday first. */
export function monthGrid(date: string): string[] {
  const start = weekOf(addMonths(date, 0))[0];
  const end = weekOf(addDays(addMonths(date, 1), -1))[6];
  const days = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

export function formatDate(date: string, today = "") {
  const sameYear = !today || date.slice(0, 4) === today.slice(0, 4);
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: sameYear ? undefined : "numeric", timeZone: "UTC" });
}

/** `today` is empty until the page runs in a browser. */
export function dueLabel(due: string | null, today: string) {
  if (!due) return "No date";
  if (today && due === today) return "Today";
  if (today && due === addDays(today, 1)) return "Tomorrow";
  return formatDate(due, today);
}

export const isOverdue = (item: Pick<WorkItem, "due" | "status">, today: string) => !!today && !!item.due && item.due < today && item.status !== "done";

/** Accepts only complete https addresses. */
export function safeLink(text: string): string | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
