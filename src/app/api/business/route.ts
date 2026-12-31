import { businessId, isBusinessInput, whyNotSaved, type SavedBusiness } from "@/data/shared-business";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings, whoIs } from "@/lib/supabase";

/** Everything this person may see. The database leaves out what they may not, such as amounts and contracts. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const { data, error, status } = await (await asPerson()).rpc("my_business");
  return error ? refused(error, status) : Response.json(data, { headers });
}

/** Saves records that belong together, all or none. Answers with the version of each. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const sent: unknown = await request.json().catch(() => null);
  if (!Array.isArray(sent) || !sent.length || sent.length > 50 || !sent.every(isBusinessInput)) return say("This is not complete, or it is too long.", 400);
  const ids = sent.map((e) => businessId(e.kind, e.record.id as string));
  if (new Set(ids).size !== ids.length) return say("This is not complete, or it is too long.", 400);
  const client = await asPerson(), who = await whoIs(client);
  if (who.state === "down") return say("Sign-in does not answer right now.", 503);
  if (who.state !== "in") return say("Sign in first.", 401);
  const now = await client.rpc("my_business", { only_these: ids });
  if (now.error) return refused(now.error, now.status);
  const shown = new Map((now.data as SavedBusiness[]).map((x) => [x.id, x]));
  for (const [i, e] of sent.entries()) {
    // The database answers about versions and rights. Here only what a person builds on what they really saw.
    const old = shown.get(ids[i]);
    if (old ? old.version !== e.version || (old.record as { hidden?: string }).hidden !== e.record.hidden : e.version > 0) continue;
    const problem = whyNotSaved(e.kind, old?.record ?? null, e.record, who.me.id);
    if (problem) return say(problem, 422);
  }
  const { data, error, status } = await client.rpc("save_business", { entries: sent });
  return error ? refused(error, status) : Response.json({ versions: data }, { headers });
}
