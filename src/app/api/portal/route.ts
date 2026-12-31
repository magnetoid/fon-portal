import { blocked, failed } from "@/lib/attempts";
import { asOutside, draftWords, drawPage, runAction, type Loaded } from "@/lib/outside";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { LATER, NO_DATABASE, sentBy } from "@/lib/site";
import { settings, whoIs } from "@/lib/supabase";

/** Who asks. Staff have their own way to look, so this answers only people outside. */
async function guest() {
  if (!settings()) return NO_DATABASE();
  const who = await whoIs(await asPerson()), db = asOutside();
  if (who.state === "down" || !db) return say("Your portal does not answer right now. Try again in a minute.", 503);
  return who.state === "guest" ? { id: who.id, db } : say("Sign in first.", 401);
}
const often = (key: string, most: number) => { if (blocked(key, most)) return true; failed(key); return false; };

/** What this person sees. `open` picks one of their places. */
export async function GET(request: Request) {
  const g = await guest();
  if (g instanceof Response) return g;
  const { data, error, status } = await g.db.rpc("outside_load", { guest: g.id });
  return error ? refused(error, status) : Response.json(drawPage(data as Loaded, new URL(request.url).searchParams.get("open") ?? ""), { headers });
}

/** One answer from this person, or a draft of an application. Answers with the page as it is now. */
export async function POST(request: Request) {
  const g = await guest();
  if (g instanceof Response) return g;
  const sent = (await sentBy(request, 200_000)) as { access?: unknown; do?: unknown; input?: unknown; draft?: unknown } | null;
  if (!sent || typeof sent !== "object") return say("This is not complete, or it is too long.", 400);
  if (sent.draft !== undefined) {
    const x = draftWords(sent.draft);
    if (!x) return say("This is not complete, or it is too long.", 400);
    if (often(`draft ${g.id}`, 600)) return LATER();
    const { error, status } = await g.db.rpc("outside_draft", { guest: g.id, vacancy: x.vacancy, words: x.words });
    return error ? refused(error, status) : Response.json({}, { headers });
  }
  if (typeof sent.access !== "string") return say("This is not complete, or it is too long.", 400);
  if (often(`portal ${g.id}`, 200)) return LATER();
  // Staff may save the same record in this very moment. Then the rule runs again on what is there now.
  for (let left = 3; ; left--) {
    const now = await g.db.rpc("outside_load", { guest: g.id });
    if (now.error) return refused(now.error, now.status);
    const entries = runAction(now.data as Loaded, sent.access, sent.do, sent.input);
    if (typeof entries === "string") return say(entries, 422);
    if (entries.length) {
      const { error, status } = await g.db.rpc("outside_save", { guest: g.id, access: sent.access, entries });
      if (error?.code === "PT409" && left > 1) continue;
      if (error) return refused(error, status);
    }
    const after = await g.db.rpc("outside_load", { guest: g.id });
    // It is saved. The page asks again by itself.
    return Response.json(after.error ? {} : drawPage(after.data as Loaded, sent.access), { headers });
  }
}
