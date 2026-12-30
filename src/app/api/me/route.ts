import { cookies } from "next/headers";
import { connect, settings, whoIs } from "@/lib/supabase";

/** Who is signed in, for the top bar. Empty while sign-in is not switched on. */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!settings()) return Response.json(null, { headers });
  const jar = await cookies();
  const who = await whoIs(connect({ getAll: () => jar.getAll(), set: (n, v, o) => void jar.set(n, v, o) }));
  return who.state === "in" ? Response.json(who.me, { headers }) : Response.json({ error: "Sign in first." }, { status: 401, headers });
}
