import { isGoogleKey, type ServiceConnection } from "@/data/connections";
import { canSeal, googleKey, GoogleProblem, noting, seal, testGoogle } from "@/lib/google";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings } from "@/lib/supabase";

type Row = { service: "google"; account: string; added_by: string | null; added_at: string; checked_at: string | null; ok_at: string | null; problem: string };
/** What the portal is connected to. Never a key. Empty for people who do not look after the settings. */
async function all() {
  const { data, error, status } = await (await asPerson()).from("service_connections").select("service,account,added_by,added_at,checked_at,ok_at,problem").returns<Row[]>();
  return error ? refused(error, status) : Response.json(data.map((c): ServiceConnection => ({ service: c.service, account: c.account, addedBy: c.added_by, addedAt: c.added_at, checkedAt: c.checked_at, okAt: c.ok_at, problem: c.problem })), { headers });
}
export const GET = async () => (settings() ? all() : NO_DATABASE());

/** A new key. It is tried first, so a key that does not work never replaces one that does. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  const db = await asPerson(), { data: may } = await db.from("scopes").select("id").eq("id", "company").maybeSingle();
  if (!may) return say("Only administrators and people with full access to the company can change connections.", 403);
  if (!canSeal()) return say("Keys cannot be kept safely here yet. SUPABASE_OUTSIDE_KEY is missing on the server.", 503);
  const key = await sentBy(request, 20_000);
  if (!isGoogleKey(key)) return say("This is not the key file of a Google service account. It is the JSON file that Google saves when you make a key.", 400);
  try { await testGoogle(key); } catch (e) { if (e instanceof GoogleProblem) return say(e.message, 422); throw e; }
  const { error, status } = await db.rpc("save_connection", { of_service: "google", new_account: key.client_email, new_sealed: seal(key) });
  return error ? refused(error, status) : all();
}
/** Asks the service now. */
export async function PUT() {
  if (!settings()) return NO_DATABASE();
  const db = await asPerson();
  await noting(db, async () => testGoogle(await googleKey(db)));
  return all();
}
export async function DELETE() {
  if (!settings()) return NO_DATABASE();
  const { error, status } = await (await asPerson()).rpc("remove_connection", { of_service: "google" });
  return error ? refused(error, status) : all();
}
