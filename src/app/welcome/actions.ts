"use server";

import { createHash } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { blocked, failed } from "@/lib/attempts";
import { asOutside, drawPage, type Loaded } from "@/lib/outside";
import { connect, settings, whoIs } from "@/lib/supabase";

/** What the link opens. Only somebody with both the link and the email it was made for gets this. */
export type Opened = { purpose: "invitation" | "password"; known: boolean; title: string; role: string; episode: string; contact: string };
export type Welcome = { error: string; email: string; opened: Opened | null };
const text = (form: FormData, name: string) => { const v = form.get(name); return typeof v === "string" ? v : ""; };
const DOWN = "This does not answer right now. Try again in a minute.", LATER = "Too many tries. Wait 15 minutes, then try again.";

/** First the email, then the password. The link stays in the page and is checked again each time. */
export async function welcome(before: Welcome | null, form: FormData): Promise<Welcome> {
  const db = asOutside(), email = text(form, "email").trim().toLowerCase(), password = text(form, "password"), again = form.get("again");
  let opened = before?.opened ?? null;
  const no = (error: string): Welcome => ({ error, email, opened });
  if (!settings() || !db) return no("Portals for people outside are not switched on here yet.");
  if (!/^[\w-]{43}$/.test(text(form, "link"))) return no("This link is not complete. Open it again, or ask your FoN contact for a new one.");
  if (!email) return no("Enter the email address this link was sent to.");
  // As in login/actions.ts: the last address is the one our own web server saw.
  const address = (await headers()).get(process.env.VISITOR_ADDRESS_HEADER || "x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown", key = `welcome ${address}`;
  if (blocked(key, 30)) return no(LATER);
  failed(key);
  const hash = createHash("sha256").update(text(form, "link")).digest("hex");
  const look = await db.rpc("outside_look", { hash, mail: email });
  if (look.error) { opened = null; return no(/^PT4/.test(look.error.code) ? look.error.message : DOWN); }
  const l = look.data as Loaded & { purpose: Opened["purpose"]; access: string; known: boolean };
  const place = drawPage(l, l.access).places.find((p) => p.id === l.access);
  if (!place) { opened = null; return no("This work is not open any more. Ask your FoN contact."); }
  const first = !opened;
  opened = { purpose: l.purpose, known: l.known, title: place.title, role: place.role, episode: place.episode, contact: place.contact };
  if (first || !form.has("password")) return no("");

  const signsIn = l.known && l.purpose === "invitation";
  if (!signsIn) {
    if (password !== again) return no("The two passwords are not the same.");
    const made = await db.rpc("outside_enter", { hash, mail: email, secret: password });
    if (made.error) return no(/^PT4/.test(made.error.code) ? made.error.message : DOWN);
  } else if (blocked(`${address} ${email}`) || blocked(email, 100)) return no(LATER);
  const jar = await cookies();
  const client = connect({ getAll: () => jar.getAll(), set: (n, v, o) => void jar.set(n, v, o) }, address === "unknown" ? {} : { "X-Client-IP": address });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    // The password is saved already, so the usual sign-in page works from here.
    if (!signsIn) redirect("/login");
    if (!error.status || error.status >= 500 || error.status === 429) return no(DOWN);
    failed(`${address} ${email}`);
    failed(email);
    return no("The password is not right. If you forgot it, ask your FoN contact for a new link.");
  }
  if (signsIn) {
    const who = await whoIs(client), done = who.state === "guest" ? await db.rpc("outside_accept", { guest: who.id, hash }) : null;
    if (!done || done.error) return no(done?.error && /^PT4/.test(done.error.code) ? done.error.message : DOWN);
  }
  redirect(`/my-portal?open=${l.access}`);
}
