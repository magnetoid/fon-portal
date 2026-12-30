import { isFeedbackInput, type SavedFeedback } from "@/data/shared-feedback";
import { isUuid } from "@/data/shared-work";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

type Row = Pick<SavedFeedback, "id" | "kind" | "text" | "done" | "context" | "version"> & { has_picture: boolean; created_by: string | null; created_at: string };

/** Your own feedback. For those who run the company, everybody's. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const { data, error } = await (await asPerson()).from("feedback").select("id,kind,text,done,context,version,has_picture,created_by,created_at").order("created_at", { ascending: false }).returns<Row[]>();
  if (error) return say("The database does not answer right now.", 503);
  const list: SavedFeedback[] = data.map(({ has_picture, created_by, created_at, ...f }) => ({ ...f, picture: has_picture, by: created_by ?? "somebody", at: created_at }));
  return Response.json(list, { headers });
}

/** Adds a report, or says whether an old one is done. Answers with its new version. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const f: unknown = await request.json().catch(() => null);
  if (!isFeedbackInput(f)) return say("This feedback is not complete.", 400);
  const { data, error, status } = await (await asPerson()).rpc("save_feedback", { feedback_id: f.id, feedback_kind: f.kind, feedback_text: f.text.trim(), new_context: f.context, is_done: f.done, seen_version: f.version });
  return error ? refused(error, status) : Response.json({ version: data }, { headers });
}

/** Removes a report with its picture. */
export async function DELETE(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const id = new URL(request.url).searchParams.get("id");
  if (!isUuid(id)) return say("This feedback does not exist.", 400);
  const { error, status } = await (await asPerson()).rpc("remove_feedback", { feedback_id: id });
  return error ? refused(error, status) : Response.json({}, { headers });
}
