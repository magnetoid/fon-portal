"use client";

/** Keeps conversations with the assistant in this browser only. The database will replace this file. */
import { EMPTY_ASSISTANT, problemOf, replyTo, taskId, withProposal, withTurn, type Assistant, type Place, type Proposal, type Tool, type Turn, type World } from "./assistant";
import { saveIdea } from "./creative";
import { changeCreative } from "./creative-store";
import { createSavedState } from "./saved-state";
import { saveShared } from "./shared-store";
import { createItem, CURRENT_PERSON_ID } from "./work";
import { addItems, updateWork } from "./work-store";

const store = createSavedState<Assistant>("fon-assistant-v1", EMPTY_ASSISTANT, (s) => !!(s as Assistant | null)?.threads && !!(s as Assistant).drafts);
export const useAssistant = store.use;
export const resetAssistant = store.reset;
/** What is typed and not sent stays, also after a reload. */
export const saveDraft = (key: string, text: string) => store.set({ ...store.get(), drafts: { ...store.get().drafts, [key]: text } });
/** What stands in the box now. A component may still show what was there a moment ago. */
export const draftOf = (key: string) => store.get().drafts[key] ?? "";
/** Dictated words join what is already typed. */
export const addToDraft = (key: string, text: string) => saveDraft(key, [store.get().drafts[key]?.trim(), text].filter(Boolean).join(" "));
export const clearThread = (key: string) => store.set({ ...store.get(), threads: { ...store.get().threads, [key]: [] } });

export function send(key: string, world: World, input: { text: string; tool: Tool; model: string; place: Place; files: Turn["files"] }): string {
  if (!input.text.trim()) return "Write something first.";
  const id = crypto.randomUUID();
  const { text, tool, model, place, files } = input;
  store.set(withTurn(store.get(), key, { id, at: new Date().toISOString(), text: text.trim(), tool, model, place, files, reply: replyTo(world, { id, text, tool, model, place, me: CURRENT_PERSON_ID }) }));
  return "";
}

/** Writes only after the check, and records what really happened. Confirming twice writes once. */
export function confirm(key: string, p: Proposal, world: World): string {
  const saved = store.get().threads[key]?.find((t) => t.reply.proposal?.id === p.id)?.reply.proposal;
  if (saved?.state === "applied") return "This is already done.";
  let problem = problemOf(p, world);
  let href = "";
  if (!problem) {
    if (p.kind === "task") {
      addItems([createItem(taskId(p), { type: "task", title: p.title.trim(), scope: p.scope, ownerId: p.ownerId || null, due: p.due })]);
      href = `/projects-tasks?record=${taskId(p)}`;
    } else if (p.kind === "change") {
      updateWork(p.itemId, { [p.field]: p.to || null });
      href = `/projects-tasks?record=${p.itemId}`;
    } else if (p.kind === "page") {
      saveShared("pages", { id: taskId(p), title: p.title.trim(), scope: p.scope, module: "", blocks: p.blocks, updatedAt: new Date().toISOString() });
      href = `/pages?page=${taskId(p)}`;
    } else {
      problem = changeCreative((s, act) => saveIdea(s, { id: "", scope: p.scope, stepId: p.stepId, title: p.title, text: p.text, link: "", assetId: "" }, act));
      href = `/episode-dna?episode=${p.scope}`;
    }
  }
  store.set(withProposal(store.get(), key, { ...p, state: problem ? "failed" : "applied", result: problem ? `Nothing was changed. ${problem}` : "", href: problem ? "" : href }));
  return problem;
}
export const drop = (key: string, p: Proposal) => store.set(withProposal(store.get(), key, { ...p, state: "dropped" }));
