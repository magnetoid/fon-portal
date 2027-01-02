"use client";

/**
 * Keeps one kind of record in this browser the same as in the database, for a person who is signed in.
 * The screens keep reading their own store. Where sign-in is off, nothing here runs.
 */
import { useSyncExternalStore } from "react";
import { isStep, merge, tell } from "./merge";
import { createSavedState } from "./saved-state";

/** A record as the database had it, before this person changed it. */
type Base = { version: number; record: unknown };
/** The version of each record that this browser has seen, and the records it still has to send, with what they were before. */
export type SyncState = { personId: string; versions: Record<string, number>; waiting: string[]; bases?: Record<string, Base> };
type Saved = { id: string; version: number };
type Options<T extends { id: string }, S extends Saved> = {
  key: string; url: string; afterTyping: number; lookAgain: number;
  all: () => T[]; setAll: (records: T[]) => void;
  /** Told which record a person changed, or nothing when the store starts again. */
  onChange: (f: (id?: string) => void) => () => void;
  name: (record: T) => string;
  /** False for what belongs to this browser only, such as samples and drafts. */
  isShared: (record: T) => boolean;
  toInput: (record: T, version: number) => object;
  fromSaved: (saved: S, here?: T) => T;
  /** True when something changed that does not raise the version. */
  differs?: (saved: S, here: T) => boolean;
  /** True for what was deleted here, until the database knows. */
  hidden?: (saved: S) => boolean;
  /** The record that has to be saved before this one, or several. */
  parent?: (record: T) => string | string[] | null;
  /** Records that belong to this one. */
  within?: (id: string) => string[];
  /** Records that a new one may only be saved with, all or none. Then `url` takes a list and answers with `versions`. */
  together?: (id: string) => string[];
  /** Records that changed in one step and make no sense apart. They go in one request also when none of them is new. */
  atOnce?: (id: string) => string[];
  /** What to do with a new record that may not be saved. Answers with a sentence for the person, or nothing. */
  refusedNew: (record: T) => string;
  /** Sends whatever else is waiting, before the records are read again. */
  also?: () => Promise<void>;
  /** Different fields that two people changed in the same moment are joined. `plain` joins all of them, `careful` only when neither was a step such as an approval. */
  join?: "plain" | "careful";
  /** Another person starts here. Answers with what they still had to send. */
  onSwitch?: (before: SyncState, personId: string) => SyncState;
};

const notice = createSavedState<string>("fon-event-notice-v1", "", (s) => typeof s === "string", "tab");
/** What went wrong with saving. It stays until the person closes it. */
export const useSaveNotice = notice.use;
/** What the button in that notice does, and nothing when there is none. */
let again: (() => void) | null = null;
const watching = new Set<() => void>();
export const useSaveAgain = () => useSyncExternalStore((f) => { watching.add(f); return () => void watching.delete(f); }, () => again, () => null);
export function saySaveProblem(text: string, putBack: (() => void) | null = null) {
  again = putBack;
  notice.set(text);
  watching.forEach((f) => f());
}
export const closeSaveNotice = () => saySaveProblem("");
export const TRYING = " is saved only in this browser for now. The portal keeps trying.";
export const closeWorkedNotice = () => { if (notice.get().endsWith(TRYING)) closeSaveNotice(); };

