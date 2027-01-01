import { countRows, isDecision, type ImportInput, type Imports, type PastImport, type WaitingImport } from "@/data/imports";
import { isUuid } from "@/data/shared-work";
import { checkRows, ImportProblem, readWorld, seenOf, toSave } from "@/lib/imports";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings, whoIs } from "@/lib/supabase";

type Row = { id: string; kind: WaitingImport["kind"]; scope_id: string; source: string; agent: string; rows: ImportInput["rows"]; made_at: string; decided_at: string | null; approved: boolean | null; counts: PastImport["counts"] };
const inputOf = (i: Row): ImportInput => ({ kind: i.kind, scope: i.scope_id, source: i.source, rows: i.rows });
const sorry = (e: unknown) => { if (e instanceof ImportProblem) return say(e.message, e.status); throw e; };

/** The lists that wait for this person, compared with the portal as it is now, and the last ones they decided. */
export async function GET(request: Request) {
  if (!settings()) return NO_DATABASE();
  const db = await asPerson();
  if (new URL(request.url).searchParams.has("count")) {
    const { count, error, status } = await db.from("imports").select("id", { count: "exact", head: true }).is("decided_at", null);
    return error ? refused(error, status) : Response.json({ waiting: count ?? 0 }, { headers });
  }
  const [open, past] = await Promise.all([
    db.from("imports").select("id,kind,scope_id,source,agent,rows,made_at").is("decided_at", null).order("made_at").returns<Row[]>(),
    db.from("imports").select("id,kind,scope_id,source,agent,decided_at,approved,counts").not("decided_at", "is", null).order("decided_at", { ascending: false }).limit(20).returns<Row[]>(),
  ]);
  if (open.error) return refused(open.error, open.status);
  if (past.error) return refused(past.error, past.status);
  try {
    const world = open.data.length ? await readWorld() : null;
    const waiting = await Promise.all(open.data.map(async (i): Promise<WaitingImport> => {
      const rows = await checkRows(inputOf(i), world!);
      return { id: i.id, kind: i.kind, scope: i.scope_id, source: i.source, agent: i.agent, madeAt: i.made_at, rows, seen: seenOf(rows) };
    }));
    const all: Imports = { waiting, past: past.data.map((i) => ({ id: i.id, kind: i.kind, scope: i.scope_id, source: i.source, agent: i.agent, decidedAt: i.decided_at!, approved: !!i.approved, counts: i.counts })) };
    return Response.json(all, { headers });
  } catch (e) { return sorry(e); }
}
/** Lets a list in, without the rows that the person left out. Only what they saw: when something changed since, they look again. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  const d = await sentBy(request, 100_000);
  if (!isDecision(d) || !isUuid(d.id)) return say("This is not complete.", 400);
  const db = await asPerson(), who = await whoIs(db);
  if (who.state !== "in") return who.state === "down" ? say("Sign-in does not answer right now.", 503) : say("Sign in first.", 401);
  const { data, error, status } = await db.from("imports").select("id,kind,scope_id,source,agent,rows,made_at").eq("id", d.id).is("decided_at", null).returns<Row[]>();
  if (error) return refused(error, status);
  if (!data[0]) return say("This list is no longer here. The agent may have sent a newer one.", 404);
  try {
    const input = inputOf(data[0]), world = await readWorld(), all = await checkRows(input, world);
    if (seenOf(all) !== d.seen) return say("Something changed since you looked. Look at the rows again.", 409);
    const rows = all.filter((r) => r.state === "same" || !d.skip.includes(r.key)), n = countRows(rows), counts = { added: n.new, changed: n.changed, same: n.same, left: all.length - n.new - n.changed - n.same };
    if (!n.new && !n.changed) return say("Nothing is left to add. Decline the list instead.", 422);
    const saved = await db.rpc("approve_import", { target: d.id, ...toSave(input, rows, world, who.me.id, new Date().toISOString()), new_counts: counts });
    return saved.error ? refused(saved.error, saved.status) : Response.json(counts, { headers });
  } catch (e) { return sorry(e); }
}
export async function DELETE(request: Request) {
  if (!settings()) return NO_DATABASE();
  const id = new URL(request.url).searchParams.get("id");
  if (!isUuid(id)) return say("This is not complete.", 400);
  const { error, status } = await (await asPerson()).rpc("decline_import", { target: id });
  return error ? refused(error, status) : Response.json({}, { headers });
}
