import { randomBytes } from "node:crypto";
import { isSharedId } from "@/data/numbering";
import { hashOf } from "@/lib/links";
import { asOutside } from "@/lib/outside";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** A new address for the copy of a page. The secret is shown once, and the database keeps only its hash. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  if (!asOutside()) return say("Links for people outside are not switched on yet.", 503);
  const sent = (await request.json().catch(() => null)) as { id?: unknown } | null;
  if (!isSharedId(sent?.id)) return say("This is not complete.", 400);
  const key = randomBytes(32).toString("base64url");
  const { error, status } = await (await asPerson()).rpc("make_page_link", { link_id: sent.id, hash: hashOf(key) });
  return error ? refused(error, status) : Response.json({ key }, { headers });
}
