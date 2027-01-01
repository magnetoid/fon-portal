/** Writes a ZIP while it is being sent. Nothing is pressed together: photos and films already are, and so the length is known before the first byte. */
import { crc32 } from "node:zlib";

export type Entry = { path: string; size: number; /** Opens it from the start, each time. */ open: () => AsyncIterable<Uint8Array> };
const bytes = (path: string) => Buffer.from(path, "utf8");
/** Names are in UTF-8. */
const FLAGS = 0x0800, VERSION = 20;
export const zipSize = (list: Entry[]) => list.reduce((n, e) => n + 30 + 46 + 2 * bytes(e.path).length + e.size, 22);

function head(mark: number, e: Entry, crc: number, when: Date, at?: number): Buffer {
  const name = bytes(e.path), central = at !== undefined, b = Buffer.alloc(central ? 46 : 30);
  let p = b.writeUInt32LE(mark, 0);
  if (central) p = b.writeUInt16LE(VERSION, p);
  for (const x of [VERSION, FLAGS, 0, (when.getUTCHours() << 11) | (when.getUTCMinutes() << 5) | (when.getUTCSeconds() >> 1), (Math.max(0, when.getUTCFullYear() - 1980) << 9) | ((when.getUTCMonth() + 1) << 5) | when.getUTCDate()]) p = b.writeUInt16LE(x, p);
  for (const x of [crc, e.size, e.size]) p = b.writeUInt32LE(x, p);
  p = b.writeUInt16LE(name.length, p);
  if (central) b.writeUInt32LE(at, 42);
  return Buffer.concat([b, name]);
}
/** Each file is read twice, because its check number comes before it. A file that changes its length on the way ends the download, so a broken package never looks whole. */
export async function* zip(list: Entry[], when = new Date()): AsyncGenerator<Uint8Array> {
  const ends: Buffer[] = [];
  let at = 0;
  for (const e of list) {
    let crc = 0, seen = 0;
    for await (const part of e.open()) crc = crc32(part, crc);
    const start = head(0x04034b50, e, crc, when);
    yield start;
    for await (const part of e.open()) { seen += part.length; if (seen > e.size) break; yield part; }
    if (seen !== e.size) throw new Error(`${e.path} changed while it was being sent.`);
    ends.push(head(0x02014b50, e, crc, when, at));
    at += start.length + e.size;
  }
  const table = Buffer.concat(ends), last = Buffer.alloc(22);
  last.writeUInt32LE(0x06054b50, 0);
  last.writeUInt16LE(list.length, 8); last.writeUInt16LE(list.length, 10);
  last.writeUInt32LE(table.length, 12); last.writeUInt32LE(at, 16);
  yield table;
  yield last;
}
