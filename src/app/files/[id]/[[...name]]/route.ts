import { Readable } from "node:stream";
import { isShown } from "@/data/files";
import { isUuid } from "@/data/shared-work";
import { readFile, sizeOf, uploads } from "@/lib/files";
import { refused, say } from "@/lib/session";

/** One uploaded file. The database is asked every time, so a right that ends closes the file at once. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, db = await uploads();
  if (db instanceof Response) return db;
  const no = () => say("This file is not here, or you do not have access to it.", 404);
  if (!isUuid(id)) return no();
  const { data, error, status } = await db.open(id);
  if (error) return refused(error, status);
  const { name, type, size } = data as { name: string; type: string; size: number };
  if ((await sizeOf(id)) !== size) { console.error(`The file ${id} is not in the folder.`); return say("The original of this file is missing. Tell an administrator.", 410); }
  const headers: Record<string, string> = {
    "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes", "Referrer-Policy": "no-referrer",
    "Content-Disposition": `${isShown(type) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
    // A sandbox would also switch off the PDF viewer of the browser.
    "Content-Security-Policy": type === "application/pdf" ? "frame-ancestors 'self'" : "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox",
  };
  // Players ask for parts, to jump inside a film.
  const part = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  let start = 0, end = size - 1;
  if (part && (part[1] || part[2])) {
    if (part[1]) { start = Number(part[1]); if (part[2]) end = Math.min(end, Number(part[2])); } else start = Math.max(0, size - Number(part[2]));
    if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  return new Response(Readable.toWeb(readFile(id, start, end)) as ReadableStream, { status: headers["Content-Range"] ? 206 : 200, headers });
}
