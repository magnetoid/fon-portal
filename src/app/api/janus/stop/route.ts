import { isRecord, isUuid } from "@/data/shared-work";
import { janusLine, JanusProblem, stopRun } from "@/lib/janus";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings, whoIs } from "@/lib/supabase";

/** Stops the answer that is being made in a conversation. */
export async function POST(request: Request) {
  const line = janusLine(), x = await sentBy(request, 500);
  if (!settings() || !line) return NO_DATABASE();
  if (!isRecord(x) || !isUuid(x.talk)) return say("This is not complete.", 400);
  const db = await asPerson(), who = await whoIs(db);
  if (who.state !== "in") return say("Sign in first.", 401);
  const { data, error, status } = await db.from("janus_turns").select("run_id").eq("talk_id", x.talk).eq("state", "running").returns<{ run_id: string | null }[]>();
  if (error) return refused(error, status);
  if (!data[0]) return Response.json({}, { headers });
  if (!data[0].run_id) return say("Janus is just starting. Try again in a moment.", 409);
  try { await stopRun(line, who.me, data[0].run_id); return Response.json({}, { headers }); } catch (e) { return say(e instanceof JanusProblem && e.message ? e.message : "This could not be stopped.", 503); }
}
