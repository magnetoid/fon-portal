import { fileId, kindOfFile, type PackItem } from "@/data/package";
import { folder } from "@/lib/files";
import { openLink } from "@/lib/links-server";
import { pageOf, sendPackage, type Known } from "@/lib/package";
import { refused, say } from "@/lib/session";

/** All originals of a shared link, or an issued guide with its files, in one package. Like every single file, only while the link is open and lets people download. */
export async function GET(request: Request, { params }: { params: Promise<{ tag: string }> }) {
  const link = folder() ? await openLink((await params).tag) : null;
  if (link instanceof Response) return link;
  if (!link || (link.page?.kind !== "share" && link.page?.kind !== "guide")) return say("This link is not open any more.", 404);
  const guide = link.page.kind === "guide" ? link.page.view : null, title = guide ? `${guide.title} ${guide.n}` : link.page.view.title, known: Known = {};
  const files: PackItem[] = guide ? guide.files.map((f) => ({ name: f.name, n: f.n, filename: f.filename, link: f.link, kind: kindOfFile(f), ...(f.why ? { why: f.why } : {}) })) : link.page.kind === "share" ? link.page.view.files : [];
  const ids = [...new Set(files.map((f) => fileId(f.link)).filter(Boolean))];
  if (guide ? !guide.download : !files.some((f) => f.link)) return say("This link shows small pictures only. Ask FoN for the originals.", 403);
  for (let i = 0; i < ids.length; i += 10) for (const [id, x] of await Promise.all(ids.slice(i, i + 10).map(async (id) => [id, await link.db.rpc("outside_link_file", { hash: link.hash, file: id })] as const))) {
    if (!x.error) known[id] = x.data as Known[string]; else if (x.error.code !== "PT404") return refused(x.error, x.status);
  }
  return sendPackage(request, title, files, known, guide ? pageOf(guide, guide.episode) : undefined);
}
