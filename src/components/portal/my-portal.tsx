"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";
import { roleLabel, type Draft } from "@/data/portal";
import type { GuestPage } from "@/lib/outside";
import { Logo } from "../logo";
import { TabRow } from "../tab-row";
import { Toasts } from "../toast";
import { dateText } from "../purchases/parts";
import { DeskProvider, type Desk } from "./desk";
import { PortalPage } from "./portal-page";

const DOWN = "Your portal does not answer right now. Check your connection and try again.";
const MINUTE = 60_000, PAUSE = 800;
async function ask(url: string, body?: object, keepalive = false): Promise<{ page?: GuestPage; problem: string }> {
  try {
    const r = await fetch(url, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });
    // Signed out somewhere else, or the access of this person has ended.
    if (r.status === 401) { location.assign("/login"); return { problem: "Sign in first." }; }
    const x = await r.json() as GuestPage & { error?: string };
    return r.ok ? { page: x.places && x, problem: "" } : { problem: x.error ?? DOWN };
  } catch { return { problem: DOWN }; }
}

/** The page of somebody outside FoN. The server draws `view`, and nothing else about FoN ever reaches this browser. */
export function MyPortal() {
  const open = useSearchParams().get("open") ?? "";
  const [page, setPage] = useState<GuestPage | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  /** Goes up with every answer, so that an older page never covers a newer one. */
  const turn = useRef(0), sending = useRef(false), wanted = useRef(open);
  wanted.current = open;
  const load = useCallback(async () => {
    const mine = ++turn.current, x = await ask(`/api/portal?open=${encodeURIComponent(wanted.current)}`);
    if (mine !== turn.current) return;
    if (x.page) setPage(x.page);
    setProblem(x.problem);
  }, []);
  useEffect(() => { void load(); }, [open, load]);
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible" && !sending.current) void load(); };
    const timer = setInterval(again, MINUTE);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", again); };
  }, [load]);

  /** The last draft of each role that is not saved yet. */
  const drafts = useRef(new Map<string, Draft>()), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = useCallback((leaving = false) => {
    clearTimeout(timer.current);
    for (const [id, draft] of drafts.current) { drafts.current.delete(id); void ask("/api/portal", { draft }, leaving).then((x) => setProblem(x.problem)); }
  }, []);
  useEffect(() => {
    const leave = () => flush(true);
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, [flush]);

  const access = page?.view?.id ?? "";
  const desk = useMemo<Desk>(() => ({
    send: async (name, _target, input) => {
      if (sending.current) return "The last answer is still being sent. Wait a moment.";
      sending.current = true;
      setBusy(true);
      // The application itself is sent now, so its draft must not come after it.
      if (name === "apply") { clearTimeout(timer.current); drafts.current.clear(); }
      const mine = ++turn.current, x = await ask("/api/portal", { access, do: name, input });
      sending.current = false;
      setBusy(false);
      if (x.page && mine === turn.current) setPage(x.page); else void load();
      return x.problem;
    },
    keep: (draft) => { drafts.current.set(draft.vacancyId, draft); clearTimeout(timer.current); timer.current = setTimeout(flush, PAUSE); },
  }), [access, load, flush]);

  const active = page?.places.filter((p) => p.state === "active") ?? [], view = page?.view;
  return (
    <div className="guest">
      <header className="guest-bar"><Logo /><span className="guest-name">{page?.name}</span><form action={signOut}><button className="button button-small">Sign out</button></form></header>
      <main id="content" tabIndex={-1} className="page">
        <div className="work portal">
          {problem ? <p className="returned" role="alert">{problem}</p> : null}
          <p className="sr-only" role="status">{busy ? "Sending…" : ""}</p>
          {active.length > 1 ? <TabRow className="people-nav" label="My events">{active.map((p) => <Link key={p.id} href={`/my-portal?open=${p.id}`} aria-current={p.id === view?.id ? "page" : undefined}>{p.episode} · {roleLabel(p.role)}{active.filter((x) => x.episode === p.episode && x.role === p.role).length < 2 ? "" : ` · ${p.title}`}</Link>)}</TabRow> : null}
          {page?.places.filter((p) => p.state === "invited").map((p) => <section key={p.id} className="panel" aria-label="Invitation"><h2>You are invited</h2><p>{p.title}, {roleLabel(p.role)} at {p.episode}. Open the link that {p.contact} sends you, until {dateText(p.until)}.</p></section>)}
          {view ? <DeskProvider value={desk}><div aria-busy={busy}><PortalPage key={view.id} view={view} /></div></DeskProvider>
            : !page ? problem ? <button type="button" className="button" onClick={() => void load()}>Try again</button> : <p className="quiet">One moment…</p>
            : open ? <div className="notice"><h1>You do not have access to this</h1><p>It does not exist, or it is not yours. Ask your FoN contact if you expected to see it.</p><Link href="/my-portal" className="button">My portal</Link></div>
            : <div className="notice"><h1>Welcome</h1><p>Nothing is open for you right now.</p></div>}
        </div>
      </main>
      <Toasts />
    </div>
  );
}
