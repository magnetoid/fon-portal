"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { forgetBusiness, syncBusiness } from "@/data/business-sync";
import { forgetChat, syncChat } from "@/data/chat-sync";
import { syncEvents } from "@/data/events-sync";
import { syncFeedback } from "@/data/feedback-sync";
import { signInAs, stillOpen, type Me } from "@/data/me";
import { keepProfile } from "@/data/people-store";
import { forgetPeople, syncPeople } from "@/data/people-sync";
import { syncPages } from "@/data/pages-sync";
import { closeSaveNotice, useSaveAgain, useSaveNotice } from "@/data/record-sync";
import { forgetReports, syncReports } from "@/data/reports-sync";
import { syncSettings } from "@/data/settings-sync";
import { forgetSetup, syncSetup } from "@/data/setup-sync";
import { syncWork } from "@/data/work-sync";

/** The last person on this device, for Show day without a network. The server still decides everything it is asked. */
const KEY = "fon-me-v1";
function remembered(): Me | null {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? "null") as Me | null;
    return m?.id && Array.isArray(m.events) && Array.isArray(m.colleagues) ? m : null;
  } catch { return null; }
}
function remember(me: Me | null) {
  try { if (me) localStorage.setItem(KEY, JSON.stringify(me)); else localStorage.removeItem(KEY); } catch { /* Blocked storage: only the offline copy misses the name. */ }
}

/** Asks once who is signed in, and again after somebody signs in or out. */
export function useSignIn(): Me | null {
  const path = usePathname() ?? "/";
  const [me, setMe] = useState<Me | null>(null);
  const door = path === "/login" || path === "/set-password" || path === "/welcome";
  const outside = path === "/website" || path.startsWith("/website/") || path === "/shared-page" || path === "/shared" || path === "/my-portal";
  useEffect(() => {
    let on = true;
    const now = (next: Me | null) => {
      if (!on) return;
      signInAs(next);
      if (next) keepProfile(next);
      setMe(next);
    };
    if (door) { remember(null); forgetChat(); forgetBusiness(); forgetPeople(); forgetSetup(); forgetReports(); now(null); }
    else if (!outside) {
      fetch("/api/me").then(async (r) => {
        if (!r.ok && r.status !== 401) throw new Error("no answer");
        const found = r.ok ? ((await r.json()) as Me | null) : null;
        const next = found?.id ? found : null;
        remember(next);
        now(next);
      }).catch(() => { const last = remembered(); now(last && stillOpen(last)); });
    }
    return () => { on = false; };
  }, [door, outside]);
  const id = me?.id;
  useEffect(() => {
    if (!id) return;
    const stops = [syncEvents(id), syncWork(id), syncSettings(id), syncSetup(id), syncFeedback(id), syncPages(id), syncChat(id), syncBusiness(id), syncPeople(id), syncReports(id)];
    return () => stops.forEach((stop) => stop());
  }, [id]);
  // A page that stays open over the last day starts again, so nothing of that event stays on the screen.
  useEffect(() => {
    // When the clock of this computer is ahead, the server was right, and this must not go in circles.
    if (!me?.events.some((e) => e.until) || stillOpen(me) !== me) return;
    const look = setInterval(() => { if (stillOpen(me) !== me && navigator.onLine) location.reload(); }, 60_000);
    return () => clearInterval(look);
  }, [me]);
  return me;
}

/** Says that something was not saved, until the person has read it. */
export function SaveNotice() {
  const text = useSaveNotice(), putBack = useSaveAgain();
  if (!text) return null;
  return <div className="returned" role="alert"><p>{text}</p>{putBack ? <button type="button" className="text-button" onClick={putBack}>Put mine back</button> : null}<button type="button" className="text-button" onClick={closeSaveNotice}>Close</button></div>;
}
