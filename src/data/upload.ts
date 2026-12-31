/** Sends one file to the portal, piece by piece. After a broken connection the same file goes on where it stopped. */
import { addressOf, kindOf, LINK_HEADER, PIECE, whyNotSent } from "./files";
import { smallPicture } from "./small-picture";

type Answer = { id?: string; have?: number; error?: string };
const started = new Map<string, string>();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BROKEN = "The connection broke. Choose the same file again and it goes on where it stopped.";

async function ask(url: string, init: RequestInit): Promise<{ status: number; data: Answer }> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) }).catch(() => null);
  return r ? { status: r.status, data: ((await r.json().catch(() => null)) ?? {}) as Answer } : { status: 0, data: {} };
}

/** Answers with the address, or with a sentence that says why there is none. `linkKey` is the secret of somebody without an account. `pause` is there for the tests. */
export async function upload(file: File, onPart: (part: number) => void, pause = 1000, linkKey = ""): Promise<{ link: string } | { problem: string }> {
  const bad = whyNotSent(file);
  if (bad) return { problem: bad };
  const as: Record<string, string> = linkKey ? { [LINK_HEADER]: linkKey } : {};
  const post = (body: object) => ask("/api/files", { method: "POST", headers: { "Content-Type": "application/json", ...as }, body: JSON.stringify(body) });
  const key = `${linkKey} ${file.name} ${file.size} ${file.lastModified}`, no = (r: { status: number; data: Answer }) => ({ problem: r.data.error ?? BROKEN });
  let id = started.get(key) ?? "", have = 0;
  if (id) {
    const r = await ask(`/api/files?id=${id}`, { headers: as });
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
    const r = await ask(`/api/files?id=${id}&at=${have}`, { method: "PUT", headers: { "Content-Type": "application/octet-stream", "X-Sha256": hash, ...as }, body: bytes });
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

export type Uploaded = { link: string; name: string; kind: ReturnType<typeof kindOf>; /** Empty when there is none. */ preview: string };
/** The original, and then a small picture of it. Without the picture the file is still good. */
export async function uploadWithPicture(file: File, onPart: (part: number) => void, linkKey = ""): Promise<Uploaded | { problem: string }> {
  const r = await upload(file, onPart, 1000, linkKey);
  if ("problem" in r) return r;
  const small = await smallPicture(file), sent = small && (await upload(small, () => {}, 1000, linkKey));
  return { link: r.link, name: file.name, kind: kindOf(file.name), preview: sent && "link" in sent ? sent.link : "" };
}
