import { isGoogleId } from "@/data/connections";
import { googleKey, GoogleProblem, noting, previewOf } from "@/lib/google";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** The beginning of a document or sheet, for people who see it in a folder of the portal. Nothing of it is kept. */
export async function GET(request: Request) {
  if (!settings()) return NO_DATABASE();
  const { searchParams } = new URL(request.url), id = searchParams.get("id");
  if (!isGoogleId(id)) return say("This is not complete.", 400);
  const db = await asPerson(), seen = await db.from("google_places").select("id").contains("files", JSON.stringify([{ id }])).limit(1);
  if (seen.error) return refused(seen.error, seen.status);
  if (!seen.data.length) return say("This file is not in a folder that you can open.", 404);
  const found = await noting(db, async () => previewOf(await googleKey(db), id, searchParams.get("sheet") ?? ""));
  return found instanceof GoogleProblem ? say(found.message, found.kind === "later" ? 503 : 422) : Response.json(found, { headers });
}
