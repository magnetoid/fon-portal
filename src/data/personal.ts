/** Personal data of one person: what the portal found, what happens to it, and how long each kind of data is kept. The rules themselves are in the database. */
import { isRecord, isUuid } from "./shared-work";

export type Terms = { names: string[]; emails: string[]; phones: string[] };
export type KnownPerson = { name: string; email: string; phone: string; kinds: string[] };
/** `via` is the record that brings this one along. Without `sure`, a person has to look whether it is theirs. */
export type Found = { place: string; id: string; kind: string; scope: string | null; title: string; at: string | null; why: "mail" | "phone" | "name"; via: string | null; sure: boolean; action: "delete" | "clean" | "keep" };
export type FoundList = { rows: Found[]; seen: string };
export type Period = { category: string; months: number | null; ownerId: string | null; older: number; oldest: { id: string; title: string; name: string | null; email: string | null; at: string }[] };
export type PastErasure = { number: number; at: string; by: string | null; reason: string; history: number; deleted: number; cleaned: number; /** Files that Cloudflare does not let go yet. */ offsite: number };
export type PersonalState = { periods: Period[]; admins: string[]; past: PastErasure[] };

export const CATEGORIES: { id: string; label: string; about: string }[] = [
  { id: "applications", label: "Job applications", about: "People who were not hired" },
  { id: "outside", label: "Access from outside", about: "Artists, suppliers, partners and candidates whose access ended" },
  { id: "visitors", label: "Visitor conversations", about: "Questions of guests, and the answers" },
  { id: "marketing", label: "Marketing contacts and permissions", about: "People who signed up for news" },
  { id: "passes", label: "Names on passes", about: "Accreditation and identity checks" },
  { id: "agreements", label: "Agreements and bookings", about: "Cases that are closed or cancelled" },
  { id: "accounting", label: "Payments and accounting", about: "The law says how long. Ask your accountant" },
  { id: "media", label: "Uploaded files and media", about: "Photos, documents and signed papers" },
  { id: "website", label: "Website pages", about: "Articles, events and recordings" },
];
export const PERIODS = [3, 6, 12, 24, 36, 60, 84, 120].map((n) => ({ id: String(n), label: n < 12 ? `${n} months` : n === 12 ? "1 year" : `${n / 12} years` }));
export const REASONS = [{ id: "asked", label: "The person asked for it" }, { id: "period", label: "We no longer need it" }, { id: "other", label: "Another reason" }];

const KINDS: Record<string, string> = {
  staff: "Staff account", signin: "Outside sign-in", draft: "Unfinished application", janus: "Private conversation with Janus", "private message": "Private chat message", message: "Chat message", comment: "Comment", document: "Document", "document link": "Link to a document",
  date: "Calendar date", feedback: "Feedback", import: "List from a file", google: "Name of a file in Google Drive", file: "Uploaded file", event: "Episode", "event plan": "Episode plan", project: "Project", task: "Task", outsider: "Outside contact", access: "Outside access", reading: "Read receipt",
  application: "Job application", candidate: "Candidate", conversation: "Visitor conversation", contact: "Marketing contact", profile: "Marketing profile", case: "Case", booking: "Booking", vendor: "Supplier", order: "Order", purchase: "Purchase", account: "Company", company: "Company", guest: "Guest request", intake: "Partner form",
  journalist: "Journalist", promoter: "Promoter", nomination: "Pass", batch: "List of passes", payment: "Payment", settlement: "Settlement", expense: "Cost", payout: "Payout", sales: "Sales list", books: "Closing report", ledgernote: "Note in the ledger", mediaintake: "Request for files", buyer: "Ticket buyer", "email-rule": "Email rule",
};
export const kindLabel = (kind: string) => KINDS[kind] ?? kind.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
export const keyOf = (r: { place: string; id: string }) => `${r.place} ${r.id}`;
/** What is ticked at first: everything that is certain. */
export const firstChoice = (rows: Found[]) => rows.filter((r) => r.sure && r.action !== "keep").map(keyOf);
/** What hangs on a record that goes, goes too. A file is always a choice of its own. The database does the same. */
export function withRest(rows: Found[], chosen: string[]): string[] {
  const all = new Set(chosen);
  for (let n = -1; n !== all.size;) { n = all.size; for (const r of rows) if (r.via && r.place !== "file" && r.action !== "keep" && all.has(r.via)) all.add(keyOf(r)); }
  return [...all];
}
export function whyOf(r: Found): string {
  if (r.action === "keep") return r.place === "google" ? "Change it in Google Drive. The portal only reads the names there." : "Stays for accounting.";
  if (r.why === "name") return "Only the name is the same. Look whether it is this person.";
  if (r.place === "file" && !r.sure) return "May be a signed agreement or a receipt. Open it before you decide.";
  return "";
}
/** Where somebody can look at it. Nothing for what is private or has no page of its own. */
export const linkOf = (r: Found): string => (r.place === "file" ? `/files/${r.id}` : r.place === "page" ? `/pages?page=${r.id}` : "");

