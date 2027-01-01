/** The portal talks to Supabase only from its own server. The browser never gets an address or a key. */
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

type Cookies = { getAll(): { name: string; value: string }[]; set(name: string, value: string, options: object): void };

/** Empty when sign-in is not switched on here. Half a setup is a mistake, and must never open the portal. */
export function settings(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url && !key) return null;
  if (!url || !key) throw new Error("Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, or neither.");
  return { url, key };
}

export function connect(cookies: Cookies, headers: Record<string, string> = {}): SupabaseClient {
  const set = settings();
  if (!set) throw new Error("Sign-in is not switched on.");
  return createServerClient(set.url, set.key, {
    global: { headers },
    cookieOptions: { name: "fon-session" },
    cookies: {
      getAll: () => cookies.getAll(),
      setAll: (list) => list.forEach(({ name, value, options }) =>
        cookies.set(name, value, { ...options, path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" })),
    },
  });
}

export type Me = { id: string; name: string; title: string; isAdmin: boolean };

/** The people behind agents. Their key was checked already, in lib/agent.ts, and the database checks it again. */
export const agents = new WeakMap<SupabaseClient, Me>();
/** Who is signed in, asked from Supabase every time, so a person who is switched off is out at once. */
export async function whoIs(client: SupabaseClient): Promise<{ state: "in"; me: Me } | { state: "guest"; id: string } | { state: "out" | "no-access" | "down" }> {
  const behind = agents.get(client);
  if (behind) return { state: "in", me: behind };
  const { data, error } = await client.auth.getUser();
  if (error && (!error.status || error.status >= 500) && error.name !== "AuthSessionMissingError") return { state: "down" };
  if (!data.user) return { state: "out" };
  // Somebody outside FoN. Only the database gives this mark, and it never opens anything for staff.
  if (data.user.app_metadata.guest === true) return { state: "guest", id: data.user.id };
  const found = await client.from("people").select("id,name,title,is_admin").eq("user_id", data.user.id).eq("active", true).maybeSingle();
  if (found.error) return { state: "down" };
  return found.data ? { state: "in", me: { id: found.data.id, name: found.data.name, title: found.data.title, isAdmin: found.data.is_admin } } : { state: "no-access" };
}

/** Only a page of this portal. Anything else could send a person to another site after signing in. */
export function pageAfter(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/")) return "/";
  const url = new URL(next, "http://portal.invalid");
  // "/.//other.site" turns into "//other.site" here, so look again at the result.
  const safe = url.origin === "http://portal.invalid" && !url.pathname.startsWith("//") && !["/login", "/set-password"].includes(url.pathname);
  return safe ? url.pathname + url.search : "/";
}
