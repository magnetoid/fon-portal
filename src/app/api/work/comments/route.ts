import { isUuid } from "@/data/shared-work";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

/** Adds a comment. The database fills in who wrote it and when. */
export async function POST(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const c = (await request.json().catch(() => null)) as { id?: unknown; workId?: unknown; text?: unknown } | null;
  if (!c || !isUuid(c.id) || typeof c.workId !== "string" || typeof c.text !== "string" || !c.text.trim() || c.text.length > 10_000) return say("This comment is not complete.", 400);
  const { error, status } = await (await asPerson()).rpc("add_work_comment", { comment_id: c.id, on_work: c.workId, comment_text: c.text.trim() });
  return error ? refused(error, status) : Response.json({}, { headers });
}
