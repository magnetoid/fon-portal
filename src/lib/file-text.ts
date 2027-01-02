/**
 * Reads the words out of an uploaded file. Files come from anybody, also from outside, so nothing here trusts them:
 * everything has a limit, a PDF is read by a program of its own, and text is taken out of Office files without running anything in them.
 */
import { spawn } from "node:child_process";
import { open, readFile as readWhole, stat, type FileHandle } from "node:fs/promises";
import { promisify } from "node:util";
import { inflateRaw } from "node:zlib";

export type Passage = { label: string; text: string };
export type Read = { passages: Passage[]; /** There was more than fits. */ cut: boolean };
const MAX_TEXT = 2_000_000, EACH = 3000, MAX_PART = 24 * 1024 * 1024, MAX_TABLE = 8 * 1024 * 1024;
const inflate = promisify<Buffer, { maxOutputLength: number }, Buffer>(inflateRaw);

/** Collects text in pieces of a size that is good to search and to show. */
function collect() {
  const passages: Passage[] = [];
  let size = 0, cut = false;
  return {
    add(label: string, raw: string) {
      // The database takes no zero and no half letters.
      let text = raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f\ufffe\uffff]/g, " ").toWellFormed().replace(/[^\S\n]+/g, " ").replace(/ ?\n[ \n]*/g, "\n").trim();
      while (text && !cut) {
        if (size >= MAX_TEXT) { cut = true; break; }
        let end = text.length;
        if (end > EACH) { end = Math.max(text.lastIndexOf("\n", EACH), text.lastIndexOf(" ", EACH)); if (end < EACH / 2) end = EACH; }
        const piece = text.slice(0, end).toWellFormed();
        passages.push({ label: label.toWellFormed().slice(0, 200), text: piece });
        size += piece.length;
        text = text.slice(end).trim();
      }
      return !cut;
    },
    more() { cut = true; },
    done: (): Read => ({ passages, cut }),
  };
}

/** `pdftotext` gives each page, with a page break after it. It may use 300 MB and one minute, and sees nothing of our settings. */
function readPdf(path: string): Promise<Read> {
  return new Promise((done, fail) => {
    const p = spawn("/bin/sh", ["-c", 'ulimit -v 300000; ulimit -t 60; exec nice -n 10 pdftotext -q -enc UTF-8 "$1" -', "sh", path], { env: { PATH: process.env.PATH, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "ignore"] });
    const parts: Buffer[] = [];
    let size = 0, full = false;
    const timer = setTimeout(() => p.kill("SIGKILL"), 90_000);
    p.stdout.on("data", (b: Buffer) => { if (full) return; parts.push(b); size += b.length; if (size > MAX_TEXT * 3) { full = true; p.kill("SIGKILL"); } });
    p.on("error", (e) => { clearTimeout(timer); fail(e); });
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 && !full) return fail(new Error(`pdftotext ended with ${code}`));
      const out = collect();
      Buffer.concat(parts).toString("utf8").split("\f").every((page, i) => out.add(`Page ${i + 1}`, page));
      if (full) out.more();
      done(out.done());
    });
  });
}

/* ---------- Office files are ZIP files with XML inside ---------- */

