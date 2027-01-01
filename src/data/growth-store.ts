"use client";

/** Keeps sponsors, partners, consent, marketing, the audience, press, visitor service, finance, merchandise, the website, access from outside, the library and creative work in this browser. For somebody who is signed in, business-sync.ts also keeps them in the database. */
import { EMPTY_AUDIENCE, type Audience } from "./audience";
import { tellChanges } from "./business-changes";
import type { Act } from "./cases";
import type { Commercial } from "./commercial";
import { EMPTY_CREATIVE, type Creative } from "./creative";
import { SAMPLE_CREATIVE } from "./creative-sample";
import { EMPTY_COMMERCIAL, SAMPLE_COMMERCIAL } from "./commercial-sample";
import { SAMPLE_CONSENT, type Consent } from "./consent";
import { EMPTY_FINANCE, type Finance } from "./finance";
import { SAMPLE_FINANCE } from "./finance-sample";
import { isSignedIn } from "./me";
import { EMPTY_MERCHANDISE, type Merchandise } from "./merchandise";
import { SAMPLE_MERCHANDISE } from "./merchandise-sample";
import { EMPTY_MARKETING, type Marketing } from "./marketing";
import { SAMPLE_AUDIENCE, SAMPLE_MARKETING, SAMPLE_PRESS, SAMPLE_SERVICE } from "./marketing-sample";
import type { Portal } from "./portal";
import { EMPTY_PORTAL, SAMPLE_PORTAL } from "./portal-sample";
import { EMPTY_MEDIA, type Media } from "./media";
import { SAMPLE_MEDIA } from "./media-sample";
import { EMPTY_PRESS, type Press } from "./press";
import { createSavedState } from "./saved-state";
import { EMPTY_SERVICE, type Service } from "./service";
import { EMPTY_WEBSITE, type Website } from "./website";
import { SAMPLE_WEBSITE } from "./website-sample";
import { GROWTH_KINDS, growthId, growthList, keepGrowth, resetGrowth, shownGrowth, type Growth } from "./shared-growth";

const saved = <T extends object>(key: string, sample: T, empty: object) =>
  createSavedState<T>(key, sample, (s) => !!s && Object.entries(empty).every(([k, v]) => { const x = (s as Record<string, unknown>)[k]; return Array.isArray(v) ? Array.isArray(x) : typeof x === "object" && !!x; }));
const stores = {
  commercial: saved<Commercial>("fon-commercial-v1", SAMPLE_COMMERCIAL, EMPTY_COMMERCIAL), consent: saved<Consent>("fon-consent-v1", SAMPLE_CONSENT, { contacts: [], wordings: [] }),
  marketing: saved<Marketing>("fon-marketing-v1", SAMPLE_MARKETING, EMPTY_MARKETING), audience: saved<Audience>("fon-audience-v1", SAMPLE_AUDIENCE, EMPTY_AUDIENCE),
  press: saved<Press>("fon-press-v1", SAMPLE_PRESS, EMPTY_PRESS), service: saved<Service>("fon-service-v1", SAMPLE_SERVICE, EMPTY_SERVICE),
  finance: saved<Finance>("fon-finance-v1", SAMPLE_FINANCE, EMPTY_FINANCE), merchandise: saved<Merchandise>("fon-merchandise-v1", SAMPLE_MERCHANDISE, EMPTY_MERCHANDISE),
  website: saved<Website>("fon-website-v1", SAMPLE_WEBSITE, EMPTY_WEBSITE), portal: saved<Portal>("fon-portal-v1", SAMPLE_PORTAL, EMPTY_PORTAL),
  media: saved<Media>("fon-media-v1", SAMPLE_MEDIA, EMPTY_MEDIA), creative: saved<Creative>("fon-creative-v1", SAMPLE_CREATIVE, EMPTY_CREATIVE),
};
type Part = keyof Growth;
const PARTS = Object.keys(stores) as Part[];
const SAMPLES: Growth = { commercial: SAMPLE_COMMERCIAL, consent: SAMPLE_CONSENT, marketing: SAMPLE_MARKETING, audience: SAMPLE_AUDIENCE, press: SAMPLE_PRESS, service: SAMPLE_SERVICE, finance: SAMPLE_FINANCE, merchandise: SAMPLE_MERCHANDISE, website: SAMPLE_WEBSITE, portal: SAMPLE_PORTAL, media: SAMPLE_MEDIA, creative: SAMPLE_CREATIVE };

let last: Growth = SAMPLES;
/** The same object until something in it changes. */
const joined = (next: Growth) => (PARTS.every((p) => next[p] === last[p]) ? last : (last = next));
/** For business-sync.ts: everything, and a change that came from the database. */
export const getGrowth = () => joined(Object.fromEntries(PARTS.map((p) => [p, stores[p].get()])) as unknown as Growth);
export function setGrowth(next: Growth) {
  for (const p of PARTS) if (next[p] !== stores[p].get()) (stores[p].set as (x: Growth[Part]) => void)(next[p]);
}
const views = new WeakMap<Growth, { signedIn: boolean; view: Growth }>();
function viewOf(all: Growth): Growth {
  const signedIn = isSignedIn(), known = views.get(all);
  if (known?.signedIn === signedIn) return known.view;
  const view = shownGrowth(all, signedIn);
  views.set(all, { signedIn, view });
  return view;
}
/** What the screens show. Samples step aside in an event that has records of its own. */
export function useGrowth(): Growth {
  return viewOf(joined({ commercial: stores.commercial.use(), consent: stores.consent.use(), marketing: stores.marketing.use(), audience: stores.audience.use(), press: stores.press.use(), service: stores.service.use(), finance: stores.finance.use(), merchandise: stores.merchandise.use(), website: stores.website.use(), portal: stores.portal.use(), media: stores.media.use(), creative: stores.creative.use() }));
}
export const shownNow = () => viewOf(getGrowth());

/** Saves what a person changed in one part, and tells which records it was. */
export function saveGrowth<P extends Part>(part: P, next: Growth[P], act: Act) {
  const all = getGrowth(), before = viewOf(all);
  if (next === before[part]) return;
  const kept = keepGrowth(all, before, { ...before, [part]: next }, act);
  setGrowth({ ...all, [part]: kept[part] });
  for (const kind of GROWTH_KINDS) tellChanges(kind, growthList(all, kind), growthList(kept, kind), (x) => growthId(kind, x));
}
/** Works on the latest saved state and returns the reason when nothing changed. */
export function changeGrowth<P extends Part>(part: P, change: (s: Growth[P], act: Act) => Growth[P] | string, by: string): string {
  const act = { by, at: new Date().toISOString() }, next = change(shownNow()[part], act);
  if (typeof next === "string") return next;
  saveGrowth(part, next, act);
  return "";
}
/** Brings back the samples. What is shared with others stays. */
export const resetParts = (...parts: Part[]) => setGrowth(resetGrowth(SAMPLES, getGrowth(), isSignedIn(), parts));
