import { createHash, randomBytes } from "node:crypto";
import { asOutside } from "@/lib/outside";
import { isUuid } from "@/data/shared-work";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** A link with which one colleague sets a password. Only administrators may make it. The secret is shown once, and the database keeps only its hash. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  if (!asOutside()) return say("Password links are not switched on here yet.", 503);
  const sent = (await request.json().catch(() => null)) as { person?: unknown } | null;
  if (!isUuid(sent?.person)) return say("This is not complete.", 400);
  const key = randomBytes(32).toString("base64url");
  const { data, error, status } = await (await asPerson()).rpc("make_staff_link", { target: sent.person, hash: createHash("sha256").update(key).digest("hex") });
  return error ? refused(error, status) : Response.json({ key, until: data }, { headers });
}
