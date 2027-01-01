"use client";

/** Keeps Setup in this browser. For somebody who is signed in, events-sync.ts also keeps the events in the database, and setup-sync.ts the rest. */
import { useMemo } from "react";
import { isSignedIn, maySee } from "./me";
import { EXAMPLE_PLAN } from "./plan";
import { createSavedState, watched } from "./saved-state";
import { SAMPLE_SETUP, scopesOf, type Episode, type Setup, type Stationery } from "./setup";
import { setupId, type SetupKind } from "./shared-setup";
import { pastOf, withPast } from "./work";

const isSetup = (saved: unknown) => {
  const s = saved as Setup | null;
  return !!s?.stationery && !!s.figma && [s.episodes, s.ideas, s.templates, s.documents].every(Array.isArray);
};
const store = createSavedState<Setup>("fon-setup-v1", SAMPLE_SETUP, isSetup);

/** Setup with only the events this person belongs to, and without removed ideas. Changes still work on everything that is saved. */
export function useSetup(): Setup {
  const setup = store.use();
  return useMemo(() => (setup.episodes.every((e) => maySee(e.id)) && !setup.ideas.some((i) => i.removed) ? setup : { ...setup, episodes: setup.episodes.filter((e) => maySee(e.id)), ideas: setup.ideas.filter((i) => !i.removed) }), [setup]);
}

/** Told which event a person changed, or nothing when Setup starts again. */
const watchers = new Set<(id?: string) => void>();
export const onEpisodeChange = (f: (id?: string) => void) => { watchers.add(f); return () => { watchers.delete(f); }; };
const tell = (id?: string) => watchers.forEach((f) => f(id));
/** For events-sync.ts: every saved event, and a change that came from the database. */
export const getEpisodes = () => store.get().episodes;
export const episodeName = (scope: string) => (scope === "company" ? "the company" : store.get().episodes.find((e) => e.id === scope)?.name ?? "an event");
export const setEpisodes = (episodes: Episode[]) => updateSetup({ episodes });

/** For setup-sync.ts: everything beside the events, and which record a person changed. */
export const getSetup = store.get;
const changes = watched<[id?: string]>();
export const onSetupChange = changes.on;

export const resetSetup = () => { store.reset(); tell(); changes.tell(); };
export const updateSetup = (change: Partial<Setup>) => store.set({ ...store.get(), ...change });

type Lists = "episodes" | "ideas" | "templates" | "documents";
const KIND = { ideas: "idea", templates: "template", documents: "document" } as const satisfies Record<Exclude<Lists, "episodes">, SetupKind>;
/** Replaces the record with the same id, or adds it. */
export function saveSetup<K extends Lists>(list: K, record: Setup[K][number]) {
  const all = store.get()[list] as { id: string }[];
  updateSetup({ [list]: all.some((r) => r.id === record.id) ? all.map((r) => (r.id === record.id ? record : r)) : [...all, record] } as Partial<Setup>);
  if (list === "episodes") tell(record.id); else changes.tell(setupId(KIND[list as keyof typeof KIND], record.id));
}
/** Changes the latest saved episode, so two quick changes cannot undo each other. */
export function changeEpisode(id: string, change: Partial<Episode>) {
  updateSetup({ episodes: store.get().episodes.map((e) => (e.id === id ? { ...e, ...change } : e)) });
  tell(id);
}
export const removeSetup = (list: "episodes" | "ideas", id: string) =>
  updateSetup({ [list]: (store.get()[list] as { id: string }[]).filter((r) => r.id !== id) } as Partial<Setup>);
/** One that others have seen stays as removed, so that it disappears for them too. */
export function removeIdea(id: string) {
  const idea = store.get().ideas.find((i) => i.id === id);
  if (idea && isSignedIn() && id !== EXAMPLE_PLAN.id) saveSetup("ideas", { ...idea, removed: true }); else removeSetup("ideas", id);
}
export function saveLetterhead(stationery: Stationery) { updateSetup({ stationery }); changes.tell(setupId("letterhead", "workspace")); }
export function saveFigma(id: string, url: string) { updateSetup({ figma: { ...store.get().figma, [id]: url } }); changes.tell(setupId("figma", id)); }

/** The company and every active episode: the places work can belong to. */
export function useScopes() {
  const { episodes } = useSetup();
  return useMemo(() => {
    const all = scopesOf(episodes);
    // The same list where nothing is hidden: it also knows the names of archived events.
    return maySee("company") ? all : withPast(all.filter((s) => maySee(s.id)), pastOf(all));
  }, [episodes]);
}
/** Where staff keep pages, dates and channels. The company is there for the staff of every event. */
export function usePlaces() {
  const scopes = useScopes();
  return useMemo(() => (scopes.some((s) => s.id === "company") ? scopes : [{ id: "company", label: "Company" }, ...scopes]), [scopes]);
}
