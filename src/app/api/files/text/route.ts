import { after } from "next/server";
import { excerpt, hrefOf, type FileHit, type ReadState } from "@/data/file-search";
import { isUuid } from "@/data/shared-work";
import { readWaiting } from "@/lib/file-reader";
import { asPerson, PRIVATE as headers, refused, say } from "@/lib/session";
import { settings } from "@/lib/supabase";

/** Searches inside the files this person may open, or says whether one file can be searched. The words are in the body, so that no log keeps them. */
export async function POST(request: Request) {
  if (!settings()) return say("There is no database here.", 404);
  const sent = (await request.json().catch(() => null)) as { find?: unknown; file?: unknown; again?: unknown } | null, client = await asPerson();
  if (isUuid(sent?.file)) {
    const { data, error, status } = await client.rpc("file_text_state", { file: sent.file, again: sent.again === true });
    if (error) return refused(error, status);
    if (data === "reading") after(readWaiting);
    return Response.json({ state: data }, { headers });
  }
  const find = sent?.find;
  if (typeof find !== "string" || find.length > 200) return say("This is not complete.", 400);
  const { data, error, status } = await client.rpc("search_files", { looking_for: find });
  if (error) return refused(error, status);
  after(readWaiting);
  const hits = (data as { id: string; name: string; type: string; state: ReadState; label: string | null; text: string | null }[]).map((f): FileHit => ({
    id: f.id, name: f.name, state: f.state, label: f.label ?? "", href: hrefOf(f.id, f.name, f.type, f.label ?? ""), ...(f.text ? excerpt(f.text, find) : { before: "", hit: "", after: "" }),
  }));
  return Response.json(hits, { headers });
}