type Box = { names: string[]; read(name: string): Promise<string> };
async function openBox(file: FileHandle): Promise<Box> {
  const bad = () => new Error("This is not a whole ZIP file.");
  const { size } = await file.stat(), part = async (at: number, length: number) => {
    if (at < 0 || length < 0 || at + length > size) throw bad();
    const b = Buffer.alloc(length);
    if ((await file.read(b, 0, length, at)).bytesRead !== length) throw bad();
    return b;
  };
  const tail = await part(Math.max(0, size - 65_557), Math.min(size, 65_557)), end = tail.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  if (end < 0 || end + 22 > tail.length) throw bad();
  const length = tail.readUInt32LE(end + 12);
  if (length > MAX_TABLE) throw new Error("This ZIP file has too many parts.");
  const table = await part(tail.readUInt32LE(end + 16), length), found = new Map<string, { how: number; small: number; at: number }>();
  for (let p = 0; p + 46 <= table.length && table.readUInt32LE(p) === 0x02014b50;) {
    const n = table.readUInt16LE(p + 28);
    found.set(table.toString("utf8", p + 46, p + 46 + n), { how: table.readUInt16LE(p + 10), small: table.readUInt32LE(p + 20), at: table.readUInt32LE(p + 42) });
    p += 46 + n + table.readUInt16LE(p + 30) + table.readUInt16LE(p + 32);
  }
  let left = MAX_PART * 4;
  return {
    names: [...found.keys()],
    async read(name) {
      const e = found.get(name);
      if (!e) return "";
      if (e.small > MAX_PART || (e.how !== 0 && e.how !== 8)) throw new Error("A part of this file is too large.");
      const head = await part(e.at, 30), raw = await part(e.at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), e.small);
      // A small file can unpack to an endless one.
      const whole = e.how ? await inflate(raw, { maxOutputLength: MAX_PART }) : raw;
      if ((left -= whole.length) < 0) throw new Error("This file unpacks to too much.");
      return whole.toString("utf8");
    },
  };
}
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (x: string) => x.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (all, d, h, n) => {
  if (n) return NAMED[n.toLowerCase()];
  const code = d ? Number(d) : parseInt(h, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
// No pattern here looks past the next "<", so a broken file cannot make one search for hours.
const attribute = (tag: string, name: string) => plain(new RegExp(`\\s${name}="([^"<>]*)"`).exec(tag)?.[1] ?? "");
/** Text of Word and PowerPoint. What was deleted with "track changes" and the codes of fields have other tags, and stay out. */
const wordsOf = (xml: string) => [...xml.matchAll(/<(?:\w{1,20}:)?t(?:\s[^<>]*)?>([^<]*)<|<\/(?:\w{1,20}:)?p>|<(?:\w{1,20}:)?(?:tab|br|cr)(?:\s[^<>]*)?\/>/g)].map((m) => (m[1] !== undefined ? plain(m[1]) : m[0].startsWith("</") ? "\n" : " ")).join("");
/** The parts of a book of sheets or slides, in the order people see them. */
async function inOrder(box: Box, folder: string, main: string, tag: string): Promise<{ name: string; path: string }[]> {
  const links = new Map([...(await box.read(`${folder}/_rels/${main}.rels`)).matchAll(/<Relationship\s[^<>]*>/g)].map(([t]) => [attribute(t, "Id"), attribute(t, "Target")]));
  return [...(await box.read(`${folder}/${main}`)).matchAll(new RegExp(`<(?:\\w{1,20}:)?${tag}\\s[^<>]*>`, "g"))].map(([t]) => {
    const to = links.get(attribute(t, "\\w{1,20}:id")) ?? "";
    return { name: attribute(t, "name"), path: to.startsWith("/") ? to.slice(1) : `${folder}/${to}` };
  });
}
async function readOffice(path: string, kind: string): Promise<Read> {
  const file = await open(path, "r"), out = collect();
  try {
    const box = await openBox(file);
    if (kind === "docx") {
      if (!box.names.includes("word/document.xml")) throw new Error("There is no document inside.");
      for (const part of ["word/document.xml", "word/footnotes.xml", "word/endnotes.xml"]) if (!out.add("", wordsOf(await box.read(part)))) break;
    } else if (kind === "pptx") {
      const slides = await inOrder(box, "ppt", "presentation.xml", "sldId");
      if (!slides.length) throw new Error("There are no slides inside.");
      for (const [i, s] of slides.entries()) if (!out.add(`Slide ${i + 1}`, wordsOf(await box.read(s.path)))) break;
    } else if (kind === "xlsx") {
      const sheets = await inOrder(box, "xl", "workbook.xml", "sheet");
      if (!sheets.length) throw new Error("There are no sheets inside.");
      const shared = (await box.read("xl/sharedStrings.xml")).split(/<(?:\w{1,20}:)?si(?=[\s>])/).slice(1).map((x) => wordsOf(`<si${x}`).trim());
      for (const s of sheets) if (!out.add(s.name, cellsOf(await box.read(s.path), shared))) break;
    } else {
      // OpenDocument, text or sheets. Deleted text that is still remembered comes first, in a part of its own.
      let xml = await box.read("content.xml");
      if (!xml) throw new Error("There is no document inside.");
      const from = xml.indexOf("<text:tracked-changes"), to = xml.indexOf("</text:tracked-changes>");
      if (from >= 0 && to > from) xml = xml.slice(0, from) + xml.slice(to);
      const text = (x: string) => plain(x.replace(/<\/text:(?:p|h)>|<text:(?:tab|s|line-break)\s?[^<>]*>/g, (t) => (t[1] === "/" ? "\n" : " ")).replace(/<[^<>]*>/g, ""));
      const body = xml.slice(Math.max(0, xml.indexOf("<office:body")));
      if (kind === "odt") out.add("", text(body));
      else body.split(/<table:table(?=\s)/).slice(1).every((t) => { const head = t.indexOf(">"); return out.add(attribute(t.slice(0, head), "table:name"), text(t.slice(head + 1))); });
    }
  } finally { await file.close(); }
  return out.done();
}
function cellsOf(xml: string, shared: string[]): string {
  let text = "";
  for (const x of xml.split(/<(?:\w{1,20}:)?(?=c[\s>]|row[\s>])/)) {
    if (x.startsWith("row")) { text += "\n"; continue; }
    if (!/^c[\s>]/.test(x)) continue;
    const head = x.slice(0, x.indexOf(">")), value = plain(/<(?:\w{1,20}:)?v>([^<]*)</.exec(x)?.[1] ?? ""), type = attribute(head, "t");
    const shown = type === "s" ? shared[Number(value)] ?? "" : type === "inlineStr" ? wordsOf(x) : value;
    if (shown) text += `${shown.trim()} `;
    if (text.length > MAX_TEXT * 2) break;
  }
  return text;
}
async function readPlain(path: string): Promise<Read> {
  const out = collect(), { size } = await stat(path), most = MAX_TEXT * 2;
  let bytes: Buffer;
  if (size <= most) bytes = await readWhole(path);
  else { const f = await open(path, "r"); try { bytes = (await f.read(Buffer.alloc(most), 0, most, 0)).buffer; } finally { await f.close(); } }
  let text: string;
  // The end of a part may be in the middle of a letter.
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes, { stream: size > most }); } catch { text = new TextDecoder("windows-1252").decode(bytes); }
  out.add("", text);
  if (size > most) out.more();
  return out.done();
}

const OFFICE: Record<string, string> = {
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx", "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/vnd.oasis.opendocument.text": "odt", "application/vnd.oasis.opendocument.spreadsheet": "ods",
};
/** Nothing for a kind of file that has no text we can read. Fails when the file is broken, or locked with a password. */
export async function textOf(path: string, type: string): Promise<Read> {
  if (type === "application/pdf") return readPdf(path);
  if (type.startsWith("text/")) return readPlain(path);
  return OFFICE[type] ? readOffice(path, OFFICE[type]) : { passages: [], cut: false };
}
