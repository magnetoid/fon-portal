import { isEventInput, type SavedEvent } from "@/data/events";
import type { Episode } from "@/data/setup";
import type { Plan } from "@/data/plan";
import { asPerson, PRIVATE as headers } from "@/lib/session";
import { settings } from "@/lib/supabase";

const say = (error: string, status: number) => Response.json({ error }, { status, headers });
type Row = { scope_id: string; code: string; version: number; details: Partial<Episode>; scopes: { name: string; archived: boolean }; event_plans: { plan: Plan } | null };

/** The events this person may open. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const { data, error } = await (await asPerson()).from("events").select("scope_id,code,version,details,scopes(name,archived),event_plans(plan)").order("code").returns<Row[]>();
  if (error) return say("The database does not answer right now.", 503);
  const events: SavedEvent[] = data.map((r) => ({ id: r.scope_id, code: r.code, name: r.scopes.name, archived: r.scopes.archived, version: r.version, details: r.details, plan: r.event_plans?.plan ?? null }));
  return Response.json(events, { headers });
}

/** Creates or changes one event. Answers with its new version. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const e: unknown = await request.json().catch(() => null);
  if (!isEventInput(e)) return say("This event is not complete.", 400);
  const { data, error, status } = await (await asPerson()).rpc("save_event", {
    event_id: e.id, event_code: e.code, event_name: e.name.trim(), is_archived: e.archived, new_details: e.details, new_plan: e.plan, seen_version: e.version,
  });
  if (!error) return Response.json({ version: data }, { headers });
  // The database wrote these sentences for people. Anything else could show how it works inside.
  if ([401, 403, 409, 422].includes(status)) return say(error.message, status);
  return status >= 500 || !status ? say("The database does not answer right now.", 503) : say("The database refused this change.", 422);
}
