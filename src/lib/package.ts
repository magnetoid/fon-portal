/** Answers with the list of a package, or with the package. Who may have which file was decided before, by the database. */
import { Readable } from "node:stream";
import { guideFile, type Guide } from "@/data/creative";
import { contentsCsv, fileId, isKind, planOf, planProblem, type Info, type PackItem, type Plan } from "@/data/package";
import { readFile, sizeOf } from "./files";
import { PRIVATE, say } from "./session";
import { zip, zipSize, type Entry } from "./zip";

export type Known = Record<string, { name: string; type: string; size: number }>;
const text = (path: string, content: string): Entry => { const b = Buffer.from(content, "utf8"); return { path, size: b.length, open: async function* () { yield b; } }; };

type GuidePage = Pick<Guide, "title" | "n" | "at" | "blocks" | "print" | "files">;
/** The guide as a page next to its files. A picture that is not in the package is not in the page either. */
export function pageOf(g: GuidePage, episode: string) {
  return (p: Plan) => {
    const at = new Map(p.files.map((f) => [f.id, f])), link = (x: string) => at.get(fileId(x))?.path.split("/").map(encodeURIComponent).join("/") ?? "";
    return { path: "Guide.html", content: guideFile({ ...g, files: g.files.map((f) => ({ ...f, link: link(f.link), preview: /^image\/(jpeg|png|gif|webp|avif)$/.test(at.get(fileId(f.link))?.type ?? "") ? link(f.link) : "" })) }, episode) };
  };
}

/** `page` is a document that belongs to the files, such as the guide. It gets the plan, so its links lead into the package. */
export async function sendPackage(request: Request, title: string, items: PackItem[], known: Known, page?: (p: Plan) => { path: string; content: string }): Promise<Response> {
  const query = new URL(request.url).searchParams, kinds = (query.get("kinds") ?? "").split(",").filter(isKind);
  const infos = new Map<string, Info>();
  for (const id of new Set(items.map((x) => fileId(x.link)).filter((x) => Object.hasOwn(known, x)))) infos.set(id, { ...known[id], here: await sizeOf(id) });
  const plan = planOf(items, infos, kinds), problem = planProblem(plan);
  if (query.has("list")) return Response.json({ files: plan.files.map(({ id: _, ...f }) => f), left: plan.left, bytes: plan.bytes, problem }, { headers: PRIVATE });
  if (problem) return say(problem, 422);
  const first = page?.(plan);
  if (!plan.files.length && !first) return say("None of these files can go into a package. Look at the list.", 422);
  const all: Entry[] = [...(first ? [text(first.path, first.content)] : []), text("Contents.csv", contentsCsv(plan)), ...plan.files.map((f) => ({ path: f.path, size: f.size, open: () => readFile(f.id, 0, Math.max(0, f.size - 1)) }))];
  return new Response(Readable.toWeb(Readable.from(zip(all), { objectMode: false })) as ReadableStream, { headers: {
    ...PRIVATE, "Content-Type": "application/zip", "Content-Length": String(zipSize(all)), "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").slice(0, 120)}.zip`).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
  } });
}
