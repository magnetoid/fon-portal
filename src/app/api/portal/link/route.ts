import { createHash, randomBytes } from "node:crypto";
import { asOutside } from "@/lib/outside";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** A new personal link for one access. The secret is shown once, and the database keeps only its hash. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  if (!asOutside()) return say("Portals for people outside are not switched on yet.", 503);
  const sent = (await request.json().catch(() => null)) as { access?: unknown } | null;
  if (typeof sent?.access !== "string") return say("This is not complete.", 400);
  const key = randomBytes(32).toString("base64url");
  const { data, error, status } = await (await asPerson()).rpc("make_portal_link", { access: sent.access, hash: createHash("sha256").update(key).digest("hex") });
  return error ? refused(error, status) : Response.json({ ...(data as { purpose: "invitation" | "password"; until: string }), key }, { headers });
}
