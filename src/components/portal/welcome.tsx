"use client";

import { useActionState, useEffect, useState } from "react";
import { welcome } from "@/app/welcome/actions";
import { roleLabel, type Role } from "@/data/portal";
import { Page } from "../sign-in";

/** Opens a personal link. Nothing about the person or their work shows before the email fits. */
export function WelcomeForm() {
  const [answer, send, busy] = useActionState(welcome, null);
  // As on the page for staff: what stands after the # never reaches a server by itself.
  const [link, setLink] = useState("");
  useEffect(() => {
    if (!location.hash) return;
    setLink(location.hash.slice(1));
    history.replaceState(null, "", location.pathname);
  }, []);
  const x = answer?.opened, signsIn = x?.known && x.purpose === "invitation";
  return (
    <Page title={!x ? "Open your link" : x.purpose === "password" ? "Set a new password" : "You are invited"}>
      {!x ? <p>Enter the email address this link was sent to.</p> : x.purpose === "password" ? null : <p>{x.title}, {roleLabel(x.role as Role)} at {x.episode}. Your FoN contact is {x.contact}.</p>}
      <form action={send}>
        <input type="hidden" name="link" value={link} />
        <label className="field"><span>Email</span><input name="email" type="email" autoComplete="username" required readOnly={!!x} defaultValue={answer?.email} key={answer?.email} /></label>
        {!x ? null : signsIn ? <label className="field"><span>Your password</span><input name="password" type="password" autoComplete="current-password" required /></label> : <>
          <label className="field"><span>New password, at least 12 characters</span><input name="password" type="password" autoComplete="new-password" minLength={12} required /></label>
          <label className="field"><span>The same password again</span><input name="again" type="password" autoComplete="new-password" minLength={12} required /></label>
        </>}
        {answer?.error ? <p role="alert" className="field-error">{answer.error}</p> : null}
        <button className="button button-primary" disabled={busy}>{busy ? "One moment…" : !x ? "Continue" : signsIn ? "Sign in and accept" : x.purpose === "password" ? "Save and sign in" : "Accept and sign in"}</button>
      </form>
      {signsIn ? <p>You already have a FoN portal, so this work is added to it.</p> : null}
    </Page>
  );
}
