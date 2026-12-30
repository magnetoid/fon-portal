"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { closeEventNotice, syncEvents, useEventNotice } from "@/data/events-sync";
import { signInAs, type Me } from "@/data/me";
import { keepProfile } from "@/data/people-store";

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
  const door = path === "/login" || path === "/set-password";
  const outside = path === "/website" || path.startsWith("/website/") || path === "/shared-page";
  useEffect(() => {
    let on = true;
    const now = (next: Me | null) => {
      if (!on) return;
      signInAs(next);
      if (next) keepProfile(next);
      setMe(next);
    };
    if (door) { remember(null); now(null); }
    else if (!outside) {
      fetch("/api/me").then(async (r) => {
        if (!r.ok && r.status !== 401) throw new Error("no answer");
        const found = r.ok ? ((await r.json()) as Me | null) : null;
        const next = found?.id ? found : null;
        remember(next);
        now(next);
      }).catch(() => now(remembered()));
    }
    return () => { on = false; };
  }, [door, outside]);
  const id = me?.id;
  useEffect(() => (id ? syncEvents(id) : undefined), [id]);
  return me;
}

/** Says that an event was not saved, until the person has read it. */
export function EventNotice() {
  const text = useEventNotice();
  if (!text) return null;
  return <div className="returned" role="alert"><p>{text}</p><button type="button" className="text-button" onClick={closeEventNotice}>Close</button></div>;
}
