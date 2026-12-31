/** Tells which cases, bookings and purchases a person changed, so that business-sync.ts can send them. */
import { isSignedIn } from "./me";
import { isSharedId } from "./numbering";
import { watched } from "./saved-state";
import type { BusinessKind } from "./shared-business";

const changes = watched<[id?: string]>();
export const onBusinessChange = changes.on;
/** A changed record is always a new object, so what is the same object did not change. */
export function tellChanges(kind: BusinessKind, before: object[], after: object[], idOf: (x: object) => string = (x) => (x as { id: string }).id) {
  if (before === after) return;
  const old = new Set(before);
  // Many rows can be in one record. It is told once.
  new Set(after.filter((x) => !old.has(x)).map(idOf)).forEach((id) => changes.tell(`${kind}:${id}`));
}
export const keepShared = <T extends { id: string }>(samples: T[], now: T[]) => (isSignedIn() ? [...samples, ...now.filter((x) => isSharedId(x.id))] : samples);
