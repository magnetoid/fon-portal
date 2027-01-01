"use client";

/** Keeps the projects, tasks and comments of work-store.ts the same as in the database. */
import { createRecordSync, keepApart, saySaveProblem, TRYING } from "./record-sync";
import { getEpisodes } from "./setup-store";
import { isSharedWork, toWorkInput, toWorkItem, type SavedWork } from "./shared-work";
import { tasksOf, type WorkItem } from "./work";
import { getWork, onComment, onWorkChange, setWork } from "./work-store";

const isShared = (i: WorkItem) => isSharedWork(i, getWork(), getEpisodes());
const hasUnsent = (i: WorkItem) => i.comments.some((c) => c.unsent);
const sentIds = (i: Pick<WorkItem, "comments">) => i.comments.filter((c) => !c.unsent).map((c) => c.id).join();

const onSwitch = keepApart("fon-work-kept-v1", getWork, setWork, hasUnsent);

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
  differs: (s, here) => s.scope !== here.scope || s.movedAt !== here.movedAt || sentIds(s) !== sentIds(here),
  parent: (i) => i.projectId,
  within: (id) => tasksOf(getWork(), id).map((t) => t.id),
  refusedNew: () => "It stays in this browser only.", join: "plain",
  also: sendComments, onSwitch,
});

/** Starts for one person. Call the answer to stop. */
export function syncWork(personId: string): () => void {
  const stop = sync.start(personId), off = onComment(sync.poke);
  return () => { off(); stop(); };
}
