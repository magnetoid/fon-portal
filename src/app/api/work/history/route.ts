import { toHistory, type SavedLine } from "@/data/work-changes";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

/** Who changed one project or task, and what. The newest first. */
export async function GET(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const { data, error, status } = await (await asPerson()).rpc("work_history", { on_work: id });
  return error ? refused(error, status) : Response.json(toHistory(data as SavedLine[]), { headers });
}
