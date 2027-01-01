import { isReportInput } from "@/data/shared-reports";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** Reports and what belongs to them. The database leaves out every figure this person may not read. */
export async function GET() {
  if (!settings()) return NO_DATABASE();
  const { data, error, status } = await (await asPerson()).rpc("my_reports");
  return error ? refused(error, status) : Response.json(data, { headers });
}
/** Saves one record. Answers with its new version. */
export async function PUT(request: Request) {
  if (!settings()) return NO_DATABASE();
  const r = await sentBy(request, 1_500_000);
  if (!isReportInput(r)) return say("This is not complete, or it is too long.", 400);
  const { data, error, status } = await (await asPerson()).rpc("save_report", { record_kind: r.kind, record_id: r.recordId, place: r.scope, new_data: r.data, seen_version: r.version });
  return error ? refused(error, status) : Response.json({ version: data }, { headers });
}
