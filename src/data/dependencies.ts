/** Which task has to be done before another one, and who has to clear the way. */
import { isOverdue, type WorkItem } from "./work";

/** The earlier tasks that exist. A generated task may also name work that was never created. */
export const waitsFor = (item: WorkItem, all: WorkItem[]) => (item.after ?? []).flatMap((id) => all.find((i) => i.id === id) ?? []);
/** Open tasks that cannot start before this one is done. */
export const holdsUp = (item: WorkItem, all: WorkItem[]) => (item.status === "done" ? [] : all.filter((i) => i.status !== "done" && i.after?.includes(item.id)));

/** Why the earlier task is a problem for the later one, or nothing. */
export function waitProblem(first: WorkItem, then: WorkItem, today: string): "" | "late" | "order" {
  if (first.status === "done" || then.status === "done") return "";
  if (isOverdue(first, today)) return "late";
  return first.due && then.due && first.due > then.due ? "order" : "";
}
/** True when `first` already waits for this task, directly or through others. */
export function makesLoop(all: WorkItem[], id: string, first: string): boolean {
  const seen = new Set<string>(), open = [first];
  while (open.length) {
    const next = open.pop()!;
    if (next === id) return true;
    if (seen.has(next)) continue;
    seen.add(next);
    open.push(...(all.find((i) => i.id === next)?.after ?? []));
  }
  return false;
}
/** The owner. Without one, the owner of the project, and otherwise everybody who waits. */
function whoClears(item: WorkItem, waiting: WorkItem[], all: WorkItem[]): (string | null)[] {
  const project = all.find((i) => i.id === item.projectId);
  return item.ownerId ? [item.ownerId] : project?.ownerId ? [project.ownerId] : waiting.map((i) => i.ownerId);
}
/** Late tasks that hold up others, for the person who has to clear them, or for anybody when `personId` is empty. */
export const lateAndWaitedFor = (all: WorkItem[], today: string, personId: string) =>
  all.filter((i) => isOverdue(i, today)).flatMap((item) => {
    const waiting = holdsUp(item, all);
    return waiting.length && (!personId || whoClears(item, waiting, all).includes(personId)) ? [{ item, waiting }] : [];
  }).toSorted((a, b) => a.item.due!.localeCompare(b.item.due!));
