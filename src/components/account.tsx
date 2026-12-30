"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";
import { isStaff, mayOpen, ROLES } from "@/data/dashboard";
import type { Context } from "@/data/feedback";
import { useFeedback } from "@/data/feedback-store";
import { usePeople } from "@/data/people-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID } from "@/data/work";
import { canCapture, takePicture } from "./feedback/capture";
import { Report } from "./feedback/report";
import { logStep, recent, startWatching } from "./feedback/watch";
import { Avatar } from "./people/photo";
import { useWorkspace } from "./workspace";

type Me = { name: string; title?: string; isAdmin?: boolean };

/** The menu of the person: who they are, their settings, feedback, and the way out when sign-in is switched on. */
export function Account() {
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<{ context: Context; picture: Blob | null } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const path = usePathname();
  const { episodeId, roleId } = useWorkspace();
  const scopes = useScopes();
  const waiting = useFeedback().filter((f) => !f.done).length;
  const sample = usePeople().find((p) => p.id === CURRENT_PERSON_ID);
  const staff = isStaff(roleId);
  const role = ROLES.find((r) => r.id === roleId)?.label ?? "";
  const name = me?.name ?? sample?.name ?? "You";

  useEffect(() => {
    startWatching();
    let on = true;
    fetch("/api/me").then((r) => (r.ok ? r.json() : null)).then((x) => { if (on && x?.name) setMe(x); }).catch(() => {});
    return () => { on = false; };
  }, []);
  useEffect(() => { setOpen(false); logStep(`Opened ${path}`); }, [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);

  async function give() {
    const context: Context = {
      path: location.pathname + location.search, title: document.title.replace(" · FoN Portal", ""), dialog: document.querySelector("dialog[open]")?.getAttribute("aria-label") ?? "",
      episode: scopes.find((s) => s.id === episodeId)?.label ?? "All operations", role, person: me?.name ?? "", browser: navigator.userAgent, screen: `${innerWidth} × ${innerHeight}`,
      language: navigator.language, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...recent(),
    };
    setOpen(false);
    setReport({ context, picture: canCapture() ? await takePicture() : null });
  }

  return (
    <div className="account" ref={box}>
      <button ref={button} type="button" className="account-button" aria-expanded={open} aria-controls="account-menu" aria-label={`Your menu, ${name}`} onClick={() => setOpen(!open)}>
        <Avatar person={{ name, photo: me ? undefined : sample?.photo }} /><span>{name}</span>
      </button>
      {open ? (
        <div id="account-menu" className="account-menu">
          <div className="account-who">
            <b>{name}</b>
            <small>{me ? [me.title, me.isAdmin ? "Administrator" : ""].filter(Boolean).join(" · ") || "Signed in" : "Sample person. Sign-in is off here."}</small>
            <small>Previewing as {role}</small>
          </div>
          <nav aria-label="Your menu" onClick={() => setOpen(false)}>
            {staff ? <><Link href="/profile">Personal settings</Link><Link href="/my-work">My Work</Link></> : null}
            {mayOpen(roleId, "/settings") ? <Link href="/settings">Workspace settings</Link> : null}
          </nav>
          <div className="account-part">
            <button type="button" onClick={() => void give()}>Give feedback</button>
            <small>Takes a picture of this screen and notes any errors.</small>
            {staff ? <Link href="/feedback" onClick={() => setOpen(false)}>All feedback{waiting ? ` (${waiting})` : ""}</Link> : null}
          </div>
          {me ? <form action={signOut} className="account-part"><button>Sign out</button></form> : null}
        </div>
      ) : null}
      {report ? <Report context={report.context} first={report.picture} onClose={() => { setReport(null); button.current?.focus(); }} /> : null}
    </div>
  );
}
