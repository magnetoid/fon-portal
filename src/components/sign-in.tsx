"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { setPassword, signIn } from "@/app/login/actions";
import { Logo } from "./logo";

export function Page({ title, children }: { title: string; children: ReactNode }) {
  return <main id="content" tabIndex={-1} className="sign-in"><Logo large /><h1>{title}</h1>{children}</main>;
}

export function SignInForm({ next, noAccess }: { next: string; noAccess: boolean }) {
  const [answer, send, busy] = useActionState(signIn, null);
  const error = answer?.error ?? (noAccess ? "You do not have access to the portal. Ask an administrator." : "");
  return (
    <Page title="Sign in">
      <form action={send}>
        <input type="hidden" name="next" value={next} />
        <label className="field"><span>Email</span><input name="email" type="email" autoComplete="username" required defaultValue={answer?.email} key={answer?.email} /></label>
        <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label>
        {error ? <p role="alert" className="field-error">{error}</p> : null}
        <button className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
      <p>Forgot your password? Ask an administrator for a new link, or your FoN contact if you do not work at FoN.</p>
    </Page>
  );
}

export function SetPasswordForm() {
  const [answer, send, busy] = useActionState(setPassword, null);
  // The secret stands after the # in the link, which browsers never send to a server by themselves.
  const [link, setLink] = useState("");
  useEffect(() => {
    if (!location.hash) return;
    setLink(location.hash.slice(1));
    history.replaceState(null, "", location.pathname);
  }, []);
  return (
    <Page title="Set your password">
      <form action={send}>
        <input type="hidden" name="link" value={link} />
        <label className="field"><span>New password, at least 12 characters</span><input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
        <label className="field"><span>The same password again</span><input name="again" type="password" autoComplete="new-password" minLength={12} required /></label>
        {answer?.error ? <p role="alert" className="field-error">{answer.error}</p> : null}
        <button className="button button-primary" disabled={busy}>{busy ? "Saving…" : "Save and sign in"}</button>
      </form>
    </Page>
  );
}
