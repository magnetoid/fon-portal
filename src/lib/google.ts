/**
 * Reads from Google with the key of a service account. It sees only what somebody at FoN shared with that account, and the permission it asks for only reads.
 * The key is kept sealed in the database, and only this server can open it.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, sign } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DOC, FOLDER, isGoogleKey, SHEET, type GoogleFile, type GoogleKey, type GooglePreview } from "@/data/connections";

const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
/** Only the test portal sets this. */
const at = (host: string) => process.env.GOOGLE_TEST_URL || `https://${host}`;
const MOST = 2000;

/* ---------- The key ---------- */

const lock = () => {
  const secret = process.env.SUPABASE_OUTSIDE_KEY;
  return secret ? Buffer.from(hkdfSync("sha256", secret, "", "fon service connections", 32)) : null;
};
export const canSeal = () => !!lock();
export function seal(key: GoogleKey): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", lock()!, iv);
  const body = Buffer.concat([c.update(JSON.stringify({ type: "service_account", client_email: key.client_email, private_key: key.private_key })), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function unseal(sealed: string): GoogleKey | null {
  try {
    const all = Buffer.from(sealed, "base64"), d = createDecipheriv("aes-256-gcm", lock()!, all.subarray(0, 12));
    d.setAuthTag(all.subarray(12, 28));
    const key: unknown = JSON.parse(Buffer.concat([d.update(all.subarray(28)), d.final()]).toString());
    return isGoogleKey(key) ? key : null;
  } catch { return null; }
}

/* ---------- Asking Google ---------- */

/** `connection`: nothing works until somebody repairs it. `gone`: only this file or folder is closed to us. `later`: it may work again by itself. */
export class GoogleProblem extends Error {
  constructor(readonly kind: "connection" | "gone" | "later", message: string) { super(message); }
}
const LATER = () => new GoogleProblem("later", "Google does not answer right now. Try again in a minute.");
const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
const tokens = new Map<string, { token: string; until: number }>();

async function send(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20_000) }).catch(() => { throw LATER(); });
}
async function tokenFor(key: GoogleKey): Promise<string> {
  const kept = tokens.get(key.private_key);
  if (kept && kept.until > Date.now()) return kept.token;
  const now = Math.floor(Date.now() / 1000), body = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: key.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  let signed: string;
  try { signed = sign("RSA-SHA256", Buffer.from(body), key.private_key).toString("base64url"); } catch { throw new GoogleProblem("connection", "The key in this file is damaged. Make a new key at Google and add it here."); }
  const r = await send(`${at("oauth2.googleapis.com")}/token`, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${body}.${signed}` }) });
  if (r.status >= 500 || r.status === 429) throw LATER();
  const x = (await r.json().catch(() => null)) as { access_token?: string; expires_in?: number } | null;
  if (!r.ok || !x?.access_token) throw new GoogleProblem("connection", "Google does not accept the key any more. Make a new key at Google and add it here.");
  tokens.set(key.private_key, { token: x.access_token, until: Date.now() + ((x.expires_in ?? 3600) - 120) * 1000 });
  return x.access_token;
}
async function ask(key: GoogleKey, url: string): Promise<Response> {
  const r = await send(url, { headers: { Authorization: `Bearer ${await tokenFor(key)}` } });
  if (r.ok) return r;
  if (r.status === 401) { tokens.delete(key.private_key); throw new GoogleProblem("connection", "Google does not accept the key any more. Make a new key at Google and add it here."); }
  const text = await r.text().catch(() => "");
  if (r.status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(text)) throw new GoogleProblem("connection", `${/sheets/i.test(text) ? "The Google Sheets API" : "The Google Drive API"} is not switched on in the Google project of this key. Switch it on at Google, wait a few minutes and test again.`);
  if (r.status === 429 || r.status >= 500 || /rateLimitExceeded|RATE_LIMIT/i.test(text)) throw LATER();
  if (/exportSizeLimitExceeded/.test(text)) throw new GoogleProblem("gone", "This document is too long to show here. Open it in Google.");
  if (r.status !== 403 && r.status !== 404) throw new GoogleProblem("later", "Google did not understand the question. Tell a developer if it stays so.");
  throw new GoogleProblem("gone", "Google does not show this to the portal. Share it with the address of the connection, as Viewer.");
}
const drive = async <T>(key: GoogleKey, path: string, query: Record<string, string>) => (await ask(key, `${at("www.googleapis.com")}/drive/v3/${path}?${new URLSearchParams(query)}`)).json() as Promise<T>;

type Raw = { id: string; name: string; mimeType: string; modifiedTime?: string; webViewLink?: string; parents?: string[]; trashed?: boolean };
const FIELDS = "id,name,mimeType,modifiedTime,webViewLink,parents,trashed";
const toFile = (r: Raw, path: string): GoogleFile => ({ id: r.id, name: r.name.slice(0, 500), mime: r.mimeType.slice(0, 200), path: path.slice(0, 1000), modified: r.modifiedTime ?? "", link: (r.webViewLink ?? "").slice(0, 2000) });

export const testGoogle = async (key: GoogleKey) => void (await drive(key, "about", { fields: "user" }));
export async function openPlace(key: GoogleKey, id: string): Promise<Raw> {
  const r = await drive<Raw>(key, `files/${encodeURIComponent(id)}`, { fields: FIELDS, supportsAllDrives: "true" });
  if (r.trashed) throw new GoogleProblem("gone", "This is in the bin at Google.");
  return r;
}
/** Everything in a folder and the folders below it, or the one file. */
export async function listPlace(key: GoogleKey, id: string): Promise<{ name: string; files: GoogleFile[]; more: boolean }> {
  const root = await openPlace(key, id);
  if (root.mimeType !== FOLDER) return { name: root.name, files: [toFile(root, "")], more: false };
  const paths = new Map([[root.id, ""]]), files: GoogleFile[] = [], open = [root.id];
  while (open.length) {
    const some = open.splice(0, 20);
    for (let pageToken = ""; ;) {
      const page = await drive<{ files: Raw[]; nextPageToken?: string }>(key, "files", {
        q: `(${some.map((x) => `'${x}' in parents`).join(" or ")}) and trashed = false`, fields: `nextPageToken,files(${FIELDS})`, pageSize: "1000", includeItemsFromAllDrives: "true", supportsAllDrives: "true", ...(pageToken ? { pageToken } : {}),
      });
      for (const f of page.files) {
        const path = paths.get(f.parents?.find((p) => paths.has(p)) ?? root.id)!;
        if (f.mimeType === FOLDER) { if (!paths.has(f.id)) { paths.set(f.id, path ? `${path} / ${f.name}` : f.name); open.push(f.id); } }
        else if (!files.some((x) => x.id === f.id)) files.push(toFile(f, path));
      }
      if (files.length >= MOST || paths.size >= MOST) return { name: root.name, files: files.slice(0, MOST), more: true };
      if (!page.nextPageToken) break;
      pageToken = page.nextPageToken;
    }
  }
  return { name: root.name, files, more: false };
}

const TEXT = 20_000, ROWS = 50;
/** The beginning of a document or of one sheet, as it is at Google now. */
export async function previewOf(key: GoogleKey, id: string, wanted: string): Promise<GooglePreview> {
  const file = await openPlace(key, id);
  if (file.mimeType === DOC) {
    const text = (await (await ask(key, `${at("www.googleapis.com")}/drive/v3/files/${encodeURIComponent(id)}/export?mimeType=text/plain`)).text()).replace(/^\uFEFF/, "");
    return { kind: "text", text: text.slice(0, TEXT), cut: text.length > TEXT };
  }
  if (file.mimeType !== SHEET) return { kind: "none" };
  const book = `${at("sheets.googleapis.com")}/v4/spreadsheets/${encodeURIComponent(id)}`;
  const { sheets = [] } = (await (await ask(key, `${book}?fields=sheets.properties.title`)).json()) as { sheets?: { properties: { title: string } }[] };
  const names = sheets.map((s) => s.properties.title), sheet = names.includes(wanted) ? wanted : names[0];
  if (sheet === undefined) return { kind: "none" };
  const range = `'${sheet.replaceAll("'", "''")}'!A1:Z${ROWS + 1}`;
  const { values = [] } = (await (await ask(key, `${book}/values/${encodeURIComponent(range)}`)).json()) as { values?: unknown[][] };
  return { kind: "rows", sheets: names, sheet, rows: values.slice(0, ROWS).map((r) => r.map((c) => String(c ?? "").slice(0, 2000))), cut: values.length > ROWS };
}

/* ---------- With the database ---------- */

/** The key of the connection, for whoever asks. */
export async function googleKey(db: SupabaseClient): Promise<GoogleKey> {
  const { data, error } = await db.rpc("connection_key", { of_service: "google" });
  if (error) throw new GoogleProblem("later", "The database does not answer right now.");
  if (!data) throw new GoogleProblem("connection", "Google is not connected.");
  const key = unseal(data as string);
  if (!key) throw new GoogleProblem("connection", "The portal cannot open its key for Google any more. Add the key again.");
  return key;
}
/** Writes down whether the connection works, and hands on the problem. What is only closed or slow says nothing about the connection. */
export async function noting<T>(db: SupabaseClient, run: () => Promise<T>): Promise<T | GoogleProblem> {
  try {
    const answer = await run();
    await db.rpc("note_connection", { of_service: "google", new_problem: "" });
    return answer;
  } catch (e) {
    if (!(e instanceof GoogleProblem)) throw e;
    if (e.kind === "connection") await db.rpc("note_connection", { of_service: "google", new_problem: e.message });
    return e;
  }
}
