"use client";

/** Keeps the projects, tasks and comments of work-store.ts the same as in the database. */
import { createRecordSync, saySaveProblem, TRYING, type SyncState } from "./record-sync";
import { createSavedState } from "./saved-state";
import { getEpisodes } from "./setup-store";
import { isSharedWork, toWorkInput, toWorkItem, type SavedWork } from "./shared-work";
import { tasksOf, type WorkItem } from "./work";
import { getWork, onComment, onWorkChange, setWork } from "./work-store";

const isShared = (i: WorkItem) => isSharedWork(i, getWork(), getEpisodes());
const hasUnsent = (i: WorkItem) => i.comments.some((c) => c.unsent);
const sentIds = (i: Pick<WorkItem, "comments">) => i.comments.filter((c) => !c.unsent).map((c) => c.id).join();

/** What somebody could not send yet, while another person uses this computer. */
type Kept = Record<string, { items: WorkItem[]; versions: SyncState["versions"]; waiting: string[] }>;
const kept = createSavedState<Kept>("fon-work-kept-v1", {}, (s) => !!s && typeof s === "object" && !Array.isArray(s));

function onSwitch(before: SyncState, personId: string): SyncState {
  const theirs = (i: WorkItem) => i.id in before.versions || before.waiting.includes(i.id);
  const { [personId]: back, ...others } = kept.get();
  const items = getWork().filter((i) => before.waiting.includes(i.id) || (theirs(i) && hasUnsent(i)));
  const versions = Object.fromEntries(items.flatMap((i) => (i.id in before.versions ? [[i.id, before.versions[i.id]]] : [])));
  kept.set(before.personId && items.length ? { ...others, [before.personId]: { items, versions, waiting: before.waiting } } : others);
  const returning = back?.items ?? [];
  setWork([...getWork().filter((i) => !theirs(i) && !returning.some((x) => x.id === i.id)), ...returning]);
  return { personId, versions: back?.versions ?? {}, waiting: back?.waiting ?? [] };
}

async function sendComments() {
  for (const item of getWork().filter((i) => hasUnsent(i) && isShared(i))) {
    // Work that never left this browser goes first.
    if (!sync.isKnown(item.id)) { if (!sync.isWaiting(item.id)) sync.touch(item.id); continue; }
    for (const c of item.comments.filter((x) => x.unsent)) {
      const r = await fetch("/api/work/comments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: c.id, workId: item.id, text: c.text }), signal: AbortSignal.timeout(20_000) }).catch(() => null);
      if (!r || r.status >= 500 || r.status === 401) return saySaveProblem(`Your comment on ${item.title}${TRYING}`);
      if (r.ok || r.status === 424) continue;
      const answer = (await r.json().catch(() => ({}))) as { error?: string };
      setWork(getWork().map((i) => (i.id === item.id ? { ...i, comments: i.comments.filter((x) => x.id !== c.id) } : i)));
      saySaveProblem(`Your comment on ${item.title} was not saved. ${answer.error ?? ""}`.trim());
    }
  }
}

const sync = createRecordSync<WorkItem, SavedWork>({
  key: "fon-work-sync-v1", url: "/api/work", afterTyping: 300, lookAgain: 30_000,
  all: getWork, setAll: setWork, onChange: onWorkChange,
  name: (i) => i.title, isShared, toInput: toWorkInput,
  fromSaved: (s, here) => { const item = toWorkItem(s); return { ...item, comments: [...item.comments, ...(here?.comments ?? []).filter((c) => c.unsent && !item.comments.some((x) => x.id === c.id))] }; },
  differs: (s, here) => s.scope !== here.scope || sentIds(s) !== sentIds(here),
  parent: (i) => i.projectId,
  within: (id) => tasksOf(getWork(), id).map((t) => t.id),
  refusedNew: () => "It stays in this browser only.",
  also: sendComments, onSwitch,
});

/** Starts for one person. Call the answer to stop. */
export function syncWork(personId: string): () => void {
  const stop = sync.start(personId), off = onComment(sync.poke);
  return () => { off(); stop(); };
}
