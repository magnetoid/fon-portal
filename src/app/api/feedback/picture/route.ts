import { MAX_PICTURE } from "@/data/shared-feedback";
import { isUuid } from "@/data/shared-work";
import { asPerson, PRIVATE, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

const idOf = (request: Request) => new URL(request.url).searchParams.get("id");

export async function GET(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const id = idOf(request);
  if (!isUuid(id)) return say("There is no picture.", 404);
  const { data, error } = await (await asPerson()).from("feedback").select("picture").eq("id", id).maybeSingle<{ picture: string | null }>();
  if (error) return say("The database does not answer right now.", 503);
  if (!data?.picture) return say("There is no picture.", 404);
  // The database writes bytes as \x and two characters for each.
  return new Response(new Uint8Array(Buffer.from(data.picture.slice(2), "hex")), { headers: { ...PRIVATE, "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline; filename=feedback.jpg" } });
}

/** Adds the picture to a report of your own. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const id = idOf(request);
  if (!isUuid(id)) return say("This feedback does not exist.", 400);
  if (Number(request.headers.get("content-length")) > MAX_PICTURE) return say("The picture is too large.", 413);
  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length > MAX_PICTURE) return say("The picture is too large.", 413);
  if (bytes.length < 4 || bytes.readUIntBE(0, 3) !== 0xffd8ff) return say("This is not a picture the portal can keep.", 400);
  const { error, status } = await (await asPerson()).rpc("add_feedback_picture", { feedback_id: id, picture_base64: bytes.toString("base64") });
  return error ? refused(error, status) : Response.json({}, { headers: PRIVATE });
}
