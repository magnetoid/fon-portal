"use client";

/** Keeps people's cards and the chart the same as in the database. Photos are heavy, so it looks less often than the others. */
import { isShared as isSharedEvent } from "./events";
import type { Person } from "./people";
import { getPeople, onPeopleChange, setPeople } from "./people-store";
import { createRecordSync, keepApart } from "./record-sync";
import { getEpisodes } from "./setup-store";
import { fromCard, toCard, type SavedPerson } from "./shared-people";
import { isUuid } from "./shared-work";
import { same } from "./checks";
import { CURRENT_PERSON_ID } from "./work";

const isEvent = (scope: string) => getEpisodes().some((e) => e.id === scope && isSharedEvent(e));
const filled = (p: Person) => !!(p.zone || p.email || p.whatsapp || p.away || p.photo);

const sync = createRecordSync<Person, SavedPerson>({
  key: "fon-people-sync-v1", url: "/api/profiles", afterTyping: 1000, lookAgain: 300_000,
  all: getPeople, setAll: setPeople, onChange: onPeopleChange, name: (p) => (p.id === CURRENT_PERSON_ID ? "Your profile" : p.name),
  isShared: (p) => isUuid(p.id), toInput: (p, version) => ({ version, record: toCard(p, isEvent) }), fromSaved: (s, here) => fromCard(s.record, here, isEvent),
  // What colleagues share can change with somebody's rights. What you filled in before cards were shared waits until you save it.
  differs: (s, here) => !(s.version === 0 && s.id === CURRENT_PERSON_ID && filled(here)) && !same(s.record, toCard(here, isEvent)),
  parent: (p) => toCard(p, isEvent).places.find((x) => x.managerId)?.managerId ?? null,
  join: "careful",
  refusedNew: () => "It stays in this browser only.",
  onSwitch: keepApart("fon-people-kept-v1", getPeople, setPeople),
});
/** Starts for one person. Call the answer to stop. */
export const syncPeople = sync.start;
/** What colleagues share does not stay on a device after somebody signs out. */
export const forgetPeople = sync.forget;
