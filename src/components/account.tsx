"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";
import { isStaff, mayOpen, ROLES } from "@/data/dashboard";
import type { Context } from "@/data/feedback";
import { useFeedback } from "@/data/feedback-store";
import { topicFor } from "@/data/help";
import { usePeople } from "@/data/people-store";
import { setTheme, useTheme } from "@/data/theme";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID } from "@/data/work";
import { picturePage } from "./feedback/capture";
import { Report } from "./feedback/report";
import { logStep, recent, startWatching } from "./feedback/watch";
import { useTopics } from "./help/help";
import { Avatar } from "./people/photo";
import { useWorkspace } from "./workspace";

/** The menu of the person: who they are, their settings, feedback, and the way out when sign-in is switched on. */
export function Account() {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<{ context: Context; picture: Promise<Blob | null> } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const path = usePathname();
  const { me, mayPreview, episodeId, roleId } = useWorkspace();
  const scopes = useScopes();
  const waiting = useFeedback().filter((f) => !f.done).length;
  const profile = usePeople().find((p) => p.id === CURRENT_PERSON_ID);
  const dark = useTheme() === "dark";
  const staff = isStaff(roleId);
  const topics = useTopics();
  // Read only while the menu is open, so the address is the one of this moment.
  const here = open ? topicFor(topics, path, new URLSearchParams(location.search).get("view")) : undefined;
  const role = ROLES.find((r) => r.id === roleId)?.label ?? "";
  const name = me?.name ?? profile?.name ?? "You";

  useEffect(startWatching, []);
  useEffect(() => { setOpen(false); logStep(`Opened ${path}`); }, [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);

  function give() {
    const context: Context = {
      path: location.pathname + location.search, title: document.title.replace(" · FoN Portal", ""), dialog: document.querySelector("dialog[open]")?.getAttribute("aria-label") ?? "",
      episode: scopes.find((s) => s.id === episodeId)?.label ?? "All operations", role, person: me?.name ?? "", browser: navigator.userAgent, screen: `${innerWidth} × ${innerHeight}`,
      language: navigator.language, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...recent(),
    };
    // The page is copied right here, before the popup covers it.
    const picture = picturePage();
    setOpen(false);
    setReport({ context, picture });
  }

  return (
    <div className="account" ref={box}>
      <button ref={button} type="button" className="account-button" aria-expanded={open} aria-controls="account-menu" aria-label={`Your menu, ${name}`} onClick={() => setOpen(!open)}>
        <Avatar person={{ name, photo: profile?.photo }} /><span>{name}</span>
      </button>
      {open ? (
        <div id="account-menu" className="account-menu">
          <div className="account-who">
            <b>{name}</b>
            <small>{me ? [me.title, me.isAdmin ? "Administrator" : ""].filter(Boolean).join(" · ") || "Signed in" : "Sample person. Sign-in is off here."}</small>
            <small>{mayPreview ? `Previewing as ${role}` : role}</small>
          </div>
          <nav aria-label="Your menu" onClick={() => setOpen(false)}>
            {staff ? <><Link href="/profile">Personal settings</Link><Link href="/profile#appearance">Appearance</Link><Link href="/my-work">My Work</Link><Link href="/help">Help</Link>{here ? <Link href={`/help?topic=${here.id}`}>Help for this screen</Link> : null}<Link href="/role-guides">Guide for your role</Link></> : null}
            {mayOpen(roleId, "/settings") ? <Link href="/settings">Workspace settings</Link> : null}
          </nav>
          <div className="account-part">
            <button type="button" role="switch" aria-checked={dark} className="account-switch" onClick={() => setTheme(dark ? "light" : "dark")}>Dark mode<i aria-hidden="true" /></button>
          </div>
          <div className="account-part">
            <button type="button" onClick={give}>Give feedback</button>
            <small>Takes a picture of the whole page and notes any errors.</small>
            {staff ? <Link href="/feedback" onClick={() => setOpen(false)}>All feedback{waiting ? ` (${waiting})` : ""}</Link> : null}
          </div>
          {me ? <form action={signOut} className="account-part"><button>Sign out</button></form> : null}
        </div>
      ) : null}
      {report ? <Report context={report.context} taking={report.picture} onClose={() => { setReport(null); button.current?.focus(); }} /> : null}
    </div>
  );
}
