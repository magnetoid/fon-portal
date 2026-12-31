import { randomBytes } from "node:crypto";
import { hashOf } from "@/lib/links";
import { asOutside } from "@/lib/outside";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** A new address for a shared link or a request for files. The secret is shown once, and the database keeps only its hash. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  if (!asOutside()) return say("Links for people outside are not switched on yet.", 503);
  const sent = (await request.json().catch(() => null)) as { kind?: unknown; id?: unknown } | null;
  if (typeof sent?.id !== "string" || typeof sent.kind !== "string") return say("This is not complete.", 400);
  const key = randomBytes(32).toString("base64url");
  const { error, status } = await (await asPerson()).rpc("make_media_link", { about: sent.kind, record: sent.id, hash: hashOf(key) });
  return error ? refused(error, status) : Response.json({ key }, { headers });
}
