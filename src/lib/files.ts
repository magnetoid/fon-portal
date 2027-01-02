/** The private folder with uploaded files. Only the server of the portal reads it, and only after the database said yes. */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { isShown, LINK_HEADER, readCvTicket } from "@/data/files";
import { isUuid } from "@/data/shared-work";
import { hashOf as secretHash, isKey, NOT_OPEN } from "./links";
import { asOutside, drawPage, type Loaded } from "./outside";
import { asPerson, say } from "./session";
import { settings, whoIs } from "./supabase";

/** Null where files are not switched on. */
export const folder = () => process.env.FILES_DIR || null;
export const pathOf = (id: string) => { if (!isUuid(id) || !folder()) throw new Error("Not a file"); return join(folder()!, id.toLowerCase()); };
export const sizeOf = async (id: string) => (await stat(pathOf(id)).catch(() => null))?.size ?? 0;
export const removeFile = (id: string) => rm(pathOf(id), { force: true });

/** Never leaves a hole, and the same piece twice changes nothing. Answers with how much is there. */
export async function addPiece(id: string, at: number, bytes: Uint8Array): Promise<number | null> {
  await mkdir(folder()!, { recursive: true, mode: 0o700 });
  const file = await open(pathOf(id), at ? "r+" : "a+", 0o600).catch(() => null);
  if (!file) return null;
  await file.close();
  if ((await sizeOf(id)) < at) return null;
  const to = await open(pathOf(id), "r+");
  try { await to.write(bytes, 0, bytes.length, at); await to.datasync(); } finally { await to.close(); }
  return sizeOf(id);
}
export async function headOf(id: string): Promise<Uint8Array> {
  const file = await open(pathOf(id), "r");
  try { const { buffer, bytesRead } = await file.read(Buffer.alloc(4096), 0, 4096, 0); return buffer.subarray(0, bytesRead); } finally { await file.close(); }
}
export async function hashOf(id: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const part of createReadStream(pathOf(id))) hash.update(part as Buffer);
  return hash.digest("hex");
}
export const readFile = (id: string, start: number, end: number) => createReadStream(pathOf(id), { start, end });

/** The whole file, or the part that a player asks for. Call it only after the database said yes. */
export async function sendFile(request: Request, id: string, { name, type, size }: { name: string; type: string; size: number }): Promise<Response> {
  if ((await sizeOf(id)) !== size) { console.error(`The file ${id} is not in the folder.`); return say("The original of this file is missing. Tell an administrator.", 410); }
  const headers: Record<string, string> = {
    "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes", "Referrer-Policy": "no-referrer",
    "Content-Disposition": `${isShown(type) && !new URL(request.url).searchParams.has("save") ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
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

type Told = { data: unknown; error: { code: string; message: string } | null; status: number };
export type Uploads = { who: string; /** From a job page, by somebody without an account. */ cv?: true; start(name: string, size: number): PromiseLike<Told>; coming(file: string): PromiseLike<Told>; finish(file: string, kind: string, hash: string): PromiseLike<Told>; open(file: string): Promise<Told> };
const NOT_HERE: Told = { data: null, error: { code: "PT404", message: "This file is not here, or you do not have access to it." }, status: 404 };

/** The database functions for whoever asks: staff as themselves, and somebody outside through the server. Whoever has the link of a request can only add files to it. */
export async function uploads(request?: Request): Promise<Uploads | Response> {
  if (!settings()) return say("Uploading works where people sign in. Here, paste a link instead.", 404);
  if (!folder()) return say("Uploading is not switched on here yet. Paste a link instead.", 503);
  const key = request?.headers.get(LINK_HEADER);
  if (key) {
    const link = asOutside(), cv = readCvTicket(key);
    if (cv && link) {
      const hash = secretHash(cv.key);
      return {
        who: hash, cv: true, start: (name, size) => link.rpc("cv_start", { hash, job: cv.job, name, size }), coming: (file) => link.rpc("cv_coming", { hash, file }),
        finish: (file, kind, hash256) => link.rpc("cv_finish", { hash, file, kind, hash256 }), open: async () => NOT_HERE,
      };
    }
    if (!isKey(key) || !link) return say(NOT_OPEN, 404);
    const hash = secretHash(key);
    return {
      who: hash, start: (name, size) => link.rpc("outside_link_start", { hash, name, size }), coming: (file) => link.rpc("outside_link_coming", { hash, file }),
      finish: (file, kind, hash256) => link.rpc("outside_link_finish", { hash, file, kind, hash256 }), open: async () => NOT_HERE,
    };
  }
  const client = await asPerson(), who = await whoIs(client), db = asOutside();
  if (who.state === "in") return {
    who: who.me.id, start: (name, size) => client.rpc("start_file", { name, size }), coming: (file) => client.rpc("coming_file", { file }),
    finish: (file, kind, hash) => client.rpc("finish_file", { file, kind, hash }), open: async (file) => client.rpc("open_file", { file }),
  };
  if (who.state === "down" || (who.state === "guest" && !db)) return say("Sign-in does not answer right now. Try again in a minute.", 503);
  if (who.state !== "guest") return say("Sign in first.", 401);
  const guest = who.id;
  return {
    who: guest, start: (name, size) => db!.rpc("outside_start_file", { guest, name, size }), coming: (file) => db!.rpc("outside_coming_file", { guest, file }),
    finish: (file, kind, hash) => db!.rpc("outside_finish_file", { guest, file, kind, hash }),
    open: async (file) => {
      const found = await db!.rpc("outside_open_file", { guest, file });
      if (found.error || (found.data as { own: boolean }).own) return found;
      // The database knows whole records. Only what the portal of this person shows may be opened.
      const all = await db!.rpc("outside_load", { guest });
      if (all.error) return all;
      const l = all.data as Loaded;
      return drawPage(l, "").places.some((p) => p.state === "active" && JSON.stringify(drawPage(l, p.id).view).includes(`/files/${file}`)) ? found : NOT_HERE;
    },
  };
}
