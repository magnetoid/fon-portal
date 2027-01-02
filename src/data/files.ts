/**
 * Files that were uploaded to the portal. A record keeps the address of a file like any other link, and whoever may read
 * that record may open the file. The address ends with the name, so everything that reads a link knows what it is.
 */
export const MAX_FILE = 200 * 1024 * 1024;
/** Small enough for every web server on the way, and little is lost when the connection breaks. */
export const PIECE = 900 * 1024;

const TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", avif: "image/avif", heic: "image/heic", tif: "image/tiff", tiff: "image/tiff",
  pdf: "application/pdf", csv: "text/csv; charset=utf-8", txt: "text/plain; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint", odt: "application/vnd.oasis.opendocument.text", ods: "application/vnd.oasis.opendocument.spreadsheet",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav",
  zip: "application/zip", psd: "image/vnd.adobe.photoshop",
};
/** Which kind of file the library calls it. */
export function kindOf(name: string): "image" | "video" | "audio" | "document" | "design" {
  const type = TYPES[ending(name)] ?? "";
  if (type === "image/vnd.adobe.photoshop") return "design";
  return type.startsWith("image/") ? "image" : type.startsWith("video/") ? "video" : type.startsWith("audio/") ? "audio" : "document";
}
/** Without the ending, for a first name. */
export const plainName = (name: string) => name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim() || name;
/** Somebody without an account shows this header with the secret of their link. */
export const LINK_HEADER = "x-fon-link";

/** A CV from a job page comes without an account. In the same header is then the role and a secret that the browser made up. */
export const cvTicket = (job: string, key: string) => `cv.${job}.${key}`;
export function readCvTicket(x: string): { job: string; key: string } | null {
  const m = /^cv\.([A-Za-z0-9-]{1,20})\.([A-Za-z0-9_-]{43})$/.exec(x);
  return m && { job: m[1], key: m[2] };
}
export const CV_ACCEPT = ".pdf,.doc,.docx,.odt,.jpg,.jpeg,.png";
export function whyNotCv(file: { name: string; size: number }): string {
  if (!CV_ACCEPT.split(",").includes(`.${ending(file.name)}`)) return "Choose a PDF, a Word file or a picture.";
  return file.size > 20 * 1024 * 1024 ? "This file is larger than 20 MB. Send a smaller one." : whyNotSent(file);
}
/** What the database writes for a CV from a job page: without the address of the portal and without the name of the file. */
export const isCvAddress = (x: unknown) => typeof x === "string" && /^\/files\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\/CV\.[a-z]{3,4}$/.test(x);

/** These a browser may show. Everything else is only downloaded. */
const SHOWN = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif", "application/pdf", "video/mp4", "video/webm", "audio/mpeg", "audio/mp4", "audio/wav"];
export const isShown = (type: string) => SHOWN.includes(type);
export const ACCEPT = Object.keys(TYPES).map((x) => `.${x}`).join(",");
const ending = (name: string) => /\.([a-z0-9]+)$/i.exec(name.trim())?.[1].toLowerCase() ?? "";

/** Why a file cannot be sent. Empty when it can. */
export function whyNotSent(file: { name: string; size: number }): string {
  if (!TYPES[ending(file.name)]) return "This kind of file cannot be uploaded. Use a picture, PDF, Office file, sound, video or ZIP, or paste a link.";
  if (!file.size) return "This file is empty.";
  if (file.name.length > 200) return "This file needs a shorter name.";
  return file.size > MAX_FILE ? "This file is larger than 200 MB. Put it in Google Drive and paste its link." : "";
}

/** The type, when the first bytes really are what the name says. */
export function typeOf(name: string, head: Uint8Array): string | null {
  const type = TYPES[ending(name)], at = (i: number, text: string) => text === String.fromCharCode(...head.slice(i, i + text.length));
  if (!type) return null;
  const fits = (() => {
    switch (ending(name)) {
      case "jpg": case "jpeg": return at(0, "\xff\xd8\xff");
      case "png": return at(0, "\x89PNG");
      case "gif": return at(0, "GIF8");
      case "webp": return at(0, "RIFF") && at(8, "WEBP");
      case "wav": return at(0, "RIFF") && at(8, "WAVE");
      case "tif": case "tiff": return at(0, "II*\0") || at(0, "MM\0*");
      case "psd": return at(0, "8BPS");
      case "pdf": return at(0, "%PDF-");
      case "avif": case "heic": case "mp4": case "m4a": return at(4, "ftyp");
      case "mov": return ["ftyp", "moov", "mdat", "wide", "free"].some((x) => at(4, x));
      case "webm": return at(0, "\x1aE\xdf\xa3");
      case "mp3": return at(0, "ID3") || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
      case "doc": case "xls": case "ppt": return at(0, "\xd0\xcf\x11\xe0");
      case "csv": case "txt": return !head.includes(0);
      default: return at(0, "PK");
    }
  })();
  return fits ? type : null;
}

/** The number of an uploaded file, and its name. */
export const ADDRESS = /\/files\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/([^/?#]*))?$/;
export const addressOf = (origin: string, id: string, name: string) => `${origin}/files/${id}/${encodeURIComponent(name)}`;
/** The name of an uploaded file, or nothing when the link leads somewhere else. */
export function fileNameOf(link: string): string {
  const name = ADDRESS.exec(link)?.[2];
  try { return name ? decodeURIComponent(name) : ""; } catch { return name ?? ""; }
}
/** A link in words: the name of an uploaded file, or the address without "https://". */
export const linkText = (link: string) => fileNameOf(link) || link.replace("https://", "");
