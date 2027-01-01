/** Events between the portal and its database: what is sent, and how it becomes an episode again. */
import { emptyPlan, type Plan } from "./plan";
import { newEpisode, type Episode } from "./setup";

/** The plan is missing for people who may not see the money of the event. */
export type SavedEvent = { id: string; code: string; name: string; archived: boolean; version: number; details: Partial<Episode>; plan: Plan | null };
export type EventInput = Omit<SavedEvent, "plan"> & { plan: Plan };

/** Only events that exist for everybody. A draft belongs to its writer, and a sample to nobody. */
export const isShared = (e: Episode) => e.status !== "draft" && !e.illustrative;

export function toInput(e: Episode, version: number): EventInput {
  const { id, code, name, status, plan, illustrative: _sample, ...details } = e;
  return { id, code, name, archived: status === "archived", version, details, plan };
}
export const toEpisode = (s: SavedEvent): Episode => ({
  ...newEpisode(s.id), ...s.details, id: s.id, code: s.code, name: s.name, status: s.archived ? "archived" : "active", plan: s.plan ?? emptyPlan(s.id, s.name, ""),
});

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
/** Half a plan would stop every screen that adds up money. */
const isPlan = (x: unknown) => isRecord(x) && isRecord(x.streams) && Array.isArray(x.advances) && Array.isArray(x.costs) && x.costs.every((c) => isRecord(c) && Array.isArray(c.instalments));
export function isEventInput(x: unknown): x is EventInput {
  return isRecord(x) && typeof x.id === "string" && /^[a-z0-9-]{1,80}$/.test(x.id) && typeof x.code === "string" && typeof x.name === "string" && !!x.name.trim() && x.name.length <= 200
    && typeof x.archived === "boolean" && Number.isInteger(x.version) && (x.version as number) >= 0 && isRecord(x.details) && isPlan(x.plan);
}
