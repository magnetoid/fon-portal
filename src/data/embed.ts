/**
 * What can be shown inside the portal from another service, and from which address. Everything is read from the
 * address the person pasted, so the frame, the version and the link beside it can never say different things.
 */
import { safeLink } from "./work";

export const PREVIEW_SIZES = [{ id: "small", label: "Small" }, { id: "", label: "Medium" }, { id: "large", label: "Large" }, { id: "off", label: "Link only" }] as const;
export type PreviewSize = Exclude<(typeof PREVIEW_SIZES)[number]["id"], "">;
export type Embed = {
  from: "Figma" | "Google Drive" | "PDF"; /** Figma design, board… */ kind: string; src: string;
  /** The name the address carries, or nothing. */ name: string;
  /** Which state of the file is on screen. */ state: string;
  /** True for a file from any site: it is asked for only after a click. */ ask: boolean;
};

const FIGMA_KINDS: Record<string, string> = { design: "Figma design", file: "Figma design", board: "FigJam board", proto: "Figma prototype", slides: "Figma slides", deck: "Figma slides" };
/** The only parts of a Figma address the frame needs. The rest, such as the "t" code of a copied link, stays out. */
const FIGMA_KEEP = ["node-id", "starting-point-node-id", "page-id", "version-id", "scaling"];
const FIGMA_PATH = /^\/(design|file|board|proto|slides|deck)\/([A-Za-z0-9]{10,})(\/branch\/[A-Za-z0-9]{10,})?(?:\/([^/]*))?\/?$/;

export const isFigma = (url: string) => /(^|\.)figma\.com$/.test(new URL(url).hostname);
const words = (slug = "") => { try { return decodeURIComponent(slug).replace(/[-_+]+/g, " ").trim(); } catch { return ""; } };

function figma(url: URL): Embed | null {
  if (!["figma.com", "www.figma.com", "embed.figma.com"].includes(url.hostname)) return null;
  const m = FIGMA_PATH.exec(url.pathname);
  if (!m) return null;
  const [, path, key, branch = "", slug] = m;
  const src = new URL(`https://embed.figma.com/${path === "file" ? "design" : path}/${key}${branch}`);
  for (const name of FIGMA_KEEP) { const v = url.searchParams.get(name); if (v) src.searchParams.set(name, v); }
  src.searchParams.set("embed-host", "fon-portal");
  const version = url.searchParams.get("version-id");
  // Figma promises a fixed version in a frame for prototypes only.
  const state = !version ? "Live file, shows the newest state" : path === "proto" ? `Fixed to version ${version}` : `The link opens version ${version}. The preview may show a newer state`;
  return { from: "Figma", kind: FIGMA_KINDS[path], src: src.href, name: words(slug), state, ask: false };
}
function drive(url: URL): Embed | null {
  const m = url.hostname === "drive.google.com" ? /^\/(file)\/(?:u\/\d+\/)?d\/([\w-]{20,})/.exec(url.pathname) : url.hostname === "docs.google.com" ? /^\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([\w-]{20,})/.exec(url.pathname) : null;
  if (!m) return null;
  const src = new URL(`https://${url.hostname}/${m[1]}/d/${m[2]}/preview`);
  const key = url.searchParams.get("resourcekey");
  if (key) src.searchParams.set("resourcekey", key);
  return { from: "Google Drive", kind: { file: "Google Drive file", document: "Google document", spreadsheets: "Google sheet", presentation: "Google slides" }[m[1]]!, src: src.href, name: "", state: "Live file, shows the newest state", ask: false };
}
/** Null when the address can only be opened, not shown here. */
export function embedOf(text: string): Embed | null {
  const safe = safeLink(text);
  if (!safe) return null;
  const url = new URL(safe);
  if (/(^|\.)figma\.com$/.test(url.hostname)) return figma(url);
  const doc = drive(url);
  if (doc) return doc;
  if (!url.pathname.toLowerCase().endsWith(".pdf")) return null;
  return { from: "PDF", kind: "PDF", src: safe, name: words(url.pathname.split("/").at(-1)!.replace(/\.pdf$/i, "")), state: `Shows what ${url.hostname} has now`, ask: true };
}
/** The kind of a link, and on paper also which state it was, because the frame cannot be printed. */
export function linkCaption(text: string, name: string) {
  const url = safeLink(text);
  const e = embedOf(text);
  const title = name || e?.name || "";
  return url && e ? `${title ? `${title}. ` : ""}${e.kind}, not printed here. ${e.state}. (${url})` : `${title} ${url ? `(${url})` : ""}`.trim();
}
