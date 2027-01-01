/**
 * Files that leave together: what goes into a package, what does not, and why. The screens show this list before anybody downloads, and the same list is inside.
 * A file that is missing is named. Its small picture never takes its place.
 */
import { toCsv } from "./csv";
import { ADDRESS, kindOf } from "./files";
import { KINDS, type Kind } from "./media";

export type PackItem = { name: string; n: number; filename: string; link: string; kind: Kind; /** Something to know about this version, for example that it is a draft. */ note?: string; /** Why it stays out. */ why?: string };
/** What the portal knows about a file that this person may open. `here` is how much of it is in the folder. */
export type Info = { name: string; type: string; size: number; here: number };
export type Packed = { id: string; name: string; n: number; path: string; kind: Kind; size: number; note: string; type: string };
export type Left = { name: string; n: number; filename: string; kind: Kind; why: string };
export type Plan = { files: Packed[]; left: Left[]; bytes: number };

export const MOST_FILES = 300, MOST_BYTES = 2 * 1024 ** 3;
export const fileId = (link: string) => ADDRESS.exec(link)?.[1] ?? "";
export const isKind = (x: string): x is Kind => KINDS.some((k) => k.id === x);
export const kindOfFile = (f: { filename: string; link: string }): Kind => kindOf(f.filename || f.link.split(/[?#]/)[0]);

/** A name that every computer can unpack, and that no other file in the package has. */
function pathFor(name: string, taken: Set<string>): string {
  const clean = name.normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/^\.+|[. ]+$/g, "") || "file", dot = clean.lastIndexOf("."), [stem, end] = dot > 0 ? [clean.slice(0, dot), clean.slice(dot)] : [clean, ""];
  for (let i = 1; ; i++) { const path = `Files/${stem}${i > 1 ? ` (${i})` : ""}${end}`; if (!taken.has(path.toLowerCase())) { taken.add(path.toLowerCase()); return path; } }
}
export function planOf(items: PackItem[], infos: Map<string, Info>, kinds: Kind[]): Plan {
  const files: Packed[] = [], left: Left[] = [], taken = new Set<string>();
  for (const x of items) {
    if (kinds.length && !kinds.includes(x.kind)) continue;
    const id = fileId(x.link), info = infos.get(id);
    const why = x.why || (!x.link ? "It has no file." : !id ? `It is somewhere else: ${x.link}` : !info ? "It is not in the portal, or you do not have access to it." : info.here !== info.size ? "The original is missing. Tell an administrator." : "");
    if (why) left.push({ name: x.name, n: x.n, filename: x.filename, kind: x.kind, why });
    else files.push({ id, name: x.name, n: x.n, path: pathFor(info!.name, taken), kind: x.kind, size: info!.size, note: x.note ?? "", type: info!.type });
  }
  return { files, left, bytes: files.reduce((n, f) => n + f.size, 0) };
}
/** Empty when the package can be made. */
export function planProblem(p: Plan): string {
  if (p.files.length + p.left.length > MOST_FILES) return `Choose at most ${MOST_FILES} files.`;
  return p.bytes > MOST_BYTES ? "Together these files are more than 2 GB. Choose fewer, or one kind at a time." : "";
}
export const contentsCsv = (p: Plan) => `\ufeff${toCsv([["File", "Version", "File name", "Kind", "In this package", "Bytes", "Note"],
  ...p.files.map((f) => [f.name, f.n, f.path, f.kind, "Yes", f.size, f.note]), ...p.left.map((f) => [f.name, f.n, f.filename, f.kind, "No", "", f.why])])}`;
export const sizeText = (bytes: number) => (bytes < 1000 ? `${bytes} bytes` : bytes < 1e6 ? `${(bytes / 1e3).toFixed(0)} KB` : bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(2)} GB`);
