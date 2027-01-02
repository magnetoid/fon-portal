import { isChoice, isPeriod, isTerms, REASONS, type PersonalState } from "@/data/personal";
import { isRecord, isUuid } from "@/data/shared-work";
import { folder, removeFile } from "@/lib/files";
import { forgetSession, janusLine } from "@/lib/janus";
import { todayAtFon } from "@/lib/outside";
import { keepLogs, sendExport, type Exported } from "@/lib/personal";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { NO_DATABASE, sentBy } from "@/lib/site";
import { settings, whoIs } from "@/lib/supabase";

const INCOMPLETE = () => say("This is not complete.", 400);
type Log = { key: string };
/** What was deleted is gone already. A failure here must not look as if it was not, and the next visit to the page tries again. */
const tryLogs = (logs: Log[]) => keepLogs(logs).catch((e) => console.error("The list of deletions could not be written beside the files", e instanceof Error ? e.message : ""));

/** The periods, what is older, and what was deleted before. ?brief only says how much is older. */
export async function GET(request: Request) {
  if (!settings()) return NO_DATABASE();
  const brief = new URL(request.url).searchParams.has("brief"), { data, error, status } = await (await asPerson()).rpc("personal_state", { brief });
  if (error) return refused(error, status);
  if (brief) return Response.json(data, { headers });
  const { logs, ...state } = data as PersonalState & { logs: Log[] };
  await tryLogs(logs);
  return Response.json(state satisfies PersonalState, { headers });
}
/** Names and addresses come in the body, because addresses of pages end up in logs. */
export async function POST(request: Request) {
  if (!settings()) return NO_DATABASE();
  const x = await sentBy(request, 2_000_000);
  if (!isRecord(x)) return INCOMPLETE();
  const db = await asPerson();
  if (x.do === "people") {
    if (typeof x.words !== "string") return INCOMPLETE();
    const { data, error, status } = await db.rpc("personal_people", { words: x.words });
    return error ? refused(error, status) : Response.json(data, { headers });
  }
  const { terms } = x;
  if (!isTerms(terms)) return INCOMPLETE();
  if (x.do === "find") {
    const { data, error, status } = await db.rpc("personal_find", { terms });
    return error ? refused(error, status) : Response.json(data, { headers });
  }
  if (!isChoice(x.rows)) return INCOMPLETE();
  const chosen = x.rows.map(({ place, id }) => ({ place, id }));
  if (x.do === "download") {
    const { data, error, status } = await db.rpc("personal_export", { terms, chosen });
    return error ? refused(error, status) : sendExport(data as Exported, todayAtFon());
  }
  if (x.do !== "erase" || typeof x.seen !== "string" || !REASONS.some((r) => r.id === x.reason)) return INCOMPLETE();
  const { data, error, status } = await db.rpc("personal_erase", { terms, chosen, seen: x.seen, reason: x.reason });
  if (error) return refused(error, status);
  const made = data as { number: number; files: string[]; sessions: { person: string; session: string }[]; log: Log };
  await tryLogs([made.log]);
  // The nightly copy of the files tries again with whatever stays here.
  if (folder()) await Promise.all(made.files.map((id) => removeFile(id).catch(() => console.error(`The file ${id} could not be removed.`))));
  const line = janusLine(), who = made.sessions.length && line ? await whoIs(db) : null;
  if (line && who?.state === "in") for (const s of made.sessions) if (isUuid(s.person)) await forgetSession(line, { ...who.me, id: s.person }, s.session);
  return Response.json({ number: made.number }, { headers });
}
export async function PUT(request: Request) {
  if (!settings()) return NO_DATABASE();
  const x = await sentBy(request, 500);
  if (!isPeriod(x)) return INCOMPLETE();
  const { error, status } = await (await asPerson()).rpc("set_retention", { part: x.category, new_months: x.months, new_owner: x.ownerId });
  return error ? refused(error, status) : Response.json({}, { headers });
}
