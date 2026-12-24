/** Finds records by their words. Screens are searched in dashboard.ts. */
import { slotText, type Approval, type Booking } from "./artists";
import { caseType, type Case } from "./cases";
import type { Account, Opportunity } from "./commercial";
import { mayOpen, type SearchItem } from "./dashboard";
import type { Expense } from "./finance";
import { kindLabel, type Asset } from "./media";
import type { Vacancy } from "./hiring";
import { kindLabel as placementKind, type Campaign, type Placement } from "./marketing";
import type { Product } from "./merchandise";
import type { Person } from "./people";
import type { User } from "./settings";
import type { Coverage, Release } from "./press";
import type { Purchase, Vendor } from "./purchases";
import type { Incident } from "./production";
import { gateLabel, type Requirement } from "./readiness";
import type { DraftDocument } from "./setup";
import { pageText, type Page } from "./shared";
import { personName, scopeLabel, type ScopeOption, type WorkItem } from "./work";

export type Records = { work: WorkItem[]; cases: Case[]; people: Person[]; vacancies: Vacancy[]; bookings: Booking[]; approvals: Approval[]; purchases: Purchase[]; vendors: Vendor[]; requirements: Requirement[]; incidents: Incident[]; accounts: Account[]; opportunities: Opportunity[]; expenses: Expense[]; products: Product[]; assets: Asset[]; campaigns: Campaign[]; placements: Placement[]; releases: Release[]; coverage: Coverage[]; pages: Page[]; users: User[]; documents: DraftDocument[]; scopes: ScopeOption[] };
const EACH = 8;

/** The best matches of every kind, titles first. Nothing before the user types, and nothing the role cannot open. */
export function searchRecords(roleId: string, r: Records, query: string): SearchItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  const pick = (items: (SearchItem & { text?: string })[]) =>
    items.filter((i) => has(`${i.title} ${i.note} ${i.text ?? ""}`)).sort((a, b) => Number(has(b.title)) - Number(has(a.title))).slice(0, EACH).map(({ text: _text, ...item }) => item);
  const place = (id: string) => scopeLabel(r.scopes, id);
  return [
    ...pick(r.work.map((w) => ({ title: w.title, note: `${w.type === "project" ? "Project" : "Task"} · ${place(w.scope)} · ${personName(w.ownerId)}`, text: `${w.department} ${w.brief}`, href: `/projects-tasks?record=${encodeURIComponent(w.id)}` }))),
    ...pick(r.cases.map((c) => ({ title: c.party, note: `Case ${c.code} · ${caseType(c.typeId).label} · ${place(c.scope)}`, text: `${c.contact} ${c.items.map((i) => i.title).join(" ")}`, href: `/cases?case=${c.id}` }))),
    ...pick(r.people.map((p) => ({ title: p.name, note: p.vacant ? "Open position" : `Person · ${p.title}`, href: `/directory?person=${encodeURIComponent(p.id)}` }))),
    ...pick(r.vacancies.map((v) => ({ title: v.title, note: `Role ${v.code} · ${place(v.scope)}`, text: v.description, href: `/crew?view=hiring&role=${v.id}` }))),
    ...pick(r.bookings.map((b) => ({ title: b.artist, note: `Booking ${b.code} · ${place(b.scope)}`, text: `${b.agency} ${slotText(b.slot)}`, href: `/bookings?booking=${b.id}` }))),
    ...pick(r.approvals.map((a) => ({ title: a.title, note: `Artist approval · ${a.type}`, href: `/artist-approvals?approval=${a.id}` }))),
    ...pick(r.purchases.map((p) => ({ title: p.title, note: `Purchase ${p.code} · ${place(p.scope)}`, text: p.lines.map((l) => l.item).join(" "), href: `/purchases?purchase=${p.id}` }))),
    ...pick(r.vendors.map((v) => ({ title: v.name, note: `Supplier · ${v.category}`, text: v.contact, href: `/suppliers?supplier=${v.id}` }))),
    ...pick(r.requirements.map((q) => ({ title: q.title, note: `Readiness · ${place(q.scope)}`, text: `${gateLabel(q.gate)} ${q.place}`, href: `/readiness?requirement=${q.id}` }))),
    ...pick(r.incidents.map((i) => ({ title: i.title, note: `Incident ${i.code} · ${place(i.scope)}`, href: "/show-day" }))),
    ...pick(r.opportunities.map((o) => { const a = r.accounts.find((x) => x.id === o.accountId)!; return { title: a.name, note: `Sponsor ${o.code} · ${o.title} · ${place(o.scope)}`, text: `${a.parent} ${a.aliases} ${a.domain} ${a.contact}`, href: `/sponsors?opportunity=${o.id}` }; })),
    ...pick(r.expenses.map((e) => ({ title: e.party, note: `Ledger · ${e.title} · ${place(e.scope)}`, text: e.ref, href: `/finance?episode=${e.scope}&entry=expense:${e.id}` }))),
    ...pick(r.products.map((p) => ({ title: p.name, note: `Product · ${p.variants.length} ${p.variants.length === 1 ? "code" : "codes"}`, text: p.variants.map((v) => `${v.sku} ${v.barcode} ${v.colour}`).join(" "), href: "/products" }))),
    ...pick(r.assets.map((a) => ({ title: a.name, note: `File · ${kindLabel(a.kind)} · ${place(a.scope)}`, text: `${a.description} ${a.tags.join(" ")} ${a.credit} ${a.versions.map((v) => v.filename).join(" ")}`, href: `/media-library?asset=${a.id}` }))),
    ...pick(r.campaigns.map((c) => ({ title: c.name, note: `Campaign · ${place(c.scope)}`, text: `${c.objective} ${c.audience}`, href: `/campaigns?episode=${c.scope}` }))),
    ...pick(r.placements.map((p) => ({ title: p.title, note: `${placementKind(p.kind)} ${p.id} · ${p.channel} · ${place(p.scope)}`, text: `${p.account} ${p.code} ${p.caption}`, href: p.kind === "post" ? `/posts?post=${p.id}` : p.kind === "ad" ? `/ads?episode=${p.scope}&ad=${p.id}` : `/promoters?episode=${p.scope}` }))),
    ...pick(r.releases.map((x) => ({ title: x.title, note: `Release · ${place(x.scope)}`, text: x.text, href: `/press?episode=${x.scope}` }))),
    ...pick(r.coverage.map((x) => ({ title: x.title, note: `Article · ${x.outlet} · ${place(x.scope)}`, text: x.summary, href: `/press?episode=${x.scope}&view=coverage` }))),
    ...pick(r.pages.map((p) => ({ title: p.title || "Untitled page", note: `Page · ${place(p.scope)}`, text: pageText(p), href: `/pages?page=${encodeURIComponent(p.id)}` }))),
    ...(mayOpen(roleId, "/setup") ? pick(r.documents.map((d) => ({ title: d.title, note: `Document · ${place(d.scope)}`, href: "/setup?view=documents" }))) : []),
    ...(mayOpen(roleId, "/settings") ? pick(r.users.map((u) => ({ title: u.name, note: "User account", text: u.title, href: "/settings?view=users" }))) : []),
  ];
}
