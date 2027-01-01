import { fileId } from "@/data/package";
import { folder } from "@/lib/files";
import { openLink } from "@/lib/links-server";
import { sendPackage, type Known } from "@/lib/package";
import { refused, say } from "@/lib/session";

/** All originals of a shared link in one package. Like every single file, only while the link is open and lets people download. */
export async function GET(request: Request, { params }: { params: Promise<{ tag: string }> }) {
  const link = folder() ? await openLink((await params).tag) : null;
  if (link instanceof Response) return link;
  if (!link || link.page?.kind !== "share") return say("This link is not open any more.", 404);
  const { files, title } = link.page.view, known: Known = {}, ids = [...new Set(files.map((f) => fileId(f.link)).filter(Boolean))];
  if (!files.some((f) => f.link)) return say("This link shows small pictures only. Ask FoN for the originals.", 403);
  for (let i = 0; i < ids.length; i += 10) for (const [id, x] of await Promise.all(ids.slice(i, i + 10).map(async (id) => [id, await link.db.rpc("outside_link_file", { hash: link.hash, file: id })] as const))) {
    if (!x.error) known[id] = x.data as Known[string]; else if (x.error.code !== "PT404") return refused(x.error, x.status);
  }
  return sendPackage(request, title, files, known);
}
