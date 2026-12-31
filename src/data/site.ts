/** The site: places for traders, and who may enter which zone. The provider prints passes and runs the gates, not the portal. */
import type { Act } from "./cases";
import { isSignedIn } from "./me";
import { codeOf, isSharedId } from "./numbering";
import { nextId, same, swap, type Production, type R } from "./production";
import { formatDate, type Scope } from "./work";

/* ---------- Plots ---------- */

export type Plot = { id: string; scope: Scope; label: string; location: string; size: string; needs: string };
/** The fee is `rent` plus the larger of `minimum` and `share` percent of the sales. */
export type SiteDeal = {
  id: string; scope: Scope; vendorId: string; sells: string; currency: string; rent: number; share: number; minimum: number; basis: string; agreed: boolean;
  hold: { plotId: string; from: string; to: string } | null; sales: number | null; expenses: number; ended: string;
  /** Who answers on the site, the organisation whose passes they use, and the yes of production before they open. */
  contact?: string; phone?: string; organisationId?: string; signed?: { by: string; at: string; note: string } | null;
  /** What was left out for this person: the money. */
  hidden?: string;
};
export const emptyPlot = (scope: Scope): Plot => ({ id: "", scope, label: "", location: "", size: "", needs: "" });
export function savePlot(s: Production, input: Plot): R {
  if (!input.label.trim()) return "Enter the name of the plot.";
  if (s.plots.some((p) => p.id !== input.id && p.scope === input.scope && same(p.label, input.label))) return `Plot ${input.label.trim()} already exists.`;
  return { ...s, plots: swap(s.plots, { ...input, label: input.label.trim(), id: input.id || nextId("p", s.plots) }) };
}
export const emptyDeal = (scope: Scope, vendorId: string): SiteDeal => ({ id: "", scope, vendorId, sells: "", currency: "EUR", rent: 0, share: 0, minimum: 0, basis: "", agreed: false, hold: null, sales: null, expenses: 0, ended: "" });
const terms = (d: SiteDeal) => JSON.stringify([d.vendorId, d.currency, d.rent, d.share, d.minimum, d.basis]);
export function saveDeal(s: Production, input: SiteDeal): R {
  const old = s.deals.find((d) => d.id === input.id);
  if (old?.ended) return "This agreement has ended.";
  if (!input.vendorId) return "Choose the trader.";
  if (isSignedIn() && isSharedId(input.vendorId) !== (!input.id || isSharedId(input.id))) return "This is a sample supplier. Add the real one in Purchases first.";
  if (![input.rent, input.share, input.minimum, input.expenses, input.sales ?? 0].every((n) => n >= 0) || input.share > 100) return "Amounts cannot be below zero, and a share is up to 100%.";
  if (input.agreed && !input.rent && !input.share && !input.minimum && !input.basis.trim()) return "Enter the price, or say why the plot is free.";
  if (input.sales !== null && !input.agreed) return "Agree the terms before you enter the sales.";
  // A yes belongs to the terms it was given for.
  const agreed = input.agreed && !(old?.agreed && terms(old) !== terms(input));
  const signed = agreed && old && terms(old) === terms(input) && old.sells === input.sells ? old.signed : null;
  return { ...s, deals: swap(s.deals, { ...input, ...(signed || old?.signed ? { signed } : {}), agreed, id: input.id || nextId("d", s.deals), hold: old?.hold ?? null, ended: "" }) };
}
const live = (s: Production) => s.deals.filter((d) => !d.ended);
export const holderOfPlot = (s: Production, plotId: string) => live(s).filter((d) => d.hold?.plotId === plotId);
/** One plot, one trader at a time. The person who comes second reads who has it. */
export function holdPlot(s: Production, dealId: string, hold: { plotId: string; from: string; to: string }, nameOf: (vendorId: string) => string): R {
  const d = s.deals.find((x) => x.id === dealId)!;
  if (d.ended) return "This agreement has ended.";
  if (!d.agreed) return "Agree the terms before you hold a plot.";
  if (!s.plots.some((p) => p.id === hold.plotId && p.scope === d.scope)) return "Choose a plot.";
  if (!hold.from || !hold.to) return "Enter the first and the last day.";
  if (hold.to < hold.from) return "The last day is before the first.";
  const other = holderOfPlot(s, hold.plotId).find((x) => x.id !== dealId && x.hold!.from <= hold.to && hold.from <= x.hold!.to);
  if (other) return `${nameOf(other.vendorId)} has this plot from ${formatDate(other.hold!.from)} to ${formatDate(other.hold!.to)}.`;
  return { ...s, deals: swap(s.deals, { ...d, hold, ...(d.signed ? { signed: null } : {}) }) };
}
/** What still stops a trader from opening. */
export function traderGaps(s: Production, d: SiteDeal): string[] {
  const org = s.organisations.find((o) => o.id === d.organisationId);
  return [...(d.agreed ? [] : ["the terms are not agreed"]), ...(d.hold ? [] : ["no plot is held"]), ...(d.contact?.trim() ? [] : ["nobody answers on the site"]), ...(!org ? ["no passes are linked"] : quotaUsed(s, org.id) ? [] : ["no pass is approved"])];
}
export function signOff(s: Production, dealId: string, note: string, act: Act): R {
  const d = s.deals.find((x) => x.id === dealId)!, gaps = traderGaps(s, d);
  if (d.ended) return "This agreement has ended.";
  return gaps.length ? `Not yet: ${gaps.join(", ")}.` : { ...s, deals: swap(s.deals, { ...d, signed: { ...act, note: note.trim() } }) };
}
export const releasePlot = (s: Production, dealId: string): Production => ({ ...s, deals: s.deals.map((d) => (d.id === dealId ? { ...d, hold: null, ...(d.signed ? { signed: null } : {}) } : d)) });
export function endDeal(s: Production, dealId: string, reason: string): R {
  if (!reason.trim()) return "Say why it ends.";
  return { ...s, deals: s.deals.map((d) => (d.id === dealId ? { ...d, ended: reason.trim(), hold: null } : d)) };
}
/** Null until the sales are known. Expenses are shown apart and are never taken off here. */
export const chargeOf = (d: SiteDeal): number | null => (d.share && d.sales === null ? null : Math.round((d.rent + Math.max(d.minimum, ((d.sales ?? 0) * d.share) / 100)) * 100) / 100);