/** The same content, in whatever order the database wrote it. */
const plain = (x: unknown) => JSON.stringify(x, (_key, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/** What somebody could not send yet, while another person uses this computer. The answer is an `onSwitch`. */
export function keepApart<T extends { id: string }>(key: string, all: () => T[], setAll: (records: T[]) => void, isUnsent: (record: T) => boolean = () => false) {
  type Kept = Record<string, { items: T[]; versions: SyncState["versions"]; waiting: string[] }>;
  const kept = createSavedState<Kept>(key, {}, (s) => !!s && typeof s === "object" && !Array.isArray(s));
  return (before: SyncState, personId: string): SyncState => {
    const theirs = (i: T) => i.id in before.versions || before.waiting.includes(i.id);
    const { [personId]: back, ...others } = kept.get();
    const items = all().filter((i) => before.waiting.includes(i.id) || (theirs(i) && isUnsent(i)));
    const versions = Object.fromEntries(items.flatMap((i) => (i.id in before.versions ? [[i.id, before.versions[i.id]]] : [])));
    kept.set(before.personId && items.length ? { ...others, [before.personId]: { items, versions, waiting: before.waiting } } : others);
    const returning = back?.items ?? [];
    setAll([...all().filter((i) => !theirs(i) && !returning.some((x) => x.id === i.id)), ...returning]);
    return { personId, versions: back?.versions ?? {}, waiting: back?.waiting ?? [] };
  };
}

export function createRecordSync<T extends { id: string }, S extends Saved>(o: Options<T, S>) {
  const EMPTY: SyncState = { personId: "", versions: {}, waiting: [] };
  const state = createSavedState<SyncState>(o.key, EMPTY, (s) => { const x = s as SyncState | null; return !!x && typeof x.personId === "string" && !!x.versions && Array.isArray(x.waiting); });
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const queued = new Set<string>(), sending = new Set<string>();
  let running = 0, asked = 0;
  // One at a time and in order, so that a project arrives before its tasks.
  let line: Promise<unknown> = Promise.resolve();
  const inLine = (job: () => Promise<unknown>) => { line = line.then(job).catch(() => {}); };

  const find = (id: string) => o.all().find((r) => r.id === id);
  /** Each record as the database has it, as far as this browser knows. */
  const seen = new Map<string, Base>();
  const change = (next: Partial<SyncState>) => {
    const all = { ...state.get(), ...next }, bases = Object.entries(all.bases ?? {}).filter(([id]) => all.waiting.includes(id));
    state.set({ personId: all.personId, versions: all.versions, waiting: all.waiting, ...(bases.length ? { bases: Object.fromEntries(bases) } : {}) });
  };
  /** Nobody is changing these right now, so they are what the database has. */
  function look(records: T[]) {
    if (!o.join) return;
    const { versions } = state.get();
    for (const r of records) if (r.id in versions && !busy(r.id) && seen.get(r.id)?.version !== versions[r.id]) seen.set(r.id, { version: versions[r.id], record: r });
  }
  const isKnown = (id: string) => id in state.get().versions;
  const isWaiting = (id: string) => state.get().waiting.includes(id);
  const done = (id: string) => change({ waiting: state.get().waiting.filter((x) => x !== id) });
  // What is still being sent keeps the text of this person. Its answer decides.
  const busy = (id: string) => isWaiting(id) || sending.has(id);

  async function load(run: number): Promise<boolean> {
    const turn = ++asked;
    const r = await fetch(o.url, { cache: "no-store" });
    const found: unknown = r.ok ? await r.json() : null;
    // An answer that left before something was saved is older than what is here.
    if (!Array.isArray(found) || run !== running || turn !== asked) return false;
    const saved = found as S[], { versions } = state.get();
    const here = new Map(o.all().map((x) => [x.id, x]));
    const fresh = saved.filter((s) => {
      const seen = versions[s.id] ?? 0, mine = here.get(s.id);
      return !busy(s.id) && !o.hidden?.(s) && (s.version > seen || (s.version === seen && (!mine || !!o.differs?.(s, mine))));
    });
    const ids = new Set(saved.map((s) => s.id));
    const gone = new Set(Object.keys(versions).filter((id) => !busy(id) && !ids.has(id)));
    gone.forEach((id) => seen.delete(id));
    if (!fresh.length && !gone.size) { look(o.all()); return true; }
    const byId = new Map(fresh.map((s) => [s.id, o.fromSaved(s, here.get(s.id))]));
    o.setAll([...o.all().filter((x) => !gone.has(x.id)).map((x) => byId.get(x.id) ?? x), ...[...byId.values()].filter((x) => !here.has(x.id))]);
    change({ versions: { ...Object.fromEntries(Object.entries(versions).filter(([id]) => !gone.has(id))), ...Object.fromEntries(fresh.map((s) => [s.id, s.version])) } });
    fresh.forEach((s) => seen.delete(s.id));
    look(o.all());
    return true;
  }

  /** Forgets what this browser knew about a record, so that the next answer replaces it. */
  function takeTheirs(id: string) {
    done(id);
    const forget = new Set([id, ...(o.within?.(id) ?? []).filter((x) => !busy(x))]);
    change({ versions: Object.fromEntries(Object.entries(state.get().versions).filter(([x]) => !forget.has(x))) });
  }

  /** Puts what this person changed into what somebody else saved first. Answers false when nothing could be joined. */
  function join(id: string, base: Base, mine: T): boolean {
    const theirs = find(id);
    if (!theirs || !isKnown(id)) return false;
    const was = base.record as T, name = o.name(theirs), { value, clashes } = merge(was, mine, theirs);
    const put = (record: T) => { o.setAll(o.all().map((x) => (x.id === id ? record : x))); touch(id); };
    const { fields, yours } = tell(clashes);
    if (o.join === "careful" && (isStep(was, mine) || isStep(was, theirs))) {
      saySaveProblem([`Somebody else changed ${name}. You now see their version, and your last change was not saved.`, yours].filter(Boolean).join(" "));
      return true;
    }
    if (plain(o.toInput(value, 0)) !== plain(o.toInput(theirs, 0))) put(value);
    if (clashes.length) saySaveProblem([`Somebody else changed ${fields ? `the ${fields} of ${name}` : name} at the same time. You now see theirs.`, yours].filter(Boolean).join(" "),
      // Onto what is there at that moment, so that nothing else goes back.
      clashes.every((c) => c.plain) ? () => { const now = find(id); closeSaveNotice(); if (now) put(merge(was, mine, now, true).value); } : null);
    return true;
  }

  async function send(id: string, run: number, closing = false) {
    clearTimeout(timers.get(id));
    timers.delete(id);
    queued.delete(id);
    // It was refused or replaced while it waited in line.
    if (!isWaiting(id)) return;
    const record = find(id);
    if (!record || !o.isShared(record)) return done(id);
    const name = o.name(record);
    // Without a name it cannot be saved. It waits until there is one.
    if (sending.has(id) || !name.trim() || run !== running) return;
    const version = state.get().versions[id] ?? 0;
    // Only when something in it is new. Two old records are saved one by one.
    const ready = (ids: string[] = []) => ids.flatMap((x) => { const r = x === id || !isWaiting(x) || sending.has(x) ? null : find(x); return r && o.isShared(r) ? [r] : []; });
    const others = ready(o.together?.(id)), pair = ready(o.atOnce?.(id));
    const group = pair.length ? [record, ...pair] : others.length && [record, ...others].some((r) => !isKnown(r.id)) ? [record, ...others] : [record];
    const before = new Map(group.map((r) => [r.id, state.get().versions[r.id] ?? 0]));
    const inputs = group.map((r) => o.toInput(r, before.get(r.id)!));
    const newOnes = group.length > 1 ? group.filter((r) => !before.get(r.id)).map((r) => r.id) : [];
    group.forEach((r) => { clearTimeout(timers.get(r.id)); timers.delete(r.id); sending.add(r.id); });
    try {
      const r = await fetch(o.url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o.together ? inputs : inputs[0]), keepalive: closing, signal: AbortSignal.timeout(20_000) });
      const answer = (await r.json().catch(() => ({}))) as { version?: number; versions?: Record<string, number>; error?: string };
      group.forEach((x) => sending.delete(x.id));
      if (run !== running) return;
      asked++;
      const saved = answer.versions ?? (answer.version ? { [id]: answer.version } : null);
      if (r.ok && saved) {
        change({ versions: { ...state.get().versions, ...saved } });
        closeWorkedNotice();
        if (o.join) for (const x of group) if (saved[x.id]) { seen.set(x.id, { version: saved[x.id], record: x }); if (isWaiting(x.id)) change({ bases: { ...state.get().bases, [x.id]: seen.get(x.id)! } }); }
        // Something was typed while this was on its way.
        for (const x of group) if (find(x.id) === x) done(x.id); else later(x.id, run);
      } else if (r.status === 409) {
        // Also what was typed while this was on its way.
        const mine = find(id) ?? record, base = group.length === 1 && version ? state.get().bases?.[id] : undefined;
        group.forEach((x) => takeTheirs(x.id));
        // Without the other half, a new one means nothing. If it was saved after all, it comes back at once.
        if (newOnes.length) o.setAll(o.all().filter((x) => !newOnes.includes(x.id)));
        const loaded = await load(run).catch(() => false);
        // The same content means that it was saved before, and only the answer got lost.
        const lost = group.find((x) => { const theirs = find(x.id); return !loaded || !theirs || plain(o.toInput(theirs, 0)) !== plain(o.toInput(x, 0)); });
        if (lost && !(loaded && base?.version === version && join(id, base, mine))) saySaveProblem(`Somebody else changed ${o.name(group.find((x) => before.get(x.id)) ?? record)}. You now see their version, and your last change was not saved.`);
      } else if (r.status === 410) {
        const gone = new Set(group.flatMap((x) => [x.id, ...(o.within?.(x.id) ?? [])])), { versions, waiting } = state.get();
        change({ versions: Object.fromEntries(Object.entries(versions).filter(([x]) => !gone.has(x))), waiting: waiting.filter((x) => !gone.has(x)) });
        o.setAll(o.all().filter((x) => !gone.has(x.id)));
        saySaveProblem(`Somebody deleted ${name}, so your last change was not saved.`);
      } else if (r.status === 424) {
        // What it belongs to is not saved yet. It waits.
      } else if (r.status >= 400 && r.status < 500 && r.status !== 401) {
        let more = "";
        if (group.length > 1) { group.forEach((x) => takeTheirs(x.id)); o.setAll(o.all().filter((x) => !newOnes.includes(x.id))); }
        else if (version) takeTheirs(id); else { done(id); (o.within?.(id) ?? []).forEach((x) => (isKnown(x) ? takeTheirs(x) : done(x))); more = o.refusedNew(record); }
        saySaveProblem([`${name} was not saved.`, answer.error, more].filter(Boolean).join(" "));
      } else saySaveProblem(name + TRYING);
    } catch {
      if (run === running) saySaveProblem(name + TRYING);
    } finally {
      group.forEach((x) => sending.delete(x.id));
    }
  }
  /** When nothing is left to send, the rest goes out and the records are read again. */
  async function settle(run: number) {
    if (queued.size || run !== running) return;
    await o.also?.();
    if (run === running) await load(run);
  }
  function enqueue(id: string, run: number) {
    if (queued.has(id)) return;
    queued.add(id);
    inLine(() => send(id, run));
    inLine(() => settle(run));
  }
  function later(id: string, run: number) {
    clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => { timers.delete(id); enqueue(id, run); }, o.afterTyping));
  }
  function touch(id: string) {
    const record = find(id);
    if (!record) return;
    if (!o.isShared(record)) {
      // Others work with it already, so it stays where they see it.
      if (isKnown(id)) { takeTheirs(id); saySaveProblem(`${o.name(record)} is shared with others, so it cannot move to a draft or sample event.`); poke(); }
      return;
    }
    for (const parent of [o.parent?.(record) ?? []].flat()) if (!isKnown(parent) && !isWaiting(parent)) touch(parent);
    if (!isWaiting(id)) { const base = seen.get(id); change({ waiting: [...state.get().waiting, id], ...(base && base.version === state.get().versions[id] ? { bases: { ...state.get().bases, [id]: base } } : {}) }); }
    later(id, running);
  }

  /** Sends what `also` is about, without waiting for the next look. */
  const poke = () => { const run = running; inLine(() => settle(run)); };

  /** Starts for one person. Call the answer to stop. */
  function start(personId: string): () => void {
    const run = ++running;
    // Unsent changes of somebody else on this computer must not be saved under this name.
    const before = state.get();
    if (before.personId !== personId) state.set(o.onSwitch?.(before, personId) ?? { ...EMPTY, personId });
    seen.clear();
    look(o.all());
    const check = () => {
      if (document.visibilityState === "hidden") return;
      state.get().waiting.forEach((id) => { if (!timers.has(id)) enqueue(id, run); });
      inLine(() => settle(run));
    };
    const leave = () => { if (document.visibilityState === "hidden") [...timers.keys()].forEach((id) => void send(id, run, true)); };
    // Another tab of the same person must not make this one send an old version.
    const unfollow = state.follow();
    const off = o.onChange((id) => {
      if (id) return touch(id);
      change({ versions: {}, waiting: [] });
      seen.clear();
      check();
    });
    check();
    const timer = setInterval(check, o.lookAgain);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", leave);
    return () => {
      if (run === running) running++;
      off();
      unfollow();
      clearInterval(timer);
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      queued.clear();
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", leave);
    };
  }
  /** After signing out. What was saved leaves this device, and what was not waits for the same person. */
  function forget() {
    running++;
    const { versions, waiting } = state.get(), saved = new Set(Object.keys(versions).filter((id) => !waiting.includes(id)));
    if (!saved.size) return;
    o.setAll(o.all().filter((r) => !saved.has(r.id)));
    change({ versions: Object.fromEntries(Object.entries(versions).filter(([id]) => !saved.has(id))) });
  }
  /** The version of a record that the database has, and whether something here is newer. */
  const useVersion = (id: string) => { const s = state.use(); return { n: s.versions[id] ?? 0, waiting: s.waiting.includes(id) }; };
  return { start, touch, poke, isKnown, isWaiting, forget, useVersion };
}
