/**
 * The portal of one person outside FoN, on the server. The database gives whole records only to this server, never to a browser.
 * `portalView` picks what this person sees, and every answer runs the same rule that staff screens use. The database then checks once more whose record it is.
 */
import { createClient } from "@supabase/supabase-js";
import { EMPTY_AUDIENCE } from "@/data/audience";
import { PARTY, type Act } from "@/data/cases";
import { EMPTY_COMMERCIAL } from "@/data/commercial-sample";
import { toEpisode, type SavedEvent } from "@/data/events";
import { EMPTY_FINANCE } from "@/data/finance";
import { EMPTY_MARKETING } from "@/data/marketing";
import { EMPTY_CREATIVE } from "@/data/creative";
import { EMPTY_MEDIA } from "@/data/media";
import { asOwner } from "@/data/me";
import { EMPTY_MERCHANDISE } from "@/data/merchandise";
import { accessesOf, portalView, recordOf, type Draft, type PortalView, type Sources } from "@/data/portal";
import { ACTIONS, isAction, mayDo, targetOf } from "@/data/portal-actions";
import { EMPTY_PORTAL } from "@/data/portal-sample";
import { EMPTY_PRESS } from "@/data/press";
import { EMPTY_SERVICE } from "@/data/service";
import { businessEntries, isBusinessInput, toBusiness, toBusinessEntry, toBusinessInput, whyNotSaved, type Business, type BusinessInput, type SavedBusiness } from "@/data/shared-business";
import { EMPTY_WEBSITE } from "@/data/website";
import { settings } from "./supabase";

/** Everything the database has about one person outside: their open accesses and the records behind them. */
export type Loaded = { email: string; records: SavedBusiness[]; events: SavedEvent[]; names: { id: string; name: string }[]; drafts?: Omit<Draft, "contactId">[] };
export type Place = ReturnType<typeof accessesOf>[number];
/** All that a browser outside ever gets. */
export type GuestPage = { name: string; places: Place[]; view: PortalView | null };
export const NOT_YOURS = "You do not have access to this.", CHANGED = "This changed in the meantime. Look at it again.";

/** The database as the server of the portal. Null where portals are not switched on. */
export function asOutside() {
  const set = settings(), key = process.env.SUPABASE_OUTSIDE_KEY;
  return set && key ? createClient(set.url, set.key, { global: { headers: { Authorization: `Bearer ${key}` } }, auth: { persistSession: false, autoRefreshToken: false } }) : null;
}
/** The day at FoN. Invitations and offers end with it. */
export const todayAtFon = (now = new Date()) => now.toLocaleDateString("sv-SE", { timeZone: "Europe/Lisbon" });

const NOTHING = { commercial: EMPTY_COMMERCIAL, consent: { contacts: [], wordings: [] }, marketing: EMPTY_MARKETING, audience: EMPTY_AUDIENCE, press: EMPTY_PRESS, service: EMPTY_SERVICE, finance: EMPTY_FINANCE, merchandise: EMPTY_MERCHANDISE, website: EMPTY_WEBSITE, portal: EMPTY_PORTAL, media: EMPTY_MEDIA, creative: EMPTY_CREATIVE };
function open(l: Loaded): { all: Business; d: Sources } {
  const all = toBusiness(l.records.map(toBusinessEntry), NOTHING), { portal, commercial, finance } = all.growth;
  const drafts = portal.contacts.flatMap((c) => (l.drafts ?? []).map((x) => ({ ...x, contactId: c.id })));
  return { all, d: { ...all, portal: { ...portal, drafts }, commercial, finance, episodes: l.events.map(toEpisode) } };
}
const accessIn = (d: Sources, id: string) => d.portal.accesses.find((a) => a.id === id);
const viewOf = (d: Sources, id: string, now: Date) => portalView(d, id, accessIn(d, id)?.contactId ?? "", todayAtFon(now), now.toISOString());

