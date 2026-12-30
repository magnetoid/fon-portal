import { cookies } from "next/headers";
import { connect, settings, whoIs } from "@/lib/supabase";
import type { Me } from "@/data/me";

/** Who is signed in, their events and the names of colleagues. Empty while sign-in is not switched on. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!settings()) return Response.json(null, { headers });
  const jar = await cookies();
  const client = connect({ getAll: () => jar.getAll(), set: (n, v, o) => void jar.set(n, v, o) });
  const who = await whoIs(client);
  if (who.state === "down") return Response.json({ error: "Sign-in does not answer right now." }, { status: 503, headers });
  if (who.state !== "in") return Response.json({ error: "Sign in first." }, { status: 401, headers });
  const [places, names] = await Promise.all([
    client.from("memberships").select("preset_id,scopes(id,name)").eq("person_id", who.me.id).returns<{ preset_id: string; scopes: { id: string; name: string } | null }[]>(),
    client.rpc("colleagues"),
  ]);
  if (places.error || names.error) return Response.json({ error: "The database does not answer right now." }, { status: 503, headers });
  const me: Me = { ...who.me, events: places.data.flatMap((p) => (p.scopes ? [{ ...p.scopes, role: p.preset_id }] : [])), colleagues: names.data };
  return Response.json(me, { headers });
}
