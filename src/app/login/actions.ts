"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { blocked, failed, passed } from "@/lib/attempts";
import { connect, pageAfter, settings, whoIs } from "@/lib/supabase";

export type Answer = { error: string; email?: string } | null;
const text = (form: FormData, name: string) => { const v = form.get(name); return typeof v === "string" ? v : ""; };

async function open() {
  // The last address is the one our own web server saw. The ones before it can be made up by the visitor.
  // Behind two web servers the second one hides the visitor, so the first one passes the address in a header of its own.
  const address = (await headers()).get(process.env.VISITOR_ADDRESS_HEADER || "x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  const jar = await cookies();
  return { address, client: connect({ getAll: () => jar.getAll(), set: (n, v, o) => void jar.set(n, v, o) }, address === "unknown" ? {} : { "X-Client-IP": address }) };
}

export async function signIn(_: Answer, form: FormData): Promise<Answer> {
  if (!settings()) redirect("/");
  const email = text(form, "email").trim().toLowerCase(), password = text(form, "password");
  if (!email || !password) return { error: "Enter your email and password.", email };
  const { address, client } = await open();
  const key = `${address} ${email}`;
  // The second limit is for guessing one person's password from many addresses.
  if (blocked(key) || blocked(email, 100)) return { error: "Too many tries. Wait 15 minutes, then try again.", email };
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.status === 429) return { error: "Too many tries. Wait a few minutes, then try again.", email };
    if (!error.status || error.status >= 500) return { error: "Sign-in does not answer right now. Try again in a minute.", email };
    failed(key);
    failed(email);
    // The same words for a wrong password and an unknown email, so nobody can find out who works here.
    return { error: "The email or password is not right.", email };
  }
  passed(key);
  passed(email);
  const { state } = await whoIs(client);
  if (state === "guest") redirect("/my-portal");
  if (state === "no-access") {
    await client.auth.signOut({ scope: "local" });
    return { error: "You do not have access to the portal. Ask an administrator.", email };
  }
  redirect(pageAfter(text(form, "next")));
}

export async function setPassword(_: Answer, form: FormData): Promise<Answer> {
  if (!settings()) redirect("/");
  const password = text(form, "password");
  const [type, token] = text(form, "link").split(".");
  if ((type !== "invite" && type !== "recovery") || !token) return { error: "This link is not complete. Open it again, or ask an administrator for a new one." };
  // Checked before the link is used, because it works only once.
  if (password.length < 12) return { error: "Use at least 12 characters." };
  if (new TextEncoder().encode(password).length > 72) return { error: "This password is too long. Use at most 72 characters." };
  if (password !== text(form, "again")) return { error: "The two passwords are not the same." };
  const { client } = await open();
  const used = await client.auth.verifyOtp({ token_hash: token, type });
  if (used.error) return { error: !used.error.status || used.error.status >= 500 ? "Sign-in does not answer right now. Try again in a minute." : "This link was used already or is too old. Ask an administrator for a new one." };
  const { error } = await client.auth.updateUser({ password });
  if (error && error.code !== "same_password") {
    await client.auth.signOut({ scope: "local" });
    return { error: "The password was not saved. Ask an administrator for a new link." };
  }
  // Whoever was signed in with the old password is out.
  await client.auth.signOut({ scope: "others" });
  redirect("/");
}

export async function signOut() {
  if (settings()) await (await open()).client.auth.signOut({ scope: "local" });
  redirect("/login");
}
