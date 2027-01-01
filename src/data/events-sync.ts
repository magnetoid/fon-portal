"use client";

/** Keeps the events of setup-store.ts the same as in the database. */
import { isShared, toEpisode, toInput, type SavedEvent } from "./events";
import { createRecordSync } from "./record-sync";
import type { Episode } from "./setup";
import { getEpisodes, onEpisodeChange, setEpisodes } from "./setup-store";

const sync = createRecordSync<Episode, SavedEvent>({
  key: "fon-events-v1", url: "/api/events", afterTyping: 800, lookAgain: 60_000,
  all: getEpisodes, setAll: setEpisodes, onChange: onEpisodeChange,
  name: (e) => e.name, isShared, toInput, fromSaved: toEpisode,
  join: "careful",
  refusedNew: ({ id }) => { setEpisodes(getEpisodes().map((e) => (e.id === id && !e.archived ? { ...e, status: "draft" } : e))); return ""; },
});
export const syncEvents = sync.start;
