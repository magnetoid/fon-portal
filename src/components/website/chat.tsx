"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { changeService, useService } from "@/data/marketing-store";
import { useNow } from "@/data/production-store";
import { ask, isOpenNow } from "@/data/service";
import { useSettings } from "@/data/settings-store";
import { bySlug, factsOf, listed } from "@/data/website";
import { useWebsite } from "@/data/website-store";
import { useToday } from "@/data/work-store";

const QUICK = ["Date and place", "Tickets", "Lineup"];
const OTHER = "other";
/** Questions of visitors. Every event has its own thread, so an answer about one event never lands in a talk about another. */
export function SiteChat() {
  const s = useWebsite();
  const service = useService();
  const { knowledge } = useSettings();
  const today = useToday();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState("");
  const [threads, setThreads] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const talk = useRef<HTMLOListElement>(null);
  const slug = usePathname().match(/^\/website\/events\/([^/]+)/)?.[1];
  const here = slug ? bySlug(s, slug, today) : undefined;
  const events = listed(s, today).filter((e) => e.stage === "event");
  const event = here ?? events.find((e) => e.id === picked);
  const about = event?.id ?? (picked === OTHER ? OTHER : "");
  const c = service.conversations.find((x) => x.id === threads[about]);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  useEffect(() => { talk.current?.lastElementChild?.scrollIntoView?.({ block: "nearest" }); }, [c?.lines.length]);

  function send(question: string) {
    let id = "";
    const scope = event ? event.scope || "company" : about ? "company" : "";
    const no = changeService((x, act) => {
      const next = ask(x, [...knowledge, ...(event ? factsOf(event) : [])], { id: threads[about] ?? "", scope, guest: "Website visitor", inbox: "Website live chat", text: question, page: event ? `${event.c.name}, version ${event.n}` : "Shared pages" }, act);
      if (typeof next !== "string") id = threads[about] ?? next.conversations.at(-1)!.id;
      return next;
    });
    setProblem(no);
    if (!no) { setThreads({ ...threads, [about]: id }); setText(""); field.current?.focus(); }
  }
  const close = () => { setOpen(false); button.current?.focus(); };
  const hours = service.hours;
  return (
    <div className="site-chat" onKeyDown={(e) => e.key === "Escape" && open && close()}>
      {open ? (
        <section aria-label="Ask us" className="site-chat-box">
          <header><h2>Ask {event ? event.c.name : "us"}</h2><button type="button" onClick={close}>Close</button></header>
          {here ? null : <label>What is it about?<select value={picked} onChange={(e) => { setPicked(e.target.value); setProblem(""); }}><option value="">Choose</option>{events.map((e) => <option key={e.id} value={e.id}>{e.c.name}</option>)}<option value={OTHER}>Something else</option></select></label>}
          <ol ref={talk} aria-live="polite">
            <li>Hello. A computer answers first, from what is on this website. A person takes over when it does not know.</li>
            {c?.lines.map((l, i) => <li key={i} className={l.from === "guest" ? "own" : undefined}>{l.text}</li>)}
          </ol>
          {event && !c ? <div className="site-quick">{QUICK.map((q) => <button key={q} type="button" onClick={() => send(q)}>{q}</button>)}</div> : null}
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); send(text); }} noValidate>
            <label>Your question<input ref={field} value={text} onChange={(e) => setText(e.target.value)} /></label>
            {problem ? <p role="alert">{problem}</p> : null}
            <button className="site-button">Send</button>
          </form>
          <p className="site-small">{now && isOpenNow(service, new Date(now).getHours()) ? "Our team is here now." : `Our team answers from ${hours.from}:00 to ${hours.to}:00.`} Please leave out card numbers and passwords.</p>
        </section>
      ) : null}
      <button ref={button} type="button" className="site-button yellow" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>Ask us</button>
    </div>
  );
}
