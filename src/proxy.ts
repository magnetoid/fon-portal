import { NextResponse, type NextRequest } from "next/server";
import { connect, pageAfter, settings, whoIs } from "@/lib/supabase";

/** Pages for people without a sign-in: the website and what its visitors send, a shared page, a personal invitation, and signing in. */
const isOpen = (path: string) => path === "/website" || path.startsWith("/website/") || path === "/shared-page" || path === "/set-password" || path === "/welcome" || path === "/api/website/apply" || path === "/api/website/questions";

export async function proxy(request: NextRequest) {
  if (!settings()) return NextResponse.next();
  const { pathname, search } = request.nextUrl;
  if (isOpen(pathname)) return NextResponse.next();

  const fresh: [string, string, object][] = [];
  const client = connect({
    getAll: () => request.cookies.getAll(),
    set: (name, value, options) => { request.cookies.set(name, value); fresh.push([name, value, options]); },
  });
  const who = await whoIs(client);
  const answer = (response: NextResponse) => {
    fresh.forEach(([name, value, options]) => response.cookies.set(name, value, options));
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
  // Next.js takes a full address here and sends the visitor only the path, so the name of the container stays inside.
  const go = (to: string) => answer(NextResponse.redirect(new URL(to, request.url)));

  // People outside FoN have one page and the files on it, and staff have their own way to look at it.
  if (who.state === "guest") {
    if (["/my-portal", "/api/portal", "/api/files"].includes(pathname) || pathname.startsWith("/files/")) return answer(NextResponse.next({ request }));
    return pathname.startsWith("/api/") ? answer(NextResponse.json({ error: "Sign in first." }, { status: 401 })) : go("/my-portal");
  }
  if (who.state === "in" && pathname === "/my-portal") return go("/portal");
  if (pathname === "/login") return who.state === "in" ? go(pageAfter(request.nextUrl.searchParams.get("next"))) : answer(NextResponse.next({ request }));
  if (who.state === "in") return answer(NextResponse.next({ request }));
  if (who.state === "down") return answer(new NextResponse("Sign-in does not answer right now. Try again in a minute.", { status: 503, headers: { "Retry-After": "60" } }));
  if (pathname.startsWith("/api/")) return answer(NextResponse.json({ error: "Sign in first." }, { status: 401 }));
  const query = new URLSearchParams();
  if (who.state === "no-access") query.set("why", "no-access");
  if (pathname !== "/") query.set("next", pathname + search);
  return go(`/login${query.size ? `?${query}` : ""}`);
}

export const config = { matcher: ["/((?!_next/static/|_next/image|sw\\.js$).*)"] };
