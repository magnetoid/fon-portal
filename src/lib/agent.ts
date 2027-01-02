/** Lets an agent in with the key that somebody made for it. Everything it does goes through the same addresses as the screens, as that person. */
import { createClient } from "@supabase/supabase-js";
import { hashOf, isKey } from "./links";
import { asOutside } from "./outside";
import { forAgent, refused } from "./session";
import { agents, settings, type Me } from "./supabase";

export const KEY_START = "fon_";
export type Agent = { name: string; mayChange: boolean; me: Me };
/** The agent behind this request and a way to work as it, or the answer that says why not. */
export async function enter(request: Request): Promise<{ agent: Agent; as: <T>(run: () => Promise<T>) => Promise<T> } | Response> {
  const db = asOutside(), set = settings();
  if (!db || !set) return Response.json({ error: "Access for agents is not switched on here." }, { status: 503 });
  const sent = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "", key = sent.startsWith(KEY_START) ? sent.slice(KEY_START.length) : "";
  if (!isKey(key)) return Response.json({ error: "Send the key as “Authorization: Bearer …”. People make keys in Settings, AI & MCP." }, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  const hash = hashOf(key), found = await db.rpc("agent_enter", { hash });
  if (found.error) return refused(found.error, found.status);
  const agent = found.data as Agent;
  return { agent, as: workAs(hash, agent.me) };
}
/** Everything inside is done as this person, with the key or pass behind the hash. The database checks that hash with each request. */
export function workAs(hash: string, me: Me) {
  const set = settings()!, client = createClient(set.url, set.key, { global: { headers: { Authorization: `Bearer ${process.env.SUPABASE_OUTSIDE_KEY}`, "x-agent-key": hash } }, auth: { persistSession: false, autoRefreshToken: false } });
  agents.set(client, me);
  return <T,>(run: () => Promise<T>): Promise<T> => forAgent.run(client, run);
}
