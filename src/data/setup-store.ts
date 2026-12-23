"use client";

/** Keeps Setup in this browser only. The database will replace this file. */
import { useMemo } from "react";
import { createSavedState } from "./saved-state";
import { SAMPLE_SETUP, scopesOf, type Episode, type Setup } from "./setup";

const isSetup = (saved: unknown) => {
  const s = saved as Setup | null;
  return !!s?.stationery && !!s.figma && [s.episodes, s.ideas, s.templates, s.documents, s.ai].every(Array.isArray);
};
const store = createSavedState<Setup>("fon-setup-v1", SAMPLE_SETUP, isSetup);

export const useSetup = store.use;
export const resetSetup = store.reset;
export const updateSetup = (change: Partial<Setup>) => store.set({ ...store.get(), ...change });

type Lists = "episodes" | "ideas" | "templates" | "documents" | "ai";
/** Replaces the record with the same id, or adds it. */
export function saveSetup<K extends Lists>(list: K, record: Setup[K][number]) {
  const all = store.get()[list] as { id: string }[];
  updateSetup({ [list]: all.some((r) => r.id === record.id) ? all.map((r) => (r.id === record.id ? record : r)) : [...all, record] } as Partial<Setup>);
}
/** Changes the latest saved episode, so two quick changes cannot undo each other. */
export const changeEpisode = (id: string, change: Partial<Episode>) =>
  updateSetup({ episodes: store.get().episodes.map((e) => (e.id === id ? { ...e, ...change } : e)) });
export const removeSetup = (list: Lists, id: string) =>
  updateSetup({ [list]: (store.get()[list] as { id: string }[]).filter((r) => r.id !== id) } as Partial<Setup>);

/** The company and every active episode: the places work can belong to. */
export function useScopes() {
  const { episodes } = useSetup();
  return useMemo(() => scopesOf(episodes), [episodes]);
}