/** `asked` is the piece of work this person picked, or empty for the first one. */
export function drawPage(l: Loaded, asked: string, now = new Date()): GuestPage {
  return asOwner("", l.names, () => {
    const { d } = open(l), places = d.portal.contacts.flatMap((c) => accessesOf(d, c.id, todayAtFon(now)));
    const first = places.find((p) => p.state === "active")?.id ?? "";
    return { name: d.portal.contacts[0]?.name ?? "", places, view: viewOf(d, asked || first, now) };
  });
}

/** What has to be saved, or a sentence that says why nothing changes. */
export function runAction(l: Loaded, access: string, name: unknown, input: unknown, now = new Date()): BusinessInput[] | string {
  if (!isAction(name) || !ACTIONS[name].check(input)) return "This is not complete, or it is too long.";
  const { all, d } = open(l), a = accessIn(d, access), record = a && recordOf(d, a);
  if (!a || !record) return NOT_YOURS;
  // An accepted offer opens a case in the name of whoever made the offer.
  const maker = d.hiring.applications.find((x) => a.role === "candidate" && x.id === a.ref)?.offers.at(-1)?.by;
  const owner = (name === "offer" && maker) || record.contactId;
  return asOwner<BusinessInput[] | string>(owner, l.names, () => {
    const view = viewOf(d, access, now);
    if (!view) return NOT_YOURS;
    if (!mayDo(view, name, input as never)) return CHANGED;
    const { on, run } = ACTIONS[name], target = targetOf(view, name), act: Act = { by: PARTY, at: now.toISOString() };
    const go = <T,>(what: unknown) => (run as (...x: unknown[]) => unknown)(what, target, input, act, todayAtFon(now)) as T | string;
    const done = <T,>(next: T | string, put: (x: T) => Partial<Business>): Business | string => (typeof next === "string" ? next : { ...all, ...put(next) });
    const { hiring, cases } = all, growth = (x: Partial<Business["growth"]>) => ({ growth: { ...all.growth, ...x } });
    const next = on === "case" ? done(go<Business["cases"][number]>(cases.find((c) => c.id === target)), (c) => ({ cases: cases.map((x) => (x.id === c.id ? c : x)) }))
      : on === "both" ? done(go<Pick<Business, "hiring" | "cases">>({ hiring, cases }), (x) => x)
      : on === "hiring" ? done(go<Business["hiring"]>({ hiring, cases }), (x) => ({ hiring: x }))
      : on === "artists" ? done(go<Business["artists"]>(all.artists), (artists) => ({ artists }))
      : on === "purchasing" ? done(go<Business["purchasing"]>(all.purchasing), (purchasing) => ({ purchasing }))
      : on === "commercial" ? done(go<Sources["commercial"]>(d.commercial), (commercial) => growth({ commercial }))
      : on === "portal" ? done(go<Sources["portal"]>(d), (portal) => growth({ portal }))
      : done(go<Pick<Sources, "hiring" | "portal">>(d), (x) => ({ hiring: x.hiring, ...growth({ portal: x.portal }) }));
    if (typeof next === "string") return next;
    const old = new Map(businessEntries(all).map((e) => [e.id, e])), versions = new Map(l.records.map((r) => [r.id, r.version]));
    const changed = businessEntries(next).filter((e) => old.get(e.id) !== e);
    // As a browser would send it, so that a missing field is really missing.
    const inputs = changed.map((e) => JSON.parse(JSON.stringify(toBusinessInput(e, versions.get(e.id) ?? 0))) as BusinessInput);
    for (const [i, e] of changed.entries()) {
      if (!isBusinessInput(inputs[i])) return "This is not complete, or it is too long.";
      const problem = whyNotSaved(e.kind, old.get(e.id)?.record ?? null, inputs[i].record, name === "offer" ? owner : PARTY);
      if (problem) return problem;
    }
    return inputs;
  });
}

const isWords = ACTIONS.apply.check;
/** A half-written application without the person: that is whoever is signed in. */
export function draftWords(draft: unknown): { vacancy: string; words: object } | null {
  if (!isWords({ draft })) return null;
  const { contactId: _who, vacancyId, ...words } = draft as Draft;
  return { vacancy: vacancyId, words };
}
