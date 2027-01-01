import { connection } from "next/server";
import { cache } from "react";
import { publicAddress, type PublicSite } from "@/data/public-site";
import { blocked, failed } from "./attempts";
import { say } from "./session";
import { connect, settings } from "./supabase";

/** The database as a visitor. A sign-in in the same browser changes nothing here. */
export const asVisitor = () => connect({ getAll: () => [], set: () => {} });

/** What is public right now, once for each request. Nothing without a database: then the website is the sample. */
export const publicSite = cache(async (): Promise<PublicSite | null | "down"> => {
  // Which one it is has to be decided for each visit, never while the portal is built.
  await connection();
  if (!settings()) return null;
  const { data, error } = await asVisitor().rpc("public_site");
  if (error) return "down";
  const site = data as PublicSite;
  return { ...site, files: site.files.map((f) => ({ ...f, picture: publicAddress(f.picture), film: publicAddress(f.film) })) };
});

/** Counts what one address sends in 15 minutes. As in login/actions.ts, the last address is the one our own web server saw. */
export function tooMany(request: Request, what: string, most: number): boolean {
  const address = request.headers.get(process.env.VISITOR_ADDRESS_HEADER || "x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const key = `${what} ${address}`;
  if (blocked(key, most)) return true;
  failed(key);
  return false;
}
/** What a visitor sent, or nothing when it is too long or is not JSON. */
export async function sentBy(request: Request, most = 60_000): Promise<unknown> {
  if (Number(request.headers.get("content-length") ?? 0) > most) return null;
  const text = await request.text().catch(() => "");
  if (text.length > most) return null;
  try { return JSON.parse(text); } catch { return null; }
}
export const NO_DATABASE = () => say("There is no database here.", 404);
export const LATER = () => say("That was a lot at once. Try again in 15 minutes.", 429);
