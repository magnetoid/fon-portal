/** People's cards between the portal and its database. A card gives nobody access, and says only what somebody shared. */
import { maybe, shape, text, whole, yes, type Check } from "./checks";
import { checkPerson, type People, type Person } from "./people";
import { isRecord, isUuid } from "./shared-work";

export type SavedPerson = { id: string; version: number; record: Person };
export type PersonCard = { version: number; record: Person };

/** Once a real person has a place in a chart, its sample cards step aside, and a sample never leads a real person. */
export function shownPeople(all: People, signedIn: boolean): People {
  if (!signedIn) return all;
  const real = new Set(all.flatMap((p) => (isUuid(p.id) ? p.places.map((x) => x.scope) : [])));
  if (!real.size) return all;
  return all.map((p) => (isUuid(p.id) || !p.places.some((x) => real.has(x.scope)) ? p : { ...p, places: p.places.filter((x) => !real.has(x.scope)) }));
}

const canShare = (place: Person["places"][number], isEvent: (scope: string) => boolean) => (place.scope === "company" || isEvent(place.scope)) && (place.managerId === null || isUuid(place.managerId));
/** What others get. A place under a sample card, or in a draft event, stays here. */
export const toCard = (p: Person, isEvent: (scope: string) => boolean): Person => ({ ...p, places: p.places.filter((x) => canShare(x, isEvent)) });
export const fromCard = (saved: Person, here: Person | undefined, isEvent: (scope: string) => boolean): Person =>
  ({ ...saved, places: [...saved.places, ...(here?.places ?? []).filter((x) => !canShare(x, isEvent) && !saved.places.some((y) => y.scope === x.scope))] });

const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
const photo: Check = (x) => typeof x === "string" && x.length <= 200_000 && PHOTO.test(x);
const place = shape({ scope: (x) => typeof x === "string" && /^[a-z0-9-]{1,80}$/.test(x), managerId: (x) => x === null || isUuid(x), assistant: yes });
const card = shape({
  id: isUuid, name: text(200), title: text(200), teamId: text(200), vacant: yes, zone: text(80), email: text(320), whatsapp: text(40), shareEmail: yes, shareWhatsapp: yes, away: text(500), photo: maybe(photo),
  places: (x) => Array.isArray(x) && x.length <= 500 && x.every(place) && new Set(x.map((p) => (p as { scope: string }).scope)).size === x.length,
});
export function isPersonCard(x: unknown): x is PersonCard {
  if (!isRecord(x) || !whole(x.version) || !card(x.record)) return false;
  const p = x.record as Person;
  return !checkPerson(p) && !p.places.some((y) => y.managerId === p.id || (y.assistant && !y.managerId));
}
