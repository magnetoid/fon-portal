/** The samples as if real people had made them, with ids and names that can be shared. Only for tests. */
import { EMPTY_CREATIVE } from "@/data/creative";
import { EMPTY_MEDIA } from "@/data/media";
import { SAMPLE_ARTISTS } from "@/data/artists";
import { EMPTY_AUDIENCE } from "@/data/audience";
import { SAMPLE_CASES } from "@/data/cases";
import { EMPTY_COMMERCIAL, SAMPLE_COMMERCIAL } from "@/data/commercial-sample";
import { EMPTY_FINANCE } from "@/data/finance";
import { SAMPLE_FINANCE } from "@/data/finance-sample";
import { SAMPLE_HIRING } from "@/data/hiring";
import { EMPTY_MARKETING } from "@/data/marketing";
import { EMPTY_MERCHANDISE } from "@/data/merchandise";
import { codeOf } from "@/data/numbering";
import { EMPTY_PORTAL } from "@/data/portal-sample";
import { EMPTY_PRESS } from "@/data/press";
import { EMPTY_PRODUCTION, SAMPLE_PRODUCTION } from "@/data/production-sample";
import { SAMPLE_PURCHASING } from "@/data/purchases";
import { EMPTY_SERVICE } from "@/data/service";
import { businessEntries, type Business } from "@/data/shared-business";
import { EMPTY_WEBSITE } from "@/data/website";
import { PEOPLE } from "@/data/work";

const SIGNS = "abcdefghjkmnpqrstuvw";
/** The id that a sample record gets here. Another stem gives a second set in the same database. */
export const real = (id: string, stem = "bcdf") => { const n = Number(id.slice(1)); return `${id[0]}${stem}${SIGNS[Math.floor(n / 20)]}${SIGNS[n % 20]}`; };
export function realRecords(owner: string, quay: string, reef: string, stem = "bcdf"): Business {
  const samples = {
    cases: SAMPLE_CASES, artists: { ...SAMPLE_ARTISTS, cues: [], outputs: [] }, purchasing: SAMPLE_PURCHASING, hiring: SAMPLE_HIRING, production: { ...EMPTY_PRODUCTION, releases: SAMPLE_PRODUCTION.releases },
    commercial: { ...EMPTY_COMMERCIAL, accounts: SAMPLE_COMMERCIAL.accounts, opportunities: SAMPLE_COMMERCIAL.opportunities, agreements: SAMPLE_COMMERCIAL.agreements }, finance: { ...EMPTY_FINANCE, payments: SAMPLE_FINANCE.payments },
  };
  const ids = [samples.cases, ...Object.values(samples.artists), ...Object.values(samples.purchasing), ...Object.values(samples.hiring), samples.commercial.accounts, samples.commercial.opportunities, samples.finance.payments]
    .flat().flatMap((x) => { const id = (x as { id?: string }).id ?? ""; return /^[a-z]\d+$/.test(id) ? [id] : []; });
  const staff = PEOPLE.map((p) => p.id).join("|");
  const text = JSON.stringify(samples).replaceAll("s2-e03", "QUAY").replaceAll("s2-demo", "REEF").replaceAll(/"2027-/g, '"2099-')
    .replaceAll(new RegExp(`(?<=["|:])(${[...new Set(ids)].join("|")})(?=["|:-])`, "g"), (id) => real(id, stem)).replaceAll(new RegExp(`"(${staff})"`, "g"), `"${owner}"`).replaceAll("QUAY", quay).replaceAll("REEF", reef);
  const x = JSON.parse(text, (_, v) => (v && typeof v === "object" && typeof v.code === "string" && typeof v.id === "string" && v.id.slice(1, 5) === stem ? { ...v, code: codeOf(v.code.split("-")[0], v.id) } : v)) as typeof samples;
  // What the samples do not have yet: a shift that began, an offer, an order and a proof that wait for an answer.
  x.hiring.shifts = x.hiring.shifts.map((s) => ({ ...s, start: "2026-12-20T10:00", end: "2026-12-20T18:00" }));
  const by = { by: owner, at: "2026-12-20T10:00:00.000Z" };
  x.artists.bookings = x.artists.bookings.map((b) => (b.id === real("b2", stem) ? { ...b, offers: [b.offers[0], { ...b.offers[1], answer: "countered" }, { ...b.offers[1], n: 3, from: "fon", ...by, answer: null }] } : b));
  x.purchasing.orders = x.purchasing.orders.map((o) => ({ ...o, versions: [...o.versions, { ...o.versions[0], n: 2, ...by, answer: null }] }));
  x.commercial.opportunities = x.commercial.opportunities.map((o) => (o.deal ? { ...o, deal: { ...o.deal, benefits: o.deal.benefits.map((b) => (b.proofs.length ? { ...b, proofs: [...b.proofs, { ...b.proofs[0], n: 2, answer: null, note: "", answeredAt: undefined }] } : b)) } } : o));
  const { commercial, finance, ...rest } = x;
  return { ...rest, growth: { commercial, finance, portal: EMPTY_PORTAL, creative: EMPTY_CREATIVE, media: EMPTY_MEDIA, consent: { contacts: [], wordings: [] }, marketing: EMPTY_MARKETING, audience: EMPTY_AUDIENCE, press: EMPTY_PRESS, service: EMPTY_SERVICE, merchandise: EMPTY_MERCHANDISE, website: EMPTY_WEBSITE } } as unknown as Business;
}
/** Without the one shared row of purchase settings, which another test in the same database makes. */
export const toRows = (all: Business, place: string) => JSON.parse(JSON.stringify(businessEntries(all).filter((e) => e.kind !== "desk").map((e) => { const id = e.id.slice(e.kind.length + 1); return { kind: e.kind, id, scope_id: (e.record as { scope?: string }).scope || place, data: { ...e.record, id } }; }))) as { kind: string; id: string; scope_id: string; data: Record<string, unknown> }[];
