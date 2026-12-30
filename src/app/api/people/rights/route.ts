import { isRightChanges } from "@/data/people-access";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

/** Saves the reviewed changes to rights, all of them or none. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const changes: unknown = await request.json().catch(() => null);
  if (!isRightChanges(changes)) return say("These changes are not complete.", 400);
  const { error, status } = await (await asPerson()).rpc("save_rights", { changes });
  return error ? refused(error, status) : Response.json({}, { headers });
}