const lines = (text: string) => [...new Set(text.split(/[\n,;]/).map((x) => x.trim()).filter(Boolean))];
export const termsOf = (names: string, emails: string, phones: string): Terms => ({ names: lines(names), emails: lines(emails), phones: lines(phones) });
const texts = (x: unknown) => Array.isArray(x) && x.length <= 20 && x.every((t) => typeof t === "string" && t.length <= 320);
export const isTerms = (x: unknown): x is Terms => isRecord(x) && Object.keys(x).length === 3 && texts(x.names) && texts(x.emails) && texts(x.phones);
export const isChoice = (x: unknown): x is { place: string; id: string }[] => Array.isArray(x) && x.length > 0 && x.length <= 20_000 && x.every((r) => isRecord(r) && typeof r.place === "string" && r.place.length <= 40 && typeof r.id === "string" && r.id.length <= 400);
export const isPeriod = (x: unknown): x is { category: string; months: number | null; ownerId: string | null } =>
  isRecord(x) && CATEGORIES.some((c) => c.id === x.category) && (x.months === null || Number.isInteger(x.months)) && (x.ownerId === null || isUuid(x.ownerId));

/* ---------- An invented person, only where sign-in is off ---------- */

const row = (place: string, id: string, kind: string, title: string, action: Found["action"], more: Partial<Found> = {}): Found => ({ place, id, kind, scope: null, title, at: "2026-11-20T09:00:00.000Z", why: "mail", via: null, sure: true, action, ...more });
export const SAMPLE_PERSON: KnownPerson = { name: "Alex Example", email: "alex@example.com", phone: "+351 900 000 000", kinds: ["candidate", "outsider", "vendor"] };
export const SAMPLE_FOUND: FoundList = { seen: "", rows: [
  row("business", "candidate:1", "candidate", "Alex Example", "delete"), row("business", "application:1", "application", "APP-1042", "delete", { via: "business candidate:1" }), row("signin", "1", "signin", "alex@example.com", "delete"),
  row("file", "1", "file", "Alex Example CV.pdf", "delete", { via: "signin 1" }), row("file", "2", "file", "Signed agreement.pdf", "delete", { via: "signin 1", sure: false }),
  row("business", "vendor:1", "vendor", "Example Lights", "clean"), row("work", "1", "task", "Call Alex Example about the lights", "clean"), row("message", "1", "private message", "", "clean"),
  row("business", "journalist:1", "journalist", "Alex Example", "clean", { why: "name", sure: false }), row("business", "payment:1", "payment", "Example Lights", "keep"),
] };
export const SAMPLE_STATE: PersonalState = { admins: [], periods: CATEGORIES.map((c, i) => ({ category: c.id, months: [12, 12, 6][i] ?? null, ownerId: null, older: i === 2 ? 1 : 0, oldest: i === 2 ? [{ id: "1", title: "Lost property", name: "Alex Example", email: null, at: "2026-05-02T10:00:00.000Z" }] : [] })), past: [{ number: 1, at: "2026-12-10T12:00:00.000Z", by: null, reason: "asked", history: 6, deleted: 4, cleaned: 3, offsite: 1 }] };
