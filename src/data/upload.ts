/** Sends one file to the portal, piece by piece. After a broken connection the same file goes on where it stopped. */
import { addressOf, PIECE, whyNotSent } from "./files";

type Answer = { id?: string; have?: number; error?: string };
const started = new Map<string, string>();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BROKEN = "The connection broke. Choose the same file again and it goes on where it stopped.";

async function ask(url: string, init: RequestInit): Promise<{ status: number; data: Answer }> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) }).catch(() => null);
  return r ? { status: r.status, data: ((await r.json().catch(() => null)) ?? {}) as Answer } : { status: 0, data: {} };
}
const post = (body: object) => ask("/api/files", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Answers with the address, or with a sentence that says why there is none. `pause` is there for the tests. */
export async function upload(file: File, onPart: (part: number) => void, pause = 1000): Promise<{ link: string } | { problem: string }> {
  const bad = whyNotSent(file);
  if (bad) return { problem: bad };
  const key = `${file.name} ${file.size} ${file.lastModified}`, no = (r: { status: number; data: Answer }) => ({ problem: r.data.error ?? BROKEN });
  let id = started.get(key) ?? "", have = 0;
  if (id) {
    const r = await ask(`/api/files?id=${id}`, {});
    if (r.status === 200) have = r.data.have!; else if (r.status === 404) id = ""; else return no(r);
  }
  if (!id) {
    const r = await post({ name: file.name, size: file.size });
    if (r.status !== 200) return no(r);
    id = r.data.id!;
    started.set(key, id);
  }
  onPart(have / file.size);
  for (let misses = 0; have < file.size;) {
    const bytes = await file.slice(have, have + PIECE).arrayBuffer().catch(() => null);
    if (!bytes) return { problem: "This file cannot be read any more. Choose it again." };
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const r = await ask(`/api/files?id=${id}&at=${have}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "X-Sha256": hash }, body: bytes });
    if (r.status === 200) { have = r.data.have!; misses = 0; onPart(have / file.size); continue; }
    // Only what may pass by itself is tried again.
    if ((r.status && r.status < 500 && r.status !== 409) || ++misses > 3) return no(r);
    await wait(pause * misses);
  }
  const done = await post({ id });
  if (done.status !== 200) { if (done.status === 422) started.delete(key); return no(done); }
  started.delete(key);
  return { link: addressOf(location.origin, id, file.name) };
}
