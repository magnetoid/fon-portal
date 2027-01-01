import { cookies } from "next/headers";
import { asOutside } from "@/lib/outside";
import { cookieOf, drawLink, forLink, hashOf, isKey, NOT_OPEN, pathOf, sendFiles, tagOf, type Linked } from "@/lib/links";
import { PRIVATE as headers, refused, say } from "@/lib/session";
import { LATER, NO_DATABASE, sentBy, tooMany } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** Opens a link, or sends the files that a request asked for. The secret comes in the body, so no address and no log ever has it. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  const db = asOutside();
  if (!db) return say("This page does not answer right now. Try again in a minute.", 503);
  const sent = (await sentBy(request, 400_000)) as { key?: unknown; send?: unknown } | null;
  if (!isKey(sent?.key)) return say(NOT_OPEN, 404);
  if (tooMany(request, "shared", 300)) return LATER();
  const hash = hashOf(sent.key), tag = tagOf(hash);
  // Staff may answer a file in this very moment. Then the rule runs again on what is there now.
  for (let left = 3; ; left--) {
    const now = await db.rpc("outside_link", { hash });
    if (now.error) return refused(now.error, now.status);
    const linked = now.data as Linked;
    if (sent.send === undefined) {
      const page = drawLink(linked);
      if (!page) return say(NOT_OPEN, 404);
      // Pictures and films ask for themselves and cannot show the secret, so a cookie does that, only for the files of this link.
      if (page.kind !== "intake") (await cookies()).set(cookieOf(tag), sent.key, { path: pathOf(tag), httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
      return Response.json(forLink(page, tag), { headers });
    }
    const record = sendFiles(linked, sent.send);
    if (typeof record === "string") return say(record, 422);
    const { error, status } = await db.rpc("outside_link_send", { hash, seen_version: linked.version, new_data: record });
    if (error?.code === "PT409" && left > 1) continue;
    return error ? refused(error, status) : Response.json(drawLink({ ...linked, record } as Linked), { headers });
  }
}
