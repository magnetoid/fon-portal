/** Reads uploaded files one after another, in the background, and gives their words to the database. What is waiting stands in the database, so nothing is lost when the server starts again. */
import { pathOf } from "./files";
import { asOutside } from "./outside";
import { textOf, type Passage } from "./file-text";

const MOST = 900_000;
/** In the order of the file, and small enough for one request each. */
export function batches(list: Passage[]): (Passage & { n: number })[][] {
  const out: (Passage & { n: number })[][] = [[]];
  let size = 0;
  for (const [n, p] of list.entries()) {
    const bytes = Buffer.byteLength(JSON.stringify(p));
    if (size + bytes > MOST && out.at(-1)!.length) { out.push([]); size = 0; }
    out.at(-1)!.push({ n, ...p });
    size += bytes;
  }
  return out;
}

async function readAll() {
  const db = asOutside();
  if (!db || !process.env.FILES_DIR) return;
  for (;;) {
    const { data, error } = await db.rpc("outside_next_file");
    if (error) throw new Error(error.message);
    const next = data as { id: string; type: string } | null;
    if (!next) return;
    const keep = async (passages: unknown[], ended: string | null) => { const r = await db.rpc("outside_keep_text", { file: next.id, passages, ended }); if (r.error) throw new Error(r.error.message); };
    try {
      const { passages, cut } = await textOf(pathOf(next.id), next.type), all = batches(passages);
      for (const [i, some] of all.entries()) await keep(some, i < all.length - 1 ? null : !passages.length ? "none" : cut ? "part" : "ready");
    } catch (e) {
      // The name of the file stays out of the log.
      console.error(`The text of the file ${next.id} was not read: ${e instanceof Error ? e.message : ""}`);
      await keep([], "failed");
    }
  }
}
/** One reader for the whole server, whoever asks. */
const shared = globalThis as { fonReader?: { now: Promise<void> | null; again: boolean } };
export function readWaiting(): Promise<void> {
  const r = (shared.fonReader ??= { now: null, again: false });
  if (r.now) { r.again = true; return r.now; }
  r.now = (async () => { do { r.again = false; await readAll().catch((e) => console.error(String(e))); } while (r.again); })().finally(() => { r.now = null; });
  return r.now;
}
