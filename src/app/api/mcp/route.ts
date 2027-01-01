import { AGENT_RULES, AGENT_TOOLS } from "@/data/agents";
import { isRecord } from "@/data/shared-work";
import { enter } from "@/lib/agent";
import { runTool } from "@/lib/agent-tools";
import { PRIVATE as headers } from "@/lib/session";
import { sentBy } from "@/lib/site";

/** The Model Context Protocol over HTTP, without sessions: one question, one answer. */
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const PER_MINUTE = 120;
const counts = new Map<string, { from: number; n: number }>();
/** Stops an agent that runs in circles. */
function tooFast(who: string, now = Date.now()) {
  const c = counts.get(who);
  if (!c || now - c.from > 60_000) { if (counts.size > 1000) counts.clear(); counts.set(who, { from: now, n: 1 }); return false; }
  return ++c.n > PER_MINUTE;
}

export async function POST(request: Request) {
  // A web page in somebody's browser has no business here.
  if (request.headers.has("origin")) return Response.json({ error: "Agents call this address themselves, not from a web page." }, { status: 403, headers });
  const who = await enter(request);
  if (who instanceof Response) return who;
  const m = await sentBy(request, 400_000);
  const fail = (code: number, message: string, status = 200) => Response.json({ jsonrpc: "2.0", id: isRecord(m) ? m.id ?? null : null, error: { code, message } }, { status, headers });
  if (!isRecord(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(-32600, "This is not one JSON-RPC message, or it is too long.", 400);
  if (m.id === undefined) return new Response(null, { status: 202, headers });
  if (tooFast(`${who.agent.me.id} ${who.agent.name}`)) return fail(-32000, "That was a lot at once. Wait a minute.", 429);
  const done = (result: object) => Response.json({ jsonrpc: "2.0", id: m.id, result }, { headers });
  const p = isRecord(m.params) ? m.params : {};
  if (m.method === "initialize") return done({ protocolVersion: VERSIONS.includes(p.protocolVersion as string) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "fon-portal", title: "FoN Portal", version: "1.0.0" }, instructions: AGENT_RULES });
  if (m.method === "ping") return done({});
  if (m.method === "tools/list") return done({ tools: AGENT_TOOLS.filter((t) => who.agent.mayChange || !t.changes).map(({ changes, ...t }) => ({ ...t, annotations: { readOnlyHint: !changes, destructiveHint: false, openWorldHint: false } })) });
  if (m.method === "tools/call") {
    const name = p.name;
    if (!AGENT_TOOLS.some((t) => t.name === name)) return fail(-32602, "There is no such tool.");
    return done(await who.as(() => runTool(name as string, p.arguments, who.agent)));
  }
  return fail(-32601, "This server has only tools.");
}
/** There is no stream to open. */
export const GET = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
