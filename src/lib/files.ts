/** The private folder with uploaded files. Only the server of the portal reads it, and only after the database said yes. */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { isUuid } from "@/data/shared-work";
import { asOutside, drawPage, type Loaded } from "./outside";
import { asPerson, say } from "./session";
import { settings, whoIs } from "./supabase";

/** Null where files are not switched on. */
export const folder = () => process.env.FILES_DIR || null;
const pathOf = (id: string) => { if (!isUuid(id) || !folder()) throw new Error("Not a file"); return join(folder()!, id.toLowerCase()); };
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

type Told = { data: unknown; error: { code: string; message: string } | null; status: number };
export type Uploads = { who: string; start(name: string, size: number): PromiseLike<Told>; coming(file: string): PromiseLike<Told>; finish(file: string, kind: string, hash: string): PromiseLike<Told>; open(file: string): Promise<Told> };
const NOT_HERE: Told = { data: null, error: { code: "PT404", message: "This file is not here, or you do not have access to it." }, status: 404 };

/** The database functions for whoever asks: staff as themselves, and somebody outside through the server. */
export async function uploads(): Promise<Uploads | Response> {
  if (!settings()) return say("Uploading works where people sign in. Here, paste a link instead.", 404);
  if (!folder()) return say("Uploading is not switched on here yet. Paste a link instead.", 503);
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
