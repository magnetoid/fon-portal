import { isJanusSettings, type JanusSettings, type JanusUse } from "@/data/janus";
import { answers, janusLine } from "@/lib/janus";
import { stateOf } from "@/lib/janus-read";
import { todayAtFon } from "@/lib/outside";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings } from "@/lib/supabase";

/** Whether Janus is there, and what it used this month. People who do not run the company see only their own use. */
export async function GET() {
  if (!settings()) return NO_DATABASE();
  const db = await asPerson(), line = janusLine();
  const [state, use, there] = await Promise.all([stateOf(db), db.from("janus_usage").select("person_id,messages,tokens").eq("month", `${todayAtFon().slice(0, 7)}-01`).order("tokens", { ascending: false }).returns<{ person_id: string; messages: number; tokens: number }[]>(), line ? answers(line) : false]);
  if ("error" in state) return refused(state.error, state.status);
  if (use.error) return refused(use.error, use.status);
  return Response.json({ ...state.state, answers: there, use: use.data.map((u): JanusUse => ({ personId: u.person_id, messages: u.messages, tokens: u.tokens })) } satisfies JanusSettings, { headers });
}
export async function PUT(request: Request) {
  if (!settings()) return NO_DATABASE();
  const x = await sentBy(request, 500);
  if (!isJanusSettings(x)) return say("This is not complete.", 400);
  const { error, status } = await (await asPerson()).rpc("set_janus", { turn_on: x.on, most: x.monthTokens });
  return error ? refused(error, status) : GET();
}
