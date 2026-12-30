"use client";

import { useEffect, useState } from "react";
import { signOut } from "@/app/login/actions";

/** The signed-in person and the way out. Shows nothing while sign-in is not switched on. */
export function Account() {
  const [name, setName] = useState("");
  useEffect(() => {
    let on = true;
    fetch("/api/me").then((r) => (r.ok ? r.json() : null)).then((me) => { if (on && me?.name) setName(me.name); }).catch(() => {});
    return () => { on = false; };
  }, []);
  if (!name) return null;
  return <form action={signOut} className="account"><span>{name}</span><button className="button">Sign out</button></form>;
}