/* ---------- Accreditation ---------- */

export type Zone = { id: string; scope: Scope; name: string; date: string; gate: string; collection: string; hours: string; contact: string; requirements: string };
export type Category = { id: string; scope: Scope; name: string; zoneIds: string[] };
export type Organisation = { id: string; scope: Scope; name: string; contact: string; categoryId: string; quota: number };
export type PassState = "submitted" | "returned" | "approved" | "revoked";
/** `zoneIds` is a copy from the moment of approval, so a later change of the category does not widen a pass. */
export type Nomination = { id: string; organisationId: string; name: string; role: string; version: number; state: PassState; note: string; zoneIds: string[]; /** The pass that this one took the place of. */ replaces?: string; /** What was left out for this person: the reason. */ hidden?: string };
export type Row = { key: string; nominationId: string; version: number; action: "issue" | "revoke"; name: string; organisation: string; category: string; zone: string; date: string; gate: string; answer: "waiting" | "accepted" | "rejected"; reason: string };
export type Batch = { id: string; scope: Scope; code: string; at: string; by: string; rows: Row[] };

export const emptyZone = (scope: Scope): Zone => ({ id: "", scope, name: "", date: "", gate: "", collection: "", hours: "", contact: "", requirements: "" });
export function saveZone(s: Production, input: Zone): R {
  if (!input.name.trim()) return "Enter the name of the zone.";
  if (!input.date) return "Enter the day.";
  if (s.zones.some((z) => z.id !== input.id && z.scope === input.scope && z.date === input.date && same(z.name, input.name))) return "This zone already exists for that day.";
  return { ...s, zones: swap(s.zones, { ...input, name: input.name.trim(), id: input.id || nextId("z", s.zones) }) };
}
export function saveCategory(s: Production, input: Category): R {
  if (!input.name.trim()) return "Enter the name of the category.";
  if (s.categories.some((c) => c.id !== input.id && c.scope === input.scope && same(c.name, input.name))) return "This category already exists.";
  return { ...s, categories: swap(s.categories, { ...input, name: input.name.trim(), id: input.id || nextId("c", s.categories) }) };
}
export function saveOrganisation(s: Production, input: Organisation): R {
  if (!input.name.trim()) return "Enter the name of the organisation.";
  if (!input.categoryId) return "Choose a category.";
  if (!Number.isInteger(input.quota) || input.quota < 0) return "Enter how many passes it may use.";
  if (s.organisations.some((o) => o.id !== input.id && o.scope === input.scope && same(o.name, input.name))) return "This organisation is already on the list.";
  const used = quotaUsed(s, input.id);
  if (input.quota < used) return `${used} passes are already approved.`;
  return { ...s, organisations: swap(s.organisations, { ...input, name: input.name.trim(), id: input.id || nextId("o", s.organisations) }) };
}
export const quotaUsed = (s: Production, organisationId: string) => s.nominations.filter((n) => n.organisationId === organisationId && n.state === "approved").length;
const orgOf = (s: Production, n: Pick<Nomination, "organisationId">) => s.organisations.find((o) => o.id === n.organisationId)!;
const clean = (name: string) => name.trim().replace(/\s+/g, " ");
/** One name per line. A name that this organisation already sent is left out, so a list can be pasted again. */
export function namesToAdd(s: Production, organisationId: string, text: string) {
  const names = text.split("\n").map(clean).filter(Boolean);
  const known = (name: string) => s.nominations.some((n) => n.organisationId === organisationId && n.state !== "revoked" && same(n.name, name));
  const fresh = names.filter((name, i) => !known(name) && names.findIndex((x) => same(x, name)) === i);
  return { fresh, doubled: names.length - fresh.length };
}
export function nominate(s: Production, organisationId: string, text: string, role: string): R {
  const { fresh, doubled } = namesToAdd(s, organisationId, text);
  if (!fresh.length) return doubled ? "These names were already sent." : "Enter at least one name.";
  return fresh.reduce<Production>((all, name) => ({ ...all, nominations: [...all.nominations, { id: nextId("n", all.nominations), organisationId, name, role: role.trim(), version: 1, state: "submitted", note: "", zoneIds: [] }] }), s);
}
const putPass = (s: Production, n: Nomination): Production => ({ ...s, nominations: swap(s.nominations, n) });
export function decidePass(s: Production, id: string, version: number, to: "approved" | "returned" | "revoked", note: string): R {
  const n = s.nominations.find((x) => x.id === id)!;
  if (n.version !== version) return "The name was corrected in the meantime. Read it again.";
  if (to === "revoked" ? n.state === "revoked" : n.state !== "submitted") return "This was already decided.";
  if (to !== "approved" && !note.trim()) return to === "revoked" ? "Say why the pass ends." : "Say what should change.";
  if (to !== "approved") return putPass(s, { ...n, state: to, note: note.trim() });
  const org = orgOf(s, n);
  const zoneIds = s.categories.find((c) => c.id === org.categoryId)?.zoneIds ?? [];
  if (!zoneIds.length) return "This category has no zones yet.";
  if (quotaUsed(s, org.id) >= org.quota) return `${org.name} already uses every pass it has (${org.quota}).`;
  return putPass(s, { ...n, state: "approved", note: note.trim(), zoneIds });
}
/** Another name may be another person, so a correction is always reviewed again. */
export function correctPass(s: Production, id: string, change: { name: string; role: string }): R {
  const n = s.nominations.find((x) => x.id === id)!;
  const name = clean(change.name);
  if (n.state === "revoked") return "This pass has ended.";
  if (!name) return "Enter the name.";
  if (s.nominations.some((x) => x.id !== id && x.organisationId === n.organisationId && x.state !== "revoked" && same(x.name, name))) return "This name was already sent.";
  return putPass(s, { ...n, name, role: change.role.trim(), version: n.version + 1, state: "submitted", note: "" });
}

