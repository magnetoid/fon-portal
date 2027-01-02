/** The download of what the portal knows about one person, and a copy of every deletion outside the database. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { kindLabel } from "@/data/personal";
import { isUuid } from "@/data/shared-work";
import { folder, readFile, sizeOf } from "./files";
import { PRIVATE } from "./session";
import { zip, zipSize, type Entry } from "./zip";

/**
 * A database that is restored from before a deletion has the person again. So what was deleted, without who it was, also lies beside the uploaded files.
 * `manage.sh repeat-erasures` reads it there. What is already there never changes.
 */
export async function keepLogs(logs: { key: string }[]) {
  if (!folder() || !logs.length) return;
  const to = join(folder()!, "erasures");
  await mkdir(to, { recursive: true, mode: 0o700 });
  for (const log of logs) if (isUuid(log.key)) await writeFile(join(to, `${log.key}.json`), JSON.stringify(log), { flag: "wx", mode: 0o600 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== "EEXIST") throw e; });
}

export type Exported = { hidden: number; rows: { place: string; id: string; kind: string; title: string; at: string | null; body: unknown; size: number | null }[] };
const safe = (x: unknown) => String(x).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const field = (key: string) => key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
function draw(x: unknown): string {
  if (x === null || x === undefined || x === "") return "–";
  if (Array.isArray(x)) return x.length ? `<ul>${x.map((v) => `<li>${draw(v)}</li>`).join("")}</ul>` : "–";
  if (typeof x === "object") return `<dl>${Object.entries(x).map(([k, v]) => `<dt>${safe(field(k))}</dt><dd>${draw(v)}</dd>`).join("")}</dl>`;
  // A photo inside the text would be pages of letters.
  return typeof x === "string" && x.startsWith("data:image/") ? `<img src="${safe(x)}" alt="Photo" width="120">` : safe(x);
}
export function exportPage({ rows, hidden }: Exported, today: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Personal data</title><style>body{font:15px/1.5 system-ui;max-width:860px;margin:40px auto;padding:0 20px}section{border-top:1px solid #ccc;padding:12px 0}dt{font-weight:600}dd{margin:0 0 6px 16px;white-space:pre-wrap;overflow-wrap:anywhere}h2{font-size:17px}</style>
<h1>Personal data in the FoN portal</h1><p>${safe(today)}. ${rows.length} records.${hidden ? ` ${hidden} private messages between colleagues are not included.` : ""}</p>${rows.map((r) => `<section><h2>${safe(kindLabel(r.kind))}${r.title ? `: ${safe(r.title)}` : ""}</h2>${r.at ? `<p>${safe(r.at.slice(0, 10))}</p>` : ""}${draw(r.body)}</section>`).join("")}</html>`;
}
export async function sendExport(all: Exported, today: string): Promise<Response> {
  const text = (path: string, content: string): Entry => { const b = Buffer.from(content, "utf8"); return { path, size: b.length, open: async function* () { yield b; } }; };
  const files: Entry[] = [];
  for (const [i, r] of all.rows.filter((x) => x.place === "file" && x.size).entries()) {
    const name = `files/${i + 1} ${r.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-")}`;
    if ((await sizeOf(r.id)) === r.size) files.push({ path: name, size: r.size!, open: () => readFile(r.id, 0, r.size! - 1) }); else files.push(text(`${name}.txt`, "The original of this file is missing."));
  }
  const list = [text("Personal data.html", exportPage(all, today)), text("Personal data.json", JSON.stringify(all.rows.map(({ size: _, ...r }) => r), null, 2)), ...files];
  return new Response(Readable.toWeb(Readable.from(zip(list), { objectMode: false })) as ReadableStream, { headers: {
    ...PRIVATE, "Content-Type": "application/zip", "Content-Length": String(zipSize(list)), "X-Content-Type-Options": "nosniff", "Content-Disposition": `attachment; filename="Personal data ${today}.zip"`,
  } });
}
