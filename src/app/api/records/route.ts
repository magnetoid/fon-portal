import { entryId, isRecordInput, type SavedRecord } from "@/data/shared-records";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

type Row = { kind: SavedRecord["kind"]; id: string; scope_id: string; data: SavedRecord["data"]; version: number; created_by: string | null; created_at: string };

/** Settings, company knowledge and suggestions, as far as this person may see them. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const { data, error } = await (await asPerson()).from("records").select("kind,id,scope_id,data,version,created_by,created_at").order("created_at").order("id").returns<Row[]>();
  if (error) return say("The database does not answer right now.", 503);
  const records: SavedRecord[] = data.map((r) => ({ id: entryId(r.kind, r.id), kind: r.kind, recordId: r.id, scope: r.scope_id, version: r.version, data: r.data, creatorId: r.created_by ?? "", at: r.created_at }));
  return Response.json(records, { headers });
}

/** Creates or changes one record. Answers with its new version. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const r: unknown = await request.json().catch(() => null);
  if (!isRecordInput(r)) return say("This record is not complete.", 400);
  const { data, error, status } = await (await asPerson()).rpc("save_record", { record_kind: r.kind, record_id: r.recordId, record_scope: r.scope, new_data: r.data, seen_version: r.version });
  return error ? refused(error, status) : Response.json({ version: data }, { headers });
}
