import { googleId, isGoogleId, isPlaceInput, type GooglePlace } from "@/data/connections";
import { googleKey, GoogleProblem, noting, openPlace } from "@/lib/google";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings } from "@/lib/supabase";

type Row = { id: string; scope_id: string; audience: GooglePlace["audience"]; name: string; files: GooglePlace["files"]; more: boolean; tried_at: string | null; listed_at: string | null; problem: string };
/** The folders and files from Google that this person may see, as they were when somebody last looked. */
export async function GET() {
  if (!settings()) return NO_DATABASE();
  const { data, error, status } = await (await asPerson()).from("google_places").select("id,scope_id,audience,name,files,more,tried_at,listed_at,problem").order("name").returns<Row[]>();
  return error ? refused(error, status) : Response.json(data.map((p): GooglePlace => ({ id: p.id, scope: p.scope_id, audience: p.audience, name: p.name, files: p.files, more: p.more, triedAt: p.tried_at, listedAt: p.listed_at, problem: p.problem })), { headers });
}
/** Shows one more folder or file. Google has to open it for the portal first. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  const p = await sentBy(request);
  if (!isPlaceInput(p)) return say("This is not complete.", 400);
  const id = googleId(p.link);
  if (!id) return say("Copy the address of a folder or file from Google Drive. It starts with https://drive.google.com or https://docs.google.com.", 400);
  const db = await asPerson(), found = await noting(db, async () => openPlace(await googleKey(db), id));
  if (found instanceof GoogleProblem) return say(found.message, found.kind === "later" ? 503 : 422);
  const { error, status } = await db.rpc("save_google_place", { place_id: id, place: p.scope, new_audience: p.audience, new_name: found.name.slice(0, 500) });
  return error ? refused(error, status) : Response.json({ id }, { headers });
}
export async function DELETE(request: Request) {
  if (!settings()) return NO_DATABASE();
  const id = new URL(request.url).searchParams.get("id");
  if (!isGoogleId(id)) return say("This is not complete.", 400);
  const { error, status } = await (await asPerson()).rpc("remove_google_place", { place_id: id });
  return error ? refused(error, status) : Response.json({}, { headers });
}
