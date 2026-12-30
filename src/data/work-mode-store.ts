"use client";

/** Private drafts, kept in this browser only. */
import { createSavedState } from "./saved-state";
import { saveShared } from "./shared-store";
import type { Page } from "./shared";
import { blocksOf, writeProblem, type WorkDraft } from "./work-mode";

const store = createSavedState<WorkDraft[]>("fon-work-mode-v1", [], (s) => Array.isArray(s) && s.every((d) => typeof d?.id === "string" && Array.isArray(d.decisions) && Array.isArray(d.files) && Array.isArray(d.revisions)));
export const useWorkDrafts = store.use;
export const resetWorkDrafts = store.reset;
export const saveWorkDraft = (d: WorkDraft) => store.set(store.get().some((x) => x.id === d.id) ? store.get().map((x) => (x.id === d.id ? d : x)) : [d, ...store.get()]);
export const removeWorkDraft = (id: string) => store.set(store.get().filter((d) => d.id !== id));

/** Writes the draft to its page, or to a new one. Returns the reason when nothing was written. */
export function writeDraft(d: WorkDraft, page: Page | undefined, asNew = false): string {
  const problem = writeProblem(asNew ? { ...d, page: null } : d, asNew ? undefined : page);
  if (problem) return problem;
  const at = new Date().toISOString(), id = !asNew && page ? page.id : crypto.randomUUID();
  saveShared("pages", { id, title: d.title.trim(), scope: !asNew && page ? page.scope : d.scope, module: (!asNew && page?.module) || "", blocks: blocksOf(d), updatedAt: at });
  saveWorkDraft({ ...d, page: { id, at } });
  return "";
}
