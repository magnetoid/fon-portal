import { isPersonCard } from "@/data/shared-people";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

/** The cards of the people here, with only the contact details that they share. */
export async function GET() {
  if (!settings()) return say("There is no database here.", 404);
  const { data, error, status } = await (await asPerson()).rpc("my_profiles");
  return error ? refused(error, status) : Response.json(data, { headers });
}

/** Saves one card. Answers with its version, which can be 0 for somebody who never changed theirs. */
export async function PUT(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const card: unknown = await request.json().catch(() => null);
  if (!isPersonCard(card)) return say("This card is not complete, or it is too long.", 400);
  const { data, error, status } = await (await asPerson()).rpc("save_profile", { record: card.record, seen_version: card.version });
  return error ? refused(error, status) : Response.json({ versions: { [card.record.id]: data } }, { headers });
}
