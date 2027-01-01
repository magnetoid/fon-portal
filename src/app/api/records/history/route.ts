import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

const KINDS = ["defaults", "team", "email-rule", "connection", "knowledge", "suggestion", "template", "letterhead", "figma"];

/** Who changed which setting. The database gives only the places that this person runs. The newest first. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const { data, error, status } = await (await asPerson()).from("record_changes").select("id,at,person_id,scope_id,kind,record_id,before,after").in("kind", KINDS).order("id", { ascending: false }).limit(200);
  return error ? refused(error, status) : Response.json(data, { headers });
}