/** Somebody else comes. The old pass ends in the same step, so two people never share one place. */
export function replacePass(s: Production, id: string, version: number, change: { name: string; role: string }, reason: string): R {
  const n = s.nominations.find((x) => x.id === id)!, name = clean(change.name);
  if (n.version !== version) return "The name was corrected in the meantime. Read it again.";
  if (n.state === "revoked") return "This pass has ended.";
  if (!name) return "Enter who comes instead.";
  if (!reason.trim()) return "Say why somebody else comes.";
  if (s.nominations.some((x) => x.organisationId === n.organisationId && x.state !== "revoked" && same(x.name, name))) return "This name was already sent.";
  const ended = putPass(s, { ...n, state: "revoked", note: `Replaced by ${name}: ${reason.trim()}` });
  return { ...ended, nominations: [...ended.nominations, { id: nextId("n", ended.nominations), organisationId: n.organisationId, name, role: change.role.trim(), version: 1, state: "submitted", note: "", zoneIds: [], replaces: id }] };
}
export type GateRow = { key: string; zone: Zone; name: string; role: string; organisation: string; answer: "yes" | "ask" | "no"; text: string };
/** Whom a gate lets in on one day. A pass that ended says no at once, also while the provider still has to remove it. */
export function gateList(s: Production, scope: Scope): GateRow[] {
  const order = { no: 0, ask: 1, yes: 2 };
  return s.nominations.filter((n) => orgOf(s, n).scope === scope).flatMap((n) => n.zoneIds.flatMap((id): GateRow[] => {
    const zone = s.zones.find((z) => z.id === id);
    if (!zone) return [];
    // The reason stays in the office: it can be about somebody's health.
    const next = s.nominations.find((x) => x.replaces === n.id);
    const provider = passZones(s, n).find((z) => z.zone.id === id)?.state;
    const [answer, text]: [GateRow["answer"], string] = n.state === "revoked" ? ["no", next ? `Replaced by ${next.name}` : "This pass has ended"] : n.state !== "approved" ? ["ask", "The name changed and is being reviewed"] : provider === "accepted" ? ["yes", "Has a pass"] : ["ask", "Approved, but the provider has not confirmed the pass"];
    return [{ key: `${n.id}-${id}`, zone, name: n.name, role: n.role, organisation: orgOf(s, n).name, answer, text }];
  })).sort((a, b) => a.zone.date.localeCompare(b.zone.date) || a.zone.gate.localeCompare(b.zone.gate) || a.zone.name.localeCompare(b.zone.name) || order[a.answer] - order[b.answer] || a.name.localeCompare(b.name));
}
export const gateCsv = (rows: GateRow[]): (string | number)[][] => [["Date", "Gate", "Zone", "Let in", "Name", "Role", "Organisation", "Why"], ...rows.map((r) => [r.zone.date, r.zone.gate, r.zone.name, { yes: "Yes", ask: "Ask the office", no: "No" }[r.answer], r.name, r.role, r.organisation, r.text])];

