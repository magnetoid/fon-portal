import { isGoogleId } from "@/data/connections";
import { isRecord } from "@/data/shared-work";
import { googleKey, GoogleProblem, listPlace, noting } from "@/lib/google";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** Reads one folder from Google again, unless somebody just did. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  const r = await sentBy(request);
  if (!isRecord(r) || !isGoogleId(r.id)) return say("This is not complete.", 400);
  const db = await asPerson(), claimed = await db.rpc("claim_google_place", { place_id: r.id, at_once: r.now === true });
  if (claimed.error) return refused(claimed.error, claimed.status);
  if (!claimed.data) return Response.json({ read: false }, { headers });
  const id = r.id, list = await noting(db, async () => listPlace(await googleKey(db), id)), failed = list instanceof GoogleProblem;
  const { error, status } = await db.rpc("save_google_files", failed
    ? { place_id: id, new_name: "", new_files: [], has_more: false, new_problem: list.message, is_gone: list.kind === "gone" }
    : { place_id: id, new_name: list.name.slice(0, 500), new_files: list.files, has_more: list.more, new_problem: "", is_gone: false });
  return error ? refused(error, status) : Response.json({ read: !failed }, { headers });
}
