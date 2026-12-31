"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { changeConsent, useConsent } from "@/data/commercial-store";
import { CHANNELS, mayReceive, normalEmail, wordingOf, type Channel, type Contact } from "@/data/consent";
import { isStaff } from "@/data/dashboard";
import { placementOf } from "@/data/marketing";
import { useMarketing } from "@/data/marketing-store";
import { askForNews, askOf, channelsFor, choiceOf, confirmNews, contactByKey, LINK_DAYS, openPage, saveChoice, stopNews } from "@/data/news";
import { useScopes } from "@/data/setup-store";
import { listed } from "@/data/website";
import { useWebsite } from "@/data/website-store";
import { scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { Select } from "../select";
import { useWorkspace } from "../workspace";
import { Heading } from "./parts";
import { useIsReal } from "./site-data";

/** 128 random bits. Nobody can guess the address of another person's page. */
const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
type Letter = { to: string; subject: string; text: string; link: string };

/** Events that are still coming and that people can ask about. */
function useComing() {
  const s = useWebsite();
  const today = useToday();
  return listed(s, today).filter((e) => e.stage === "event" && e.scope && e.c.news !== "cancelled").map((e) => ({ id: e.scope, label: e.c.name }));
}

/** No email leaves this sample. Staff see what it would say. A visitor never learns if an address is known. */
function Sent({ letter, children }: { letter: Letter; children: string }) {
  const staff = isStaff(useWorkspace().roleId);
  return (
    <div role="status" className="site-sent">
      <h3>Check your email</h3>
      <p>{children}</p>
      <p className="site-small">This is a sample website, so no email is sent.</p>
      {staff ? <div className="site-letter"><small>Only staff see this. The email to {letter.to}:</small><b>{letter.subject}</b><p>{letter.text}</p>{letter.link ? <Link href={letter.link}>{letter.subject}</Link> : null}</div> : null}
    </div>
  );
}

/** `scope` is the event of the page. Without it the visitor chooses. */
export function NewsForm({ scope = "", place }: { scope?: string; place: string }) {
  const s = useConsent();
  const marketing = useMarketing();
  const coming = useComing();
  const empty = { email: "", market: "", scope: scope || "company", agreed: false };
  const [r, setR] = useState(empty);
  const [problem, setProblem] = useState("");
  const [letter, setLetter] = useState<Letter | null>(null);
  const set = (c: Partial<typeof empty>) => { setR({ ...r, ...c }); setProblem(""); };
  function send(e: FormEvent) {
    e.preventDefault();
    const key = newKey();
    // Our own links carry the number of the post or advert. It is read from this address only and kept with the answer.
    const from = placementOf(marketing, new URLSearchParams(window.location.search).get("fon") ?? "");
    const no = changeConsent((x, act) => askForNews(x, r, `Website, ${place}${from ? `, came from ${from.title} (${from.id})` : ""}`, key, { ...act, by: "party" }));
    setProblem(no);
    if (no) return;
    setLetter({ to: normalEmail(r.email), subject: "Confirm that you want our news", text: `You typed this address on our website. The link works for ${LINK_DAYS} days. If it was not you, do nothing.`, link: `/website/news?confirm=${key}` });
    setR(empty);
  }
  return (
    <section aria-label="Get our news" className="site-form">
      <h2>{scope ? "Hear about this event first" : "Get our news"}</h2>
      {letter ? <><Sent letter={letter}>{`Open the link in it to confirm. It works for ${LINK_DAYS} days. We write to you only after that.`}</Sent><button type="button" className="site-plain" onClick={() => setLetter(null)}>Use another address</button></> : (
        <form onSubmit={send} noValidate>
          <label>Email<input type="email" autoComplete="email" required value={r.email} onChange={(e) => set({ email: e.target.value })} /></label>
          {scope ? null : <label>News about<Select value={r.scope} onChange={(e) => set({ scope: e.target.value })}><option value="company">All events</option>{coming.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></label>}
          <label>Your city (optional)<input autoComplete="address-level2" value={r.market} onChange={(e) => set({ market: e.target.value })} /></label>
          <label className="site-check"><input type="checkbox" checked={r.agreed} onChange={(e) => set({ agreed: e.target.checked })} /><span>{wordingOf(s, "email").text}</span></label>
          {problem ? <p role="alert">{problem}</p> : null}
          <div className="site-actions"><button className="site-button">Sign me up</button></div>
          <p className="site-small">You can stop at any time. <Link href="/website/news">Change what you get</Link></p>
        </form>
      )}
    </section>
  );
}

/** One address for signing up, confirming and changing. The key in the link decides what is shown. */
export function NewsPage() {
  // Without letters nobody can confirm, and nobody receives anything yet.
  if (useIsReal()) return <div className="site-body"><Heading kicker="News" title="No news by email yet"><p>We do not send news at the moment. Come back to this page later.</p></Heading><p><Link className="site-button" href="/website/events">Explore events</Link></p></div>;
  return <SampleNews />;
}
function SampleNews() {
  const s = useConsent();
  const q = useSearchParams();
  const confirm = q.get("confirm") ?? "";
  const key = q.get("me") ?? confirm;
  const c = contactByKey(s, key);
  if (c) return <Choices key={c.id} c={c} />;
  if (confirm && askOf(s, confirm)) return <Confirm code={confirm} />;
  return (
    <div className="site-body">
      <Heading kicker="Stay in touch" title="News">{key ? <p role="alert">This link does not work any more. Ask for a new one here.</p> : <p>Dates, tickets and lineups, when there is something to say.</p>}</Heading>
      <div className="site-split"><NewsForm place="news page" /><AskForLink /></div>
    </div>
  );
}

function Confirm({ code }: { code: string }) {
  const s = useConsent();
  const [problem, setProblem] = useState("");
  const a = askOf(s, code)!;
  // A press, not only a visit: mail programs open links by themselves to check them.
  return (
    <div className="site-body">
      <Heading kicker="One last step" title="Is this you?"><p>{a.email} asked for our news.</p></Heading>
      {problem ? <p role="alert" className="site-note">{problem} <Link href="/website/news">Go to News</Link></p> : <p className="site-actions"><button type="button" className="site-button big" onClick={() => setProblem(changeConsent((x, act) => confirmNews(x, code, { ...act, by: "party" })))}>Yes, send me news</button></p>}
      <p>Not you? Close this page and nothing happens.</p>
    </div>
  );
}

function AskForLink() {
  const s = useConsent();
  const [email, setEmail] = useState("");
  const [problem, setProblem] = useState("");
  const [letter, setLetter] = useState<Letter | null>(null);
  function send(e: FormEvent) {
    e.preventDefault();
    const fresh = newKey();
    const no = changeConsent((x) => openPage(x, email, fresh));
    setProblem(no);
    if (no) return;
    const to = normalEmail(email);
    const known = s.contacts.find((c) => c.email === to);
    setLetter(known ? { to, subject: "Change what you get from us", text: "This link opens your own page. Do not forward it.", link: `/website/news?me=${known.key ?? fresh}` } : { to, subject: "You get no news from us", text: "Somebody typed this address on our website, but we have nothing for it.", link: "" });
  }
  return (
    <section aria-label="Change what you get" className="site-form">
      <h2>Already with us?</h2>
      {letter ? <><Sent letter={letter}>We have sent you an email about your news.</Sent><button type="button" className="site-plain" onClick={() => setLetter(null)}>Use another address</button></> : (
        <form onSubmit={send} noValidate>
          <p>We send you a link to change or stop your news. No password.</p>
          <label>Your email<input type="email" autoComplete="email" required value={email} onChange={(e) => { setEmail(e.target.value); setProblem(""); }} /></label>
          {problem ? <p role="alert">{problem}</p> : null}
          <div className="site-actions"><button className="site-button">Send me the link</button></div>
        </form>
      )}
    </section>
  );
}

function Choices({ c }: { c: Contact }) {
  const s = useConsent();
  const coming = useComing();
  const scopes = useScopes();
  const [r, setR] = useState(() => choiceOf(c));
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");
  const set = (x: Partial<typeof r>) => { setR({ ...r, ...x }); setProblem(""); setDone(""); };
  const flip = <T,>(list: T[], x: T, on: boolean) => (on ? [...list, x] : list.filter((y) => y !== x));
  const events = [{ id: "company", label: "All events" }, ...coming, ...c.interests.filter((i) => i.scope !== "company" && !coming.some((x) => x.id === i.scope)).map((i) => ({ id: i.scope, label: scopeLabel(scopes, i.scope) }))];
  const any = CHANNELS.some((x) => x.id !== "photo" && mayReceive(c, x.id));
  function save(e: FormEvent) {
    e.preventDefault();
    const no = changeConsent((x, act) => saveChoice(x, c.id, r, { ...act, by: "party" }));
    setProblem(no);
    setDone(no ? "" : "Saved. It counts from now.");
  }
  function stop() {
    const no = changeConsent((x, act) => stopNews(x, c.id, { ...act, by: "party" }));
    setProblem(no);
    if (no) return;
    setR({ ...r, channels: r.channels.filter((x) => x === "photo" && mayReceive(c, x)) });
    setDone("Stopped. We send you no more news.");
  }
  return (
    <div className="site-body">
      <Heading kicker="Your news" title="What you get"><p>{c.email}</p><p>{any ? "You get our news." : "You get no news from us."}</p></Heading>
      <div className="site-split">
        <section aria-label="Your choice" className="site-form">
          <form onSubmit={save} noValidate>
            <fieldset><legend>How</legend>{channelsFor(c).map((x) => <label key={x.id} className="site-check"><input type="checkbox" checked={r.channels.includes(x.id)} onChange={(e) => set({ channels: flip<Channel>(r.channels, x.id, e.target.checked) })} /><span>{x.label}<small>{wordingOf(s, x.id).text}</small></span></label>)}</fieldset>
            <label>Phone, only for SMS and WhatsApp<input type="tel" autoComplete="tel" placeholder="+351" value={r.phone} onChange={(e) => set({ phone: e.target.value })} /></label>
            <fieldset><legend>About</legend>{events.map((x) => <label key={x.id} className="site-check"><input type="checkbox" checked={r.scopes.includes(x.id)} onChange={(e) => set({ scopes: flip(r.scopes, x.id, e.target.checked) })} /><span>{x.label}</span></label>)}</fieldset>
            {problem ? <p role="alert">{problem}</p> : null}
            <div className="site-actions"><button className="site-button">Save</button></div>
          </form>
          <p role="status">{done}</p>
        </section>
        <section aria-label="Stop everything" className="site-text">
          <h2>Stop everything</h2>
          <p>One press stops all news by email, SMS and WhatsApp.</p>
          <p>If you buy a ticket, we still write to you about that ticket. That is not advertising.</p>
          {any ? <p><button type="button" className="site-button yellow" onClick={stop}>Stop all news</button></p> : null}
        </section>
      </div>
    </div>
  );
}
