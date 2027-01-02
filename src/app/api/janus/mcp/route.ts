import { JANUS_TOOLS } from "@/data/janus";
import { isRecord } from "@/data/shared-work";
import { workAs } from "@/lib/agent";
import { runTool } from "@/lib/agent-tools";
import { janusLine, passHash, readPass, sawFor } from "@/lib/janus";
import { asOutside } from "@/lib/outside";
import { PRIVATE as headers } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import type { Me } from "@/lib/supabase";

/** Where Janus reads the portal while it answers somebody. Only with the pass of that message, and only until the answer is there. */
export async function POST(request: Request) {
  const line = janusLine(), db = asOutside();
  if (!line || !db) return NO_DATABASE();
  if (request.headers.has("origin")) return Response.json({ error: "Only Janus calls this address." }, { status: 403, headers });
  const m = await sentBy(request, 400_000);
  const fail = (code: number, message: string, status = 200) => Response.json({ jsonrpc: "2.0", id: isRecord(m) ? m.id ?? null : null, error: { code, message } }, { status, headers });
  if (!isRecord(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return fail(-32600, "This is not one JSON-RPC message, or it is too long.", 400);
  if (m.id === undefined) return new Response(null, { status: 202, headers });
  const done = (result: object) => Response.json({ jsonrpc: "2.0", id: m.id, result }, { headers });
  const p = isRecord(m.params) ? m.params : {};
  // Janus reads the list when it starts, before anybody asks. It says nothing that is not in the code of the portal.
  if (m.method === "initialize") return done({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fon-portal", title: "FoN Portal", version: "1.0.0" } });
  if (m.method === "ping") return done({});
  if (m.method === "tools/list") return done({ tools: JANUS_TOOLS.map(({ changes: _changes, ...t }) => t) });
  if (m.method !== "tools/call") return fail(-32601, "This server has only tools.");

  const pass = readPass(line, /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? "");
  const no = () => Response.json({ error: "This pass does not work. It ended or was stopped." }, { status: 401, headers });
  if (!pass) return no();
  const hash = passHash(pass.id), found = await db.rpc("janus_enter", { hash });
  const who = found.data as { turn: string; me: Me } | null;
  if (found.error || !who || who.me.id !== pass.person) return found.error && !/^PT4/.test(found.error.code) ? fail(-32000, "The portal does not answer right now.", 503) : no();
  const name = p.name;
  if (!JANUS_TOOLS.some((t) => t.name === name)) return fail(-32602, "There is no such tool.");
  return done(await workAs(hash, who.me)(() => runTool(name as string, p.arguments, { name: "Janus", mayChange: false, me: who.me }, {
    saw: (s) => sawFor(who.turn, s),
    propose: async ({ tool, args, preview }) => {
      const { error } = await db.rpc("janus_propose", { hash, tool_name: tool, tool_args: args, shown: preview });
      if (error) throw new Error(error.code);
    },
  })));
}
export const GET = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
