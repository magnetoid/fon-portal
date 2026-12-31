"use client";

import Link from "next/link";
import { useState } from "react";
import { DAYS, KINDS, mustAsk, type Kind } from "@/data/cookies";
import { saveCookies, useCookies } from "@/data/cookies-store";
import { useNow } from "@/data/production-store";
import { longDate } from "@/data/website";
import { Heading } from "./parts";

const ALL = { stats: true, ads: true };
const NONE = { stats: false, ads: false };

/** Asks once. Yes and no are equally easy, and nothing is ticked before. */
export function CookieNotice() {
  const c = useCookies();
  const now = useNow();
  // The server and the first paint do not know the answer yet, so they do not ask.
  if (!now || !mustAsk(c, now)) return null;
  return (
    <section aria-label="Cookies" className="site-cookies">
      <h2>May we count your visit?</h2>
      <p>We would like to use cookies for statistics and advertising. The website works the same without them.</p>
      <div className="site-actions">
        <button type="button" className="site-button" onClick={() => saveCookies(ALL)}>Yes, all</button>
        <button type="button" className="site-button" onClick={() => saveCookies(NONE)}>Only necessary</button>
        <Link href="/website/cookies">Choose</Link>
      </div>
    </section>
  );
}

export function CookiesPage() {
  const c = useCookies();
  const now = useNow();
  const known = !!now && !mustAsk(c, now);
  return (
    <div className="site-body">
      <Heading kicker="Your choice" title="Cookies"><p>You can change this at any time. The website works the same either way.</p></Heading>
      <div className="site-split">
        <CookieForm key={known ? c!.at : ""} saved={known ? c! : NONE} at={known ? c!.at : ""} />
        <section aria-label="What stays in your browser" className="site-text">
          <h2>What stays in your browser</h2>
          <p>Always, because the website needs it: this choice, a job application you have started but not sent, and the key of a conversation with us.</p>
          <p>Right now this website measures nothing. Your answer counts from the day it starts to.</p>
          <p>We ask again after {DAYS} days, or when the list changes.</p>
        </section>
      </div>
    </div>
  );
}

function CookieForm({ saved, at }: { saved: Record<Kind, boolean>; at: string }) {
  const [r, setR] = useState<Record<Kind, boolean>>({ stats: saved.stats, ads: saved.ads });
  return (
    <section aria-label="Your cookies" className="site-form">
      <h2>Your cookies</h2>
      <form onSubmit={(e) => { e.preventDefault(); saveCookies(r); }}>
        <label className="site-check"><input type="checkbox" checked disabled /><span>Necessary<small>Always on.</small></span></label>
        {KINDS.map((k) => <label key={k.id} className="site-check"><input type="checkbox" checked={r[k.id]} onChange={(e) => setR({ ...r, [k.id]: e.target.checked })} /><span>{k.label}<small>{k.text}</small></span></label>)}
        <div className="site-actions"><button className="site-button">Save my choice</button></div>
      </form>
      <p role="status" className="site-small">{at ? `Saved on ${longDate(at.slice(0, 10))}.` : "You have not chosen yet, so everything except the necessary is off."}</p>
    </section>
  );
}
