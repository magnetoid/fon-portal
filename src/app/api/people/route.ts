import { isPersonInput, toGrants, type Access, type GrantRow } from "@/data/people-access";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings, whoIs } from "@/lib/supabase";

type Row = { id: string; name: string; email: string; title: string; team: string; is_admin: boolean; active: boolean; user_id: string | null; version: number; memberships: { scope_id: string; preset_id: string; ends_on: string | null }[] };

/** Everybody, their places and the exceptions to their rights. Only for administrators. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const client = await asPerson(), who = await whoIs(client);
  if (who.state !== "in") return who.state === "down" ? say("The database does not answer right now.", 503) : say("Sign in first.", 401);
  if (!who.me.isAdmin) return say("Only administrators can see this.", 403);
  const [people, places, grants] = await Promise.all([
    client.from("people").select("id,name,email,title,team,is_admin,active,user_id,version,memberships(scope_id,preset_id,ends_on)").order("name").order("id").returns<Row[]>(),
    client.from("scopes").select("id,name").order("kind").order("name").returns<{ id: string; name: string }[]>(),
    client.from("grants").select("scope_id,person_id,preset_id,function_name,right,allowed").returns<GrantRow[]>(),
  ]);
  if (people.error || places.error || grants.error) return say("The database does not answer right now.", 503);
  const access: Access = {
    people: people.data.map(({ is_admin, user_id, memberships, ...p }) => ({ ...p, isAdmin: is_admin, joined: !!user_id, places: Object.fromEntries(memberships.map((m) => [m.scope_id, m.preset_id])),
      ends: Object.fromEntries(memberships.flatMap((m) => (m.ends_on ? [[m.scope_id, m.ends_on]] : []))) })),
    places: places.data.map((s) => ({ id: s.id, label: s.name })), grants: toGrants(grants.data),
  };
  return Response.json(access, { headers });
}

/** Adds or changes one person with all their places. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const p: unknown = await request.json().catch(() => null);
  if (!isPersonInput(p)) return say("This person is not complete.", 400);
  const { data, error, status } = await (await asPerson()).rpc("save_person", {
    target: p.id, new_email: p.email, new_name: p.name, new_title: p.title, new_team: p.team, new_admin: p.isAdmin, new_active: p.active, places: p.places, seen_version: p.version, ends: p.ends ?? {},
  });
  return error ? refused(error, status) : Response.json({ version: data }, { headers });
}
