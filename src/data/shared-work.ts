/** Work between the portal and its database: what is sent, and how it becomes a work item again. */
import { isShared as isSharedEvent } from "./events";
import type { Episode } from "./setup";
import { createItem, DEPARTMENTS, isSample, PRIORITIES, safeLink, STATUSES, type Comment, type WorkItem } from "./work";

/** `ownerId` is a real person. A sample role that was chosen as the owner travels in the details. */
type Details = Pick<WorkItem, "department" | "priority" | "brief" | "links" | "template" | "after"> & { role?: string };
export type WorkInput = Pick<WorkItem, "id" | "type" | "title" | "scope" | "projectId" | "status" | "due" | "ownerId"> & { version: number; details: Details };
export type SavedWork = WorkInput & { creatorId: string; comments: Comment[]; movedAt?: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

/** Everything except sample work, work added to a sample project, and work of events that are drafts or samples themselves. */
export function isSharedWork(item: WorkItem, all: WorkItem[], episodes: Episode[]): boolean {
  if (isSample(item)) return false;
  const project = item.projectId ? all.find((i) => i.id === item.projectId) : null;
  if (item.projectId && (!project || isSample(project))) return false;
  return item.scope === "company" || episodes.some((e) => e.id === item.scope && isSharedEvent(e));
}

export function toWorkInput(i: WorkItem, version: number): WorkInput {
  const { id, type, title, scope, projectId, status, due, ownerId, department, priority, brief, links, template, after } = i;
  const real = isUuid(ownerId);
  return { id, type, title, scope, projectId, status, due, ownerId: real ? ownerId : null, version, details: { department, priority, brief, links, ...(template ? { template } : {}), ...(after?.length ? { after } : {}), ...(ownerId && !real ? { role: ownerId } : {}) } };
}
export function toWorkItem(s: SavedWork): WorkItem {
  const { version: _seen, details: { role, ...details }, ...rest } = s;
  return createItem(s.id, { ...details, ...rest, ownerId: s.ownerId ?? role ?? null });
}

export const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
export const isText = (x: unknown, max: number): x is string => typeof x === "string" && x.length <= max;
export const isDay = (x: unknown) => x === null || (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().startsWith(x));
const isId = (x: unknown) => typeof x === "string" && /^[A-Za-z0-9-]{1,200}$/.test(x);

function isDetails(d: unknown): d is Details {
  if (!isRecord(d)) return false;
  const t = d.template;
  return DEPARTMENTS.includes(d.department as never) && PRIORITIES.includes(d.priority as never) && isText(d.brief, 50_000)
    // Other people click these links, so only what the form itself accepts.
    && Array.isArray(d.links) && d.links.length <= 100 && d.links.every((l) => isText(l, 2000) && safeLink(l) === l)
    && (d.role === undefined || isId(d.role))
    && (t === undefined || (isRecord(t) && isText(t.id, 200) && Number.isInteger(t.version) && isDay(t.due)))
    && (d.after === undefined || (Array.isArray(d.after) && d.after.length <= 50 && d.after.every(isId)))
    && Object.keys(d).every((k) => ["department", "priority", "brief", "links", "role", "template", "after"].includes(k));
}
export function isWorkInput(x: unknown): x is WorkInput {
  return isRecord(x) && isId(x.id) && (x.type === "project" || x.type === "task") && isText(x.title, 500) && !!x.title.trim()
    && isText(x.scope, 80) && (x.projectId === null || (x.type === "task" && isId(x.projectId))) && STATUSES.some((s) => s.id === x.status)
    && isDay(x.due) && (x.ownerId === null || isUuid(x.ownerId)) && Number.isInteger(x.version) && (x.version as number) >= 0 && isDetails(x.details);
}
