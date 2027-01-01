/** Answers with the list of a package, or with the package. Who may have which file was decided before, by the database. */
import { Readable } from "node:stream";
import { contentsCsv, fileId, isKind, planOf, planProblem, type Info, type PackItem, type Plan } from "@/data/package";
import { readFile, sizeOf } from "./files";
import { PRIVATE, say } from "./session";
import { zip, zipSize, type Entry } from "./zip";

export type Known = Record<string, { name: string; type: string; size: number }>;
const text = (path: string, content: string): Entry => { const b = Buffer.from(content, "utf8"); return { path, size: b.length, open: async function* () { yield b; } }; };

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
