import { isWorkInput, type SavedWork } from "@/data/shared-work";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

type Row = {
  id: string; scope_id: string; kind: SavedWork["type"]; project_id: string | null; title: string; status: SavedWork["status"]; due: string | null; owner_id: string | null; created_by: string | null;
  details: SavedWork["details"]; version: number; updated_at: string; work_comments: { id: string; author_id: string | null; text: string; at: string }[];
};

/** The projects and tasks of every event this person may open. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const { data, error } = await (await asPerson()).from("work")
    .select("id,scope_id,kind,project_id,title,status,due,owner_id,created_by,details,version,updated_at,work_comments(id,author_id,text,at)")
    .order("created_at").order("id").order("at", { referencedTable: "work_comments" }).returns<Row[]>();
  if (error) return say("The database does not answer right now.", 503);
  const work: SavedWork[] = data.map((r) => ({
    id: r.id, type: r.kind, title: r.title, scope: r.scope_id, projectId: r.project_id, status: r.status, due: r.due, ownerId: r.owner_id, creatorId: r.created_by ?? "", details: r.details, version: r.version, movedAt: r.updated_at,
    comments: r.work_comments.map((c) => ({ id: c.id, authorId: c.author_id ?? "", text: c.text, at: c.at })),
  }));
  return Response.json(work, { headers });
}

/** Creates or changes one project or task. Answers with its new version. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const w: unknown = await request.json().catch(() => null);
  if (!isWorkInput(w)) return say("This work is not complete.", 400);
  const { data, error, status } = await (await asPerson()).rpc("save_work", {
    work_id: w.id, work_scope: w.scope, work_kind: w.type, work_project: w.projectId, work_title: w.title.trim(), work_status: w.status, work_due: w.due, work_owner: w.ownerId, new_details: w.details, seen_version: w.version,
  });
  return error ? refused(error, status) : Response.json({ version: data }, { headers });
}
