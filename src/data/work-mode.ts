/** Work mode of the assistant: private drafts with a brief, files and decisions that stay together from revision to revision. */
import type { Ref } from "./media";
import type { Block, Page } from "./shared";
import type { Scope } from "./work";

export type DraftFile = Ref & { name: string };
export type Content = { brief: string; decisions: string[]; files: DraftFile[] };
export type Revision = Content & { n: number; at: string };
export type WorkDraft = Content & {
  id: string; title: string; scope: Scope; /** The edition it starts from, in words. */ from: string; at: string; revisions: Revision[];
  /** The page it was written to, and that page's time stamp then. */ page: { id: string; at: string } | null;
};
export const contentOf = ({ brief, decisions, files }: Content): Content => ({ brief, decisions, files });
export const changedSince = (d: WorkDraft) => { const last = d.revisions.at(-1); return !last || JSON.stringify(contentOf(d)) !== JSON.stringify(contentOf(last)); };
const filled = (c: Content) => !!c.brief.trim() || c.decisions.length > 0 || c.files.length > 0;

/** Keeps what is there now under the next number. The text says why it did not. */
export function keepRevision(d: WorkDraft, at: string): WorkDraft | string {
  if (!filled(d)) return "Write a brief, a decision or add a file first.";
  if (!changedSince(d)) return "Nothing changed since the last revision.";
  return { ...d, revisions: [...d.revisions, { ...contentOf(d), n: (d.revisions.at(-1)?.n ?? 0) + 1, at }] };
}
/** Bringing back an old revision never loses the present one: it is kept first. */
export function bringBack(d: WorkDraft, n: number, at: string): WorkDraft {
  const old = d.revisions.find((r) => r.n === n);
  if (!old) return d;
  const kept = keepRevision(d, at);
  return { ...(typeof kept === "string" ? d : kept), ...contentOf(old) };
}

/** The same part keeps the same block id, so comments on the page stay with it. */
export function blocksOf(d: WorkDraft): Block[] {
  const b = (id: string, type: Block["type"], text: string): Block => ({ id: `${d.id}-${id}`, type, text });
  return [
    ...(d.from ? [b("from", "text", `Starts from ${d.from}.`)] : []),
    b("brief-title", "heading", "Brief"), b("brief", "text", d.brief.trim() || "Not written yet."),
    ...(d.decisions.length ? [b("decisions", "heading", "Decisions"), ...d.decisions.map((x, i) => b(`decision-${i}`, "bullet", x))] : []),
    ...(d.files.length ? [b("files", "heading", "Files"), ...d.files.map((f) => b(`file-${f.assetId}`, "bullet", f.name))] : []),
  ];
}
/** What writing would change, line by line. */
export function pageChanges(before: Block[], after: Block[]) {
  const old = before.map((b) => b.text), next = after.map((b) => b.text);
  return { added: next.filter((t) => !old.includes(t)), removed: old.filter((t) => t && !next.includes(t)) };
}
/** The page may only be written over while it is still as this draft left it. */
export function writeProblem(d: WorkDraft, page: Page | undefined): string {
  if (!d.title.trim()) return "Give the draft a title.";
  if (!filled(d)) return "Write a brief, a decision or add a file first.";
  return page && d.page && page.updatedAt !== d.page.at ? "Somebody changed the page after you wrote it. Nothing was written over. Write a new page instead." : "";
}

export type Picked = { brief: boolean; decisions: number[]; files: string[] };
/** Only what was picked. The conversation and the revisions are never part of it. */
export function handoffText(d: WorkDraft, p: Picked, note: string): string {
  const decisions = d.decisions.filter((_, i) => p.decisions.includes(i));
  return [`Handoff: ${d.title}`, note.trim(), p.brief && d.brief.trim() ? `Brief: ${d.brief.trim()}` : "", decisions.length ? `Decisions:\n${decisions.map((x) => `- ${x}`).join("\n")}` : ""].filter(Boolean).join("\n\n");
}
