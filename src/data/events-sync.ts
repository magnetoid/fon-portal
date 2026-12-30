"use client";

/**
 * Keeps the events in this browser the same as in the database, for a person who is signed in.
 * The screens keep reading setup-store.ts. Where sign-in is off, nothing here runs.
 */
import { isShared, toEpisode, toInput, type SavedEvent } from "./events";
import { createSavedState } from "./saved-state";
import { getEpisodes, onEpisodeChange, setEpisodes } from "./setup-store";

/** The version of each event that this browser has seen, and the events it still has to send. */
type Sync = { personId: string; versions: Record<string, number>; waiting: string[] };
const EMPTY: Sync = { personId: "", versions: {}, waiting: [] };
const sync = createSavedState<Sync>("fon-events-v1", EMPTY, (s) => { const x = s as Sync | null; return !!x && typeof x.personId === "string" && !!x.versions && Array.isArray(x.waiting); });
const notice = createSavedState<string>("fon-event-notice-v1", "", (s) => typeof s === "string", "tab");
/** What went wrong with saving an event. It stays until the person closes it. */
export const useEventNotice = notice.use;
export const closeEventNotice = () => notice.set("");

const TRYING = " is saved only in this browser for now. The portal keeps trying.";
const AFTER_TYPING = 800, LOOK_AGAIN = 60_000;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const sending = new Set<string>();
let running = 0;

const change = (next: Partial<Sync>) => sync.set({ ...sync.get(), ...next });
const isWaiting = (id: string) => sync.get().waiting.includes(id);
const done = (id: string) => change({ waiting: sync.get().waiting.filter((x) => x !== id) });

async function load(run: number) {
  const r = await fetch("/api/events", { cache: "no-store" });
  const found: unknown = r.ok ? await r.json() : null;
  if (!Array.isArray(found) || run !== running) return;
  const saved = found as SavedEvent[], { versions } = sync.get();
  // What is still being sent keeps the text of this person. Its answer decides.
  const busy = (id: string) => isWaiting(id) || sending.has(id);
  // An answer that left before a change was saved is older than what is here.
  const fresh = saved.filter((s) => !busy(s.id) && s.version > (versions[s.id] ?? 0));
  const gone = Object.keys(versions).filter((id) => !busy(id) && !saved.some((s) => s.id === id));
  if (!fresh.length && !gone.length) return;
  const byId = new Map(fresh.map((s) => [s.id, toEpisode(s)]));
  const kept = getEpisodes().filter((e) => !gone.includes(e.id));
  setEpisodes([...kept.map((e) => byId.get(e.id) ?? e), ...[...byId.values()].filter((e) => !kept.some((k) => k.id === e.id))]);
  change({ versions: { ...Object.fromEntries(Object.entries(versions).filter(([id]) => !gone.includes(id))), ...Object.fromEntries(fresh.map((s) => [s.id, s.version])) } });
}

/** Forgets what this browser knew about one event, so that the next answer replaces it. */
function takeTheirs(id: string) {
  done(id);
  const { [id]: _old, ...versions } = sync.get().versions;
  change({ versions });
}

async function send(id: string, run: number, closing = false) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  const episode = getEpisodes().find((e) => e.id === id);
  if (!episode || !isShared(episode)) return done(id);
  // Without a name it cannot be saved. It waits until there is one.
  if (sending.has(id) || !episode.name.trim() || run !== running) return;
  const version = sync.get().versions[id] ?? 0;
  sending.add(id);
  try {
    const r = await fetch("/api/events", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(toInput(episode, version)), keepalive: closing });
    const answer = (await r.json().catch(() => ({}))) as { version?: number; error?: string };
    if (run !== running) return;
    if (r.ok && answer.version) {
      change({ versions: { ...sync.get().versions, [id]: answer.version } });
      if (notice.get().endsWith(TRYING)) closeEventNotice();
      // Something was typed while this was on its way.
      if (getEpisodes().find((e) => e.id === id) === episode) done(id); else later(id, run);
    } else if (r.status === 409) {
      takeTheirs(id);
      notice.set(`Somebody else changed ${episode.name}. You now see their version, and your last change was not saved.`);
    } else if (r.status >= 400 && r.status < 500 && r.status !== 401) {
      if (version) takeTheirs(id);
      else { done(id); setEpisodes(getEpisodes().map((e) => (e.id === id && !e.archived ? { ...e, status: "draft" } : e))); }
      notice.set(`${episode.name} was not saved. ${answer.error ?? ""}`.trim());
    } else notice.set(episode.name + TRYING);
  } catch {
    if (run === running) notice.set(episode.name + TRYING);
  } finally {
    sending.delete(id);
  }
  if (!isWaiting(id) && run === running) await load(run).catch(() => {});
}
function later(id: string, run: number) {
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => void send(id, run), AFTER_TYPING));
}

/** Starts for one person. Call the answer to stop. */
export function syncEvents(personId: string): () => void {
  const run = ++running;
  // Unsent changes of somebody else on this computer must not be saved under this name.
  if (sync.get().personId !== personId) sync.set({ ...EMPTY, personId });
  const look = () => {
    if (document.visibilityState === "hidden") return;
    sync.get().waiting.forEach((id) => { if (!timers.has(id)) void send(id, run); });
    void load(run).catch(() => {});
  };
  const leave = () => { if (document.visibilityState === "hidden") [...timers.keys()].forEach((id) => void send(id, run, true)); };
  const off = onEpisodeChange((id) => {
    if (!id) { change({ versions: {}, waiting: [] }); return look(); }
    const episode = getEpisodes().find((e) => e.id === id);
    if (!episode || !isShared(episode)) return;
    if (!isWaiting(id)) change({ waiting: [...sync.get().waiting, id] });
    later(id, run);
  });
  look();
  const timer = setInterval(look, LOOK_AGAIN);
  window.addEventListener("focus", look);
  window.addEventListener("online", look);
  document.addEventListener("visibilitychange", leave);
  return () => {
    if (run === running) running++;
    off();
    clearInterval(timer);
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    window.removeEventListener("focus", look);
    window.removeEventListener("online", look);
    document.removeEventListener("visibilitychange", leave);
  };
}
