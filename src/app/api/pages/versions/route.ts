import { isRecordId } from "@/data/shared-pages";
import { isRecord } from "@/data/shared-work";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

const isLine = (x: unknown) => Number.isSafeInteger(x) && (x as number) > 0;

/** The earlier versions of a page, or what one of them says. */
export async function GET(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const query = new URL(request.url).searchParams, on_page = query.get("id"), line = query.get("line");
  if (!isRecordId(on_page) || (line !== null && !isLine(Number(line)))) return say("This version does not exist.", 400);
  const client = await asPerson();
  const { data, error, status } = line === null ? await client.rpc("page_versions", { on_page }) : await client.rpc("read_page_version", { on_page, line: Number(line) });
  return error ? refused(error, status) : Response.json(data, { headers });
}

/** Brings one back. */
export async function POST(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const x: unknown = await request.json().catch(() => null);
  if (!isRecord(x) || !isRecordId(x.id) || !isLine(x.line) || !isLine(x.version)) return say("This is not complete.", 400);
  const { data, error, status } = await (await asPerson()).rpc("restore_page", { on_page: x.id, line: x.line, seen_version: x.version });
  return error ? refused(error, status) : Response.json({ version: data }, { headers });
}
