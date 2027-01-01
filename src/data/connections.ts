/** Services the portal is really connected to, and the files it shows from Google. */
import { isRecord, isText } from "./shared-work";
import type { Scope } from "./work";

export type ServiceConnection = { service: "google"; account: string; addedBy: string | null; addedAt: string; checkedAt: string | null; okAt: string | null; problem: string };
/** Which of the planned services one connection covers. */
export const COVERS: Record<string, ServiceConnection["service"]> = { "Google Drive": "google", "Google Docs": "google", "Google Sheets": "google" };
export const connectionState = (c: ServiceConnection) => (c.problem ? { label: "Needs attention", look: "badge badge-blocked" } : { label: "Works", look: "badge badge-done" });

/** The file that Google gives for a service account. Everything else in it is ignored. */
export type GoogleKey = { client_email: string; private_key: string };
export const isGoogleKey = (x: unknown): x is GoogleKey =>
  isRecord(x) && x.type === "service_account" && isText(x.client_email, 300) && /^[a-z0-9.-]+@[a-z0-9.-]+\.gserviceaccount\.com$/.test(x.client_email) && isText(x.private_key, 10_000) && x.private_key.startsWith("-----BEGIN PRIVATE KEY-----");

export const AUDIENCES = [
  { id: "staff", label: "Everybody in the event" }, { id: "finance", label: "People who see its money" }, { id: "run", label: "People with full access to it" },
] as const;
export type Audience = (typeof AUDIENCES)[number]["id"];
export type GoogleFile = { id: string; name: string; mime: string; path: string; modified: string; link: string };
export type GooglePlace = { id: string; scope: Scope; audience: Audience; name: string; files: GoogleFile[]; /** There were too many files for the list. */ more: boolean; triedAt: string | null; listedAt: string | null; problem: string };
export type GooglePreview = { kind: "text"; text: string; cut: boolean } | { kind: "rows"; sheets: string[]; sheet: string; rows: string[][]; cut: boolean } | { kind: "none" };

export const isGoogleId = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(x);
/** The id in an address that somebody copied from Google. */
export function googleId(link: string): string | null {
  let url: URL;
  try { url = new URL(link.trim()); } catch { return null; }
  if (url.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(url.hostname)) return null;
  const id = /\/(?:folders|d)\/([^/]+)/.exec(url.pathname)?.[1] ?? url.searchParams.get("id");
  return isGoogleId(id) ? id : null;
}
export const isPlaceInput = (x: unknown): x is { link: string; scope: Scope; audience: Audience } =>
  isRecord(x) && isText(x.link, 2000) && isText(x.scope, 80) && !!x.scope && AUDIENCES.some((a) => a.id === x.audience);

const G = "application/vnd.google-apps.";
export const FOLDER = `${G}folder`, DOC = `${G}document`, SHEET = `${G}spreadsheet`;
export const hasPreview = (mime: string) => mime === DOC || mime === SHEET;
export function mimeLabel(mime: string): string {
  const own: Record<string, string> = { document: "Document", spreadsheet: "Sheet", presentation: "Slides", form: "Form", drawing: "Drawing", shortcut: "Shortcut" };
  if (mime.startsWith(G)) return own[mime.slice(G.length)] ?? "Google file";
  if (mime === "application/pdf") return "PDF";
  return { image: "Image", video: "Video", audio: "Audio" }[mime.split("/")[0]] ?? "File";
}
/** Google names the address. Only its own sites are opened from here. */
export const isGoogleLink = (link: string) => { try { const u = new URL(link); return u.protocol === "https:" && /(^|\.)google\.com$/.test(u.hostname); } catch { return false; } };
