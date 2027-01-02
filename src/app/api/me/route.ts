import { asPerson, PRIVATE as headers } from "@/lib/session";
import { settings, whoIs } from "@/lib/supabase";
import type { Me } from "@/data/me";
import { toGrants, type GrantRow } from "@/data/people-access";

/** Who is signed in, their events and the names of colleagues. Empty while sign-in is not switched on. */
export async function GET() {
  if (!settings()) return Response.json(null, { headers });
  const client = await asPerson();
  const who = await whoIs(client);
  if (who.state === "down") return Response.json({ error: "Sign-in does not answer right now." }, { status: 503, headers });
  if (who.state !== "in") return Response.json({ error: "Sign in first." }, { status: 401, headers });
  const [places, names, grants] = await Promise.all([
    client.from("memberships").select("preset_id,ends_on,scopes(id,name)").eq("person_id", who.me.id).returns<{ preset_id: string; ends_on: string | null; scopes: { id: string; name: string } | null }[]>(),
    client.rpc("colleagues"),
    client.rpc("my_grants"),
  ]);
  if (places.error || names.error || grants.error) return Response.json({ error: "The database does not answer right now." }, { status: 503, headers });
  const me: Me = { ...who.me, events: places.data.flatMap((p) => (p.scopes ? [{ ...p.scopes, role: p.preset_id, ...(p.ends_on && !who.me.isAdmin ? { until: p.ends_on } : {}) }] : [])), colleagues: names.data,
    // Without a role, an exception is about this very person.
    grants: toGrants((grants.data as GrantRow[]).map((g) => ({ ...g, person_id: g.preset_id ? null : who.me.id }))) };
  return Response.json(me, { headers });
}
