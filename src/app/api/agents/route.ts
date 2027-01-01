import { randomBytes } from "node:crypto";
import { isKeyId, isKeyInput, type AgentKey } from "@/data/agents";
import { KEY_START } from "@/lib/agent";
import { hashOf } from "@/lib/links";
import { asOutside } from "@/lib/outside";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE } from "@/lib/site";
import { settings } from "@/lib/supabase";

type Row = { id: string; person_id: string; name: string; may_change: boolean; until: string; made_at: string; used_at: string | null; ended_at: string | null };

/** The keys this person made, and for administrators everybody's. Never the key itself. */
export async function GET() {
  if (!settings()) return NO_DATABASE();
  const { data, error, status } = await (await asPerson()).from("agent_keys").select("id,person_id,name,may_change,until,made_at,used_at,ended_at").order("made_at", { ascending: false }).limit(200).returns<Row[]>();
  if (error) return refused(error, status);
  return Response.json(data.map((k): AgentKey => ({ id: k.id, owner: k.person_id, name: k.name, mayChange: k.may_change, until: k.until, madeAt: k.made_at, usedAt: k.used_at, endedAt: k.ended_at })), { headers });
}
/** A new key. It shows once, and the database keeps only its hash. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  if (!asOutside()) return say("Access for agents is not switched on here yet.", 503);
  const k: unknown = await request.json().catch(() => null);
  if (!isKeyInput(k)) return say("Enter a name for the agent.", 400);
  const key = randomBytes(32).toString("base64url");
  const { error, status } = await (await asPerson()).rpc("make_agent_key", { key_name: k.name.trim(), changes: k.mayChange, days: k.days, hash: hashOf(key) });
  return error ? refused(error, status) : Response.json({ key: KEY_START + key }, { headers });
}
export async function DELETE(request: Request) {
  if (!settings()) return NO_DATABASE();
  const id = new URL(request.url).searchParams.get("id");
  if (!isKeyId(id)) return say("This is not complete.", 400);
  const { error, status } = await (await asPerson()).rpc("stop_agent_key", { target: id });
  return error ? refused(error, status) : Response.json({}, { headers });
}
