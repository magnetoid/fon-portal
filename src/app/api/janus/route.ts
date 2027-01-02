import { isJanusAsk, janusRules, type JanusChange, type JanusTalk } from "@/data/janus";
import { isUuid } from "@/data/shared-work";
import { catchUp, forgetSession, janusLine, newPassId, newTurn, PASS_SECONDS, passHash, work } from "@/lib/janus";
import { oneTurn, stateOf, turnOf, turnsOf } from "@/lib/janus-read";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings, whoIs } from "@/lib/supabase";

/** The conversations of this person, or one of them with everything that was said. */
export async function GET(request: Request) {
  if (!settings()) return NO_DATABASE();
  const db = await asPerson(), talk = new URL(request.url).searchParams.get("talk");
  if (talk !== null) {
    if (!isUuid(talk)) return say("This conversation is no longer here.", 404);
    let found = await turnsOf(db, talk);
    if (found.error) return refused(found.error, found.status);
    if (!found.data.length) return say("This conversation is no longer here.", 404);
    const open = found.data.at(-1)!, line = janusLine();
    if (open.state === "running" && line) {
      const who = await whoIs(db);
      if (who.state === "in") { await catchUp(line, who.me, open.id, open.run_id); found = await turnsOf(db, talk); }
      if (found.error) return refused(found.error, found.status);
    }
    return Response.json(found.data!.map(turnOf), { headers });
  }
  const [state, talks] = await Promise.all([stateOf(db), db.from("janus_talks").select("id,title,at").order("at", { ascending: false }).returns<JanusTalk[]>()]);
  if ("error" in state) return refused(state.error, state.status);
  return talks.error ? refused(talks.error, talks.status) : Response.json({ state: state.state, talks: talks.data }, { headers });
}
/** A message. The answer comes line by line while Janus works, and it is saved even when nobody listens any more. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  const line = janusLine();
  if (!line) return say("Janus is not connected here yet.", 503);
  const a = await sentBy(request, 60_000);
  if (!isJanusAsk(a)) return say("Write a message of at most 8,000 characters.", 400);
  const db = await asPerson(), who = await whoIs(db);
  if (who.state !== "in") return who.state === "down" ? say("Sign-in does not answer right now.", 503) : say("Sign in first.", 401);
  const turn = newTurn(), passId = newPassId();
  const { data, error, status } = await db.rpc("janus_ask", { talk: a.talk, turn, message: a.text.trim(), hash: passHash(passId), seconds: PASS_SECONDS });
  if (error) return refused(error, status);
  const { session, changes } = data as { session: string | null; changes: { title: string; state: JanusChange["state"] }[] };
  const body = work(line, { turn, session, text: a.text.trim(), rules: janusRules(who.me, a.place, changes), passId, me: who.me }, async () => { const r = await oneTurn(db, turn); return r.data?.[0] ? turnOf(r.data[0]) : null; });
  // Without “no-transform” the server would hold the lines back to press them together.
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no" } });
}
export async function DELETE(request: Request) {
  if (!settings()) return NO_DATABASE();
  const talk = new URL(request.url).searchParams.get("talk");
  if (!isUuid(talk)) return say("This conversation is no longer here.", 404);
  const db = await asPerson(), who = await whoIs(db), { data, error, status } = await db.rpc("janus_forget", { talk });
  if (error) return refused(error, status);
  const line = janusLine();
  if (line && data && who.state === "in") await forgetSession(line, who.me, data as string);
  return Response.json({}, { headers });
}