const lastRow = (s: Production, key: string) => s.batches.findLast((b) => b.rows.some((r) => r.key === key))?.rows.find((r) => r.key === key);
const content = (r: Row) => [r.name, r.organisation, r.category, r.zone, r.date, r.gate].join("|");
/** Only what the provider does not have yet: new and corrected passes, and passes that ended. */
export function rowsToExport(s: Production, scope: Scope): Row[] {
  return s.nominations.filter((n) => orgOf(s, n).scope === scope).flatMap((n) => {
    const org = orgOf(s, n);
    const make = (zoneId: string, action: Row["action"]): Row => { const z = s.zones.find((x) => x.id === zoneId)!; return { key: `${n.id}-${zoneId}`, nominationId: n.id, version: n.version, action, name: n.name, organisation: org.name, category: s.categories.find((c) => c.id === org.categoryId)?.name ?? "", zone: z.name, date: z.date, gate: z.gate, answer: "waiting", reason: "" }; };
    const issue = n.state !== "approved" ? [] : n.zoneIds.map((id) => make(id, "issue")).filter((row) => {
      const last = lastRow(s, row.key);
      if (!last) return true;
      if (last.answer === "waiting") return false;
      if (last.answer === "rejected") return last.action === "issue" && n.version > last.version;
      return last.action === "revoke" || content(last) !== content(row);
    });
    const revoke = n.state !== "revoked" && n.state !== "approved" ? [] : s.zones.filter((z) => n.state === "revoked" || !n.zoneIds.includes(z.id)).flatMap((z) => {
      const last = lastRow(s, `${n.id}-${z.id}`);
      return last && ((last.action === "issue" && last.answer === "accepted") || (last.action === "revoke" && last.answer === "rejected")) ? [{ ...last, version: n.version, action: "revoke" as const, answer: "waiting" as const, reason: "" }] : [];
    });
    return [...issue, ...revoke];
  });
}
export function exportBatch(s: Production, scope: Scope, act: Act): R {
  const rows = rowsToExport(s, scope);
  if (!rows.length) return "The provider already has everything.";
  const id = nextId("b", s.batches);
  return { ...s, batches: [...s.batches, { id, scope, code: codeOf("ACC", id), ...act, rows }] };
}
/** Nothing counts as accepted until the provider said so, row by row or for the whole file. */
export function recordAnswer(s: Production, batchId: string, keys: string[], answer: "accepted" | "rejected", reason: string): R {
  const b = s.batches.find((x) => x.id === batchId)!;
  const open = b.rows.filter((r) => keys.includes(r.key) && r.answer === "waiting");
  if (!open.length) return "These rows already have an answer.";
  if (answer === "rejected" && !reason.trim()) return "Enter the reason from the provider.";
  return { ...s, batches: swap(s.batches, { ...b, rows: b.rows.map((r) => (open.includes(r) ? { ...r, answer, reason: reason.trim() } : r)) }) };
}
/** Contact details and staff notes stay in the portal. */
export const batchCsv = (b: Batch): (string | number)[][] => [["Batch", "Rows", "Key", "Action", "Name", "Organisation", "Category", "Zone", "Date", "Gate"], ...b.rows.map((r) => [b.code, b.rows.length, r.key, r.action, r.name, r.organisation, r.category, r.zone, r.date, r.gate])];
export type PassZone = { zone: Zone; text: string; state: "none" | "waiting" | "accepted" | "rejected" | "ended" };
export function passZones(s: Production, n: Nomination): PassZone[] {
  return s.zones.flatMap((zone): PassZone[] => {
    const last = lastRow(s, `${n.id}-${zone.id}`);
    if (!last && !(n.state === "approved" && n.zoneIds.includes(zone.id))) return [];
    if (!last) return [{ zone, text: "Not exported", state: "none" }];
    if (last.answer === "waiting") return [{ zone, text: last.action === "issue" ? "Waiting for the provider" : "Removal sent", state: "waiting" }];
    if (last.answer === "rejected") return [{ zone, text: `Rejected: ${last.reason}`, state: "rejected" }];
    return [{ zone, text: last.action === "issue" ? "Provider accepted" : "Removed", state: last.action === "issue" ? "accepted" : "ended" }];
  });
}
