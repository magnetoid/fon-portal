import { cookies } from "next/headers";
import { isRecord, isUuid } from "@/data/shared-work";
import { letIn } from "@/lib/agent-tools";
import { asPerson, forAgent, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { connect, settings, whoIs } from "@/lib/supabase";

/** The person lets in a change that Janus prepared, or not. It is saved in their name, and the history names Janus beside them. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  const x = await sentBy(request, 500);
  if (!isRecord(x) || !isUuid(x.id) || typeof x.yes !== "boolean") return say("This is not complete.", 400);
  const db = await asPerson(), who = await whoIs(db);
  if (who.state !== "in") return who.state === "down" ? say("Sign-in does not answer right now.", 503) : say("Sign in first.", 401);
  const decided = (new_state: string, why = "") => db.rpc("janus_decided", { proposal: x.id, new_state, why });
  if (!x.yes) { const { error, status } = await decided("dropped"); return error ? refused(error, status) : Response.json({ state: "dropped", problem: "" }, { headers }); }
  const taken = await db.rpc("janus_take", { proposal: x.id });
  if (taken.error) return refused(taken.error, taken.status);
  const { tool, args } = taken.data as { tool: string; args: Record<string, unknown> }, jar = await cookies();
  const withJanus = connect({ getAll: () => jar.getAll(), set: (n, v, o) => void jar.set(n, v, o) }, { "x-with-janus": "1" });
  const problem = await forAgent.run(withJanus, () => letIn(tool, args, { name: "Janus", mayChange: true, me: who.me })), state = problem ? "failed" : "applied";
  const { error, status } = await decided(state, problem);
  return error ? refused(error, status) : Response.json({ state, problem }, { headers });
}
