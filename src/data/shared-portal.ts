/**
 * Who outside FoN has access, how to arrive and who has read it, between the portal and its database.
 * shared-growth.ts puts them together with everything else. What somebody outside does goes through portal-actions.ts.
 */
import { act, FIXED, LONG, list, maybe, maybeDay, name, orNull, oneOf, same, shape, text, time, who, whole, without, type Check } from "./checks";
import { isSharedId } from "./numbering";
import { CASE_OF, SECTIONS, type Access, type Role } from "./portal";
import type { Helpers } from "./shared-money";

/** Where each kind is kept, in the order in which they are saved. */
export const PORTAL_LISTS = { outsider: ["portal", "contacts"], access: ["portal", "accesses"], arrival: ["portal", "arrivals"], reading: ["portal", "confirmed"] } as const;
export type PortalKind = keyof typeof PORTAL_LISTS;
export const PORTAL_KINDS = Object.keys(PORTAL_LISTS) as PortalKind[];
export const isPortalKind = (kind: string): kind is PortalKind => Object.hasOwn(PORTAL_LISTS, kind);
type Any = Record<string, unknown>;

/** Every version of the instructions is there once. */
export const portalId = (kind: PortalKind, r: Any) => (kind === "arrival" ? `i-${r.scope}-${r.n}` : String(r.id ?? `sample-${r.accessId}-${r.key}`));
const BEHIND: Record<Role, "application" | "vendor" | "booking" | "opportunity" | "case"> = { candidate: "application", vendor: "vendor", artist: "booking", sponsor: "opportunity", partner: "case", "local-hero": "case" };
export type PortalNeed = [PortalKind | (typeof BEHIND)[Role], string];
export const portalNeeds = (kind: PortalKind, r: Any): PortalNeed[] =>
  kind === "access" ? [["outsider", String(r.contactId)], [BEHIND[r.role as Role], String(r.ref)]] : kind === "reading" ? [["access", String(r.accessId)]] : [];

/* ---------- What the portal's server accepts ---------- */

const id = isSharedId as Check, n: Check = (x) => whole(x) && x !== 0;
export const PORTAL_CHECKS: Record<PortalKind, Check> = {
  outsider: shape({ id, name, email: (x) => typeof x === "string" && x.length <= 320 && x === x.trim().toLowerCase() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x) }),
  access: shape({
    id, contactId: id, role: oneOf(Object.keys(CASE_OF)), scope: text(80), ref: id, sections: list(oneOf(SECTIONS.map((s) => s.id)), 20),
    invitations: (x) => Array.isArray(x) && x.length > 0 && list(shape({ n, ...act, until: (y) => y !== null && maybeDay(y) }), 200)(x), activated: orNull(time), ended: orNull(shape({ reason: LONG, ...act })),
  }),
  arrival: shape({ id: text(120), scope: text(80), n, text: LONG, plan: text(200), ...act }),
  reading: shape({ id, accessId: id, key: text(300), at: time, by: maybe(who) }),
};

/* ---------- What may change ---------- */

/** As whyGrowthNotSaved. Rights, the 7 days of an invitation, and whether the work exists are checked by the database. */
export function portalRules(kind: PortalKind, before: unknown, after: unknown, { need, kept, numbered, once, mine, only }: Helpers) {
  if (kind !== "access") { only(); if (kind === "arrival" && !before) mine(after as { by: string }); return; }
  const old = before as Access | null, x = after as Access;
  only("sections", "invitations", "activated", "ended"); numbered(x.invitations); kept(old?.invitations, x.invitations);
  need(x.role === "artist" || !x.sections.length, FIXED);
  once(old?.activated, x.activated); once(old?.ended, x.ended); if (!old?.ended) mine(x.ended);
  need(!old?.ended || same(without(old, "id"), without(x, "id")), FIXED);
}
