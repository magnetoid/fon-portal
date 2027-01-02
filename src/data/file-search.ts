/** What the search finds inside uploaded files, and how it is shown. */
export type ReadState = "reading" | "ready" | "part" | "none" | "failed";
/** One file, with the words around the first place that fits. They are empty when only the name fits. */
export type FileHit = { id: string; name: string; href: string; label: string; state: ReadState; before: string; hit: string; after: string };

/** As private.plain_words in the database does it. */
const fold = (x: string) => x.normalize("NFKD").replace(/[\u0300-\u036f\u064b-\u065f]/g, "").toLowerCase();
const isLetter = (x: string) => /[\p{L}\p{N}]/u.test(x);

/** The first place where a word of the search begins, with some text on both sides. */
export function excerpt(text: string, query: string, around = 70): Pick<FileHit, "before" | "hit" | "after"> {
  const words = fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort((a, b) => b.length - a.length);
  // Folding can change how long a letter is, so every folded letter remembers where it came from.
  const from: number[] = [], chars: string[] = [];
  let at = 0;
  for (const c of text) { for (const x of fold(c)) { chars.push(x); from.push(at); } at += c.length; }
  const flat = chars.join(""), place: number[] = [];
  chars.forEach((x, i) => { for (let k = 0; k < x.length; k++) place.push(from[i]); });
  for (const w of words) for (let i = flat.indexOf(w); i >= 0; i = flat.indexOf(w, i + 1)) {
    if (i && isLetter(flat[i - 1])) continue;
    const start = place[i], end = i + w.length < place.length ? Math.max(place[i + w.length], start + 1) : text.length;
    const left = text.slice(Math.max(0, start - around), start).replace(/\s+/g, " "), right = text.slice(end, end + around * 2).replace(/\s+/g, " ");
    return { before: start > around ? `…${left.replace(/^\S*\s/, "")}` : left.trimStart(), hit: text.slice(start, end), after: end + around * 2 < text.length ? `${right.replace(/\s\S*$/, "")}…` : right.trimEnd() };
  }
  return { before: "", hit: "", after: text.replace(/\s+/g, " ").slice(0, around * 2) };
}

/** In words, for people. Empty when all of it can be found. */
export const stateText = (s: ReadState) => ({
  ready: "", reading: "The text inside is still being read.", part: "This file is very long. Only the beginning of its text can be searched.",
  none: "No text was found inside. It may be a scan or a picture, so only its name can be searched.", failed: "The text inside could not be read, so only its name can be searched. The file itself is fine to open.",
}[s]);
/** A browser opens a PDF on this page. */
export const hrefOf = (id: string, name: string, type: string, label: string) => `/files/${id}/${encodeURIComponent(name)}${type === "application/pdf" && /^Page \d+$/.test(label) ? `#page=${label.slice(5)}` : ""}`;
