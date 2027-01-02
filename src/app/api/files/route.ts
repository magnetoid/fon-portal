import { createHash } from "node:crypto";
import { after } from "next/server";
import { PIECE, typeOf, whyNotCv, whyNotSent } from "@/data/files";
import { isUuid } from "@/data/shared-work";
import { blocked, failed } from "@/lib/attempts";
import { readWaiting } from "@/lib/file-reader";
import { addPiece, hashOf, headOf, removeFile, sizeOf, uploads } from "@/lib/files";
import { PRIVATE as headers, refused, say } from "@/lib/session";
import { LATER, sentBy, tooMany } from "@/lib/site";

const NONE = () => say("This upload does not exist.", 404);

/** How much of an unfinished upload is here, so that it can go on from there. */
export async function GET(request: Request) {
  const db = await uploads(request), id = new URL(request.url).searchParams.get("id");
  if (db instanceof Response) return db;
  if (!isUuid(id)) return NONE();
  const { error, status } = await db.coming(id);
  return error ? refused(error, status) : Response.json({ have: await sizeOf(id) }, { headers });
}

/** Starts an upload with a name and a size, or finishes one when everything is here. */
export async function POST(request: Request) {
  const db = await uploads(request);
  if (db instanceof Response) return db;
  const sent = (await sentBy(request, 2000)) as { id?: unknown; name?: unknown; size?: unknown } | null;
  if (isUuid(sent?.id)) {
    const id = sent.id, now = await db.coming(id);
    if (now.error) return refused(now.error, now.status);
    const { name, size } = now.data as { name: string; size: number };
    if ((await sizeOf(id)) !== size) return say("Not everything has arrived yet.", 409);
    const type = typeOf(name, await headOf(id));
    if (!type) return say("The content of this file does not fit its name. Export it again, or paste a link.", 422);
    const { error, status } = await db.finish(id, type, await hashOf(id));
    if (error) return refused(error, status);
    // The words inside, for the search. Nobody waits for it.
    after(readWaiting);
    return Response.json({}, { headers });
  }
  if (typeof sent?.name !== "string" || !Number.isSafeInteger(sent.size)) return say("This is not complete.", 400);
  const file = { name: sent.name, size: sent.size as number }, bad = db.cv ? whyNotCv(file) : whyNotSent(file);
  if (bad) return say(bad, 422);
  // A visitor can make up a new secret every time, so the address counts.
  if (db.cv && tooMany(request, "cv", 10)) return LATER();
  if (blocked(`files ${db.who}`, 600)) return LATER();
  failed(`files ${db.who}`);
  const { data, error, status } = await db.start(file.name, file.size);
  if (error) return refused(error, status);
  const made = data as { id: string; old: string[] };
  await Promise.all(made.old.map((x) => removeFile(x)));
  return Response.json({ id: made.id }, { headers });
}

/** One piece. It counts only when it arrived exactly as it was sent. */
export async function PUT(request: Request) {
  const db = await uploads(request), query = new URL(request.url).searchParams, id = query.get("id"), at = Number(query.get("at"));
  if (db instanceof Response) return db;
  if (!isUuid(id) || !Number.isSafeInteger(at) || at < 0) return NONE();
  if (Number(request.headers.get("content-length") ?? 0) > PIECE) return say("This piece is too large.", 413);
  const { data, error, status } = await db.coming(id);
  if (error) return refused(error, status);
  const bytes = new Uint8Array(await request.arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (!bytes.length || bytes.length > PIECE || at + bytes.length > (data as { size: number }).size) return say("This piece does not fit.", 400);
  if (createHash("sha256").update(bytes).digest("hex") !== request.headers.get("x-sha256")) return say("A piece of the file was damaged on the way.", 409);
  const have = await addPiece(id, at, bytes);
  return have === null ? say("An earlier piece is missing.", 409) : Response.json({ have }, { headers });
}
