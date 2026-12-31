"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { changeService, useService } from "@/data/marketing-store";
import { useNow } from "@/data/production-store";
import type { VisitorTalk } from "@/data/public-site";
import { createSavedState } from "@/data/saved-state";
import { ask, isOpenNow } from "@/data/service";
import { useSettings } from "@/data/settings-store";
import { bySlug, factsOf, listed } from "@/data/website";
import { useToday } from "@/data/work-store";
import { Select } from "../select";
import { useIsReal, useSiteHours, useSiteWebsite } from "./site-data";

const QUICK = ["Date and place", "Tickets", "Lineup"];
const OTHER = "other";
type Lines = { from: string; text: string }[];
type Talk = { lines: Lines; /** The words that were typed, or a question to tap. Returns why nothing was sent. */ send: (about: string, question: string) => string | Promise<string> };

export const SiteChat = () => (useIsReal() ? <RealChat /> : <SampleChat />);

/** The sample answers in this browser, from the sample pages. */
function SampleChat() {
  const service = useService();
  const { knowledge } = useSettings();
  const s = useSiteWebsite();
  const today = useToday();
  const [threads, setThreads] = useState<Record<string, string>>({});
  return <ChatBox hours={service.hours} talkOf={(about) => ({
    lines: service.conversations.find((x) => x.id === threads[about])?.lines ?? [],
    send: (about, question) => {
      let id = "";
      const event = listed(s, today).find((e) => e.id === about), scope = event ? event.scope || "company" : about ? "company" : "";
      const no = changeService((x, act) => {
        const next = ask(x, [...knowledge, ...(event ? factsOf(event) : [])], { id: threads[about] ?? "", scope, guest: "Website visitor", inbox: "Website live chat", text: question, page: event ? `${event.c.name}, version ${event.n}` : "Shared pages" }, act);
        if (typeof next !== "string") id = threads[about] ?? next.conversations.at(-1)!.id;
        return next;
      });
      if (!no) setThreads({ ...threads, [about]: id });
      return no;
    },
  })} />;
}

/** The keys of the conversations of this visitor. Whoever has one may read that conversation, so they stay in this browser. */
const keys = createSavedState<Record<string, string>>("fon-visitor-talks-v1", {}, (x) => !!x && typeof x === "object" && Object.values(x).every((k) => typeof k === "string"));
const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const NOT_SENT = "It was not sent. Check your connection, then try again.";

/** The real website: our server answers from what is public now, and keeps the conversation for the team. */
function RealChat() {
  const mine = keys.use();
  const hours = useSiteHours();
  const [talks, setTalks] = useState<Record<string, VisitorTalk>>({});
  const [now, setNow] = useState({ about: "", open: false });
  const key = mine[now.about];
  useEffect(() => {
    if (!now.open || !key) return;
    let on = true;
    const look = () => fetch("/api/website/questions", { headers: { "X-Talk": key }, cache: "no-store" }).then(async (r) => {
      if (!on) return;
      if (r.ok) { const talk = (await r.json()) as VisitorTalk; setTalks((all) => ({ ...all, [now.about]: talk })); }
      // Older than 30 days, or taken away by the team: the next question starts a new one.
      else if (r.status === 404 && keys.get()[now.about] === key) { const { [now.about]: _gone, ...rest } = keys.get(); keys.set(rest); setTalks(({ [now.about]: _old, ...all }) => all); }
    }).catch(() => { /* The next look tries again. */ });
    void look();
    const timer = setInterval(look, 20_000);
    return () => { on = false; clearInterval(timer); };
  }, [now, key]);
  return <ChatBox hours={hours} onLook={(about, open) => { if (about !== now.about || open !== now.open) setNow({ about, open }); }} talkOf={(about) => ({
    lines: talks[about]?.lines ?? [],
    send: async (about, text) => {
      if (!text.trim()) return "Write a question.";
      const used = keys.get()[about] ?? newKey();
      try {
        const r = await fetch("/api/website/questions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: used, about, text }) });
        const answer = (await r.json()) as VisitorTalk & { error?: string };
        if (!r.ok) return answer.error || NOT_SENT;
        keys.set({ ...keys.get(), [about]: used });
        setTalks((all) => ({ ...all, [about]: answer }));
        return "";
      } catch { return NOT_SENT; }
    },
  })} />;
}

/** Questions of visitors. Every event has its own thread, so an answer about one event never lands in a talk about another. */
function ChatBox({ hours, talkOf, onLook }: { hours: { from: number; to: number } | null; talkOf: (about: string) => Talk; onLook?: (about: string, open: boolean) => void }) {
  const s = useSiteWebsite();
  const today = useToday();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState("");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const talk = useRef<HTMLOListElement>(null);
  const slug = usePathname().match(/^\/website\/events\/([^/]+)/)?.[1];
  const here = slug ? bySlug(s, slug, today) : undefined;
  const events = listed(s, today).filter((e) => e.stage === "event");
  const event = here ?? events.find((e) => e.id === picked);
  const about = event?.id ?? (picked === OTHER ? OTHER : "");
  const { lines, send: post } = talkOf(about);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  useEffect(() => { talk.current?.lastElementChild?.scrollIntoView?.({ block: "nearest" }); }, [lines.length]);
  useEffect(() => onLook?.(about, open));

  const finish = (no: string) => { setBusy(false); setProblem(no); if (!no) { setText(""); field.current?.focus(); } };
  function send(question: string) {
    if (busy) return;
    const answer = post(about, question);
    if (typeof answer === "string") return finish(answer);
    setBusy(true);
    void answer.then(finish);
  }
  const close = () => { setOpen(false); button.current?.focus(); };
  return (
    <div className="site-chat" onKeyDown={(e) => e.key === "Escape" && open && close()}>
      {open ? (
        <section aria-label="Ask us" className="site-chat-box">
          <header><h2>Ask {event ? event.c.name : "us"}</h2><button type="button" onClick={close}>Close</button></header>
          {here ? null : <label>What is it about?<Select value={picked} onChange={(e) => { setPicked(e.target.value); setProblem(""); }}><option value="">Choose</option>{events.map((e) => <option key={e.id} value={e.id}>{e.c.name}</option>)}<option value={OTHER}>Something else</option></Select></label>}
          <ol ref={talk} aria-live="polite">
            <li>Hello. A computer answers first, from what is on this website. A person takes over when it does not know.</li>
            {lines.map((l, i) => <li key={i} className={l.from === "guest" ? "own" : undefined}>{l.text}</li>)}
          </ol>
          {event && !lines.length ? <div className="site-quick">{QUICK.map((q) => <button key={q} type="button" onClick={() => send(q)}>{q}</button>)}</div> : null}
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); send(text); }} noValidate>
            <label>Your question<input ref={field} value={text} onChange={(e) => setText(e.target.value)} /></label>
            {problem ? <p role="alert">{problem}</p> : null}
            <button className="site-button" disabled={busy}>{busy ? "Sending" : "Send"}</button>
          </form>
          <p className="site-small">{!hours ? "" : now && isOpenNow({ hours }, new Date(now).getHours()) ? "Our team is here now. " : `Our team answers from ${hours.from}:00 to ${hours.to}:00. `}Please leave out card numbers and passwords.</p>
        </section>
      ) : null}
      <button ref={button} type="button" className="site-button yellow" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>Ask us</button>
    </div>
  );
}
