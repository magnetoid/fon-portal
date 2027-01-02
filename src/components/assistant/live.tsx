"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveDraft } from "@/data/assistant-store";
import { readAnswer, type JanusChange, type JanusEvent, type JanusPlace, type JanusState, type JanusTalk, type JanusTurn, type Piece } from "@/data/janus";
import { isSignedIn } from "@/data/me";
import { Problem } from "../purchases/parts";
import { askPortal } from "../settings/google-access";
import { When } from "../shared/activity";
import { Composer } from "./composer";

const DOWN = "The portal does not answer right now. Your message is still here.";
/** Whether Janus can be asked, and the conversations of this person. Only for people who signed in. */
export function useJanus() {
  const on = isSignedIn();
  const [found, setFound] = useState<{ state: JanusState; talks: JanusTalk[] } | null>(null), [problem, setProblem] = useState("");
  const load = useCallback(async () => {
    const r = await askPortal<{ state: JanusState; talks: JanusTalk[] }>("/api/janus");
    if ("data" in r) { setFound(r.data); setProblem(""); } else setProblem(r.problem);
  }, []);
  useEffect(() => { if (on) void load(); }, [on, load]);
  return { loading: on && !found && !problem, live: !!found?.state.ready && found.state.on, state: found?.state ?? null, talks: found?.talks ?? [], problem, load };
}

const Words = ({ line }: { line: Piece[] }) => line.map((p, i) => (p.href ? <Link key={i} href={p.href}>{p.text}</Link> : p.bold ? <b key={i}>{p.text}</b> : p.text));
/** Only text, bold, lists and links into the portal. Nothing that Janus writes can load something or lead outside. */
export const Answer = ({ text }: { text: string }) => readAnswer(text).map((p, i) => (p.list ? <ul key={i} className="points">{p.lines.map((l, n) => <li key={n}><span><Words line={l} /></span></li>)}</ul> : <p key={i}><Words line={p.lines[0]} /></p>));

const LOOK = { applied: ["Saved", "badge badge-done"], failed: ["Not saved", "badge badge-blocked"], dropped: ["Not used", "badge"], saving: ["Saving…", "badge badge-in-progress"], waiting: ["Waits for you", "badge badge-review"] } as const;
function Change({ c, onDecide }: { c: JanusChange; onDecide: (yes: boolean) => Promise<void> }) {
  const [busy, setBusy] = useState(false), [label, look] = LOOK[busy ? "saving" : c.state], open = c.state === "waiting" || c.state === "failed";
  const decide = async (yes: boolean) => { setBusy(true); await onDecide(yes); setBusy(false); };
  return (
    <section className="proposal" aria-label={c.title}>
      <header><b>{c.title}</b><span className={look}>{label}</span></header>
      {c.state === "dropped" ? null : <dl className="terms">{c.lines.map((l, i) => <div key={i} className={l.from ? "changed" : undefined}><dt>{l.name}</dt><dd>{l.to || "Empty"}{l.from ? <small>Before: {l.from}</small> : null}</dd></div>)}</dl>}
      <Problem text={c.problem} />
      {open ? <div className="inline-actions wrap"><button type="button" className="button button-primary button-small" disabled={busy} onClick={() => void decide(true)}>{c.state === "failed" ? "Try again" : "Save it"}</button><button type="button" className="text-button" disabled={busy} onClick={() => void decide(false)}>Do not use it</button></div> : null}
      {c.state === "applied" && c.href ? <p><Link href={c.href}>Open it</Link></p> : null}
    </section>
  );
}

function TurnLines({ t, onAgain, onDecide }: { t: JanusTurn; onAgain: () => void; onDecide: (c: JanusChange, yes: boolean) => Promise<void> }) {
  const runs = t.state === "running";
  return (
    <>
      <li className="own"><p className="as-typed">{t.asked}</p><small><When at={t.at} /></small></li>
      <li aria-label="Janus" aria-busy={runs}>
        {t.answer ? <Answer text={t.answer} /> : null}
        {runs ? <p className="janus-step" role="status">{t.step ? `${t.step}…` : t.answer ? "Writing…" : "Thinking…"}</p> : null}
        {t.state === "stopped" ? <p className="quiet">You stopped this answer.</p> : null}
        <Problem text={t.problem} />
        {t.changes.map((c) => <Change key={c.id} c={c} onDecide={(yes) => onDecide(c, yes)} />)}
        {t.sources.length ? <p className="quiet">Looked at: {t.sources.map((s, i) => <span key={i}>{i ? ", " : ""}{s.href ? <Link href={s.href}>{s.title}</Link> : s.title}</span>)}</p> : null}
        {t.state === "failed" || t.state === "stopped" ? <button type="button" className="text-button" onClick={onAgain}>Ask again</button> : null}
        {runs ? null : <small>Janus{t.model ? ` · ${t.model}` : ""}</small>}
      </li>
    </>
  );
}

const QUICK = ["What should I do next?", "What is late this week?", "What is due today?"];
/** One conversation with Janus and the box to write in. It is the same on the page and in the small window. */
export function JanusConversation({ talk, place, label, hello, onStart, onAnswer }: { talk: string; place: JanusPlace; label: string; hello: string; /** A first message made this conversation. */ onStart: (id: string) => void; onAnswer?: () => void }) {
  const [turns, setTurns] = useState<JanusTurn[]>([]), [problem, setProblem] = useState(""), [loading, setLoading] = useState(!!talk);
  const shown = useRef(talk), heard = useRef(""), started = useRef(""), opened = useRef(false), field = useRef<HTMLTextAreaElement>(null), box = useRef<HTMLDivElement>(null), lines = useRef<HTMLOListElement>(null);
  const key = `live|${talk || "new"}`, busy = turns.at(-1)?.state === "running";
  const change = (id: string, next: (t: JanusTurn) => JanusTurn) => setTurns((all) => all.map((t) => (t.id === id ? next(t) : t)));
  const read = useCallback(async (id: string) => {
    const r = await askPortal<JanusTurn[]>(`/api/janus?talk=${id}`);
    if (shown.current !== id || heard.current === id) return;
    setLoading(false);
    if ("data" in r) { setTurns(r.data); setProblem(""); } else setProblem(r.problem);
  }, []);
  useEffect(() => {
    field.current?.focus();
    // Started here a moment ago: its lines are already on the page, even when the answer came first, or the message went out before this ran at all.
    const first = !opened.current; opened.current = true;
    if (started.current && (first || (shown.current === talk && started.current === talk))) return;
    shown.current = talk; heard.current = ""; started.current = ""; setTurns([]); setProblem(""); setLoading(!!talk);
    if (talk) void read(talk);
  }, [talk, read]);
  // An answer that started before this page was open.
  useEffect(() => {
    if (!busy || heard.current === talk) return;
    const timer = setInterval(() => void read(talk), 1500);
    return () => clearInterval(timer);
  }, [busy, talk, read]);
  // The newest question goes to the top as far as there is room, also while its answer grows, until the person scrolls.
  const follow = useRef(true), last = turns.at(-1), grown = `${last?.state} ${last?.answer.length} ${last?.changes.length}`;
  useEffect(() => { follow.current = true; }, [turns.length, talk]);
  useEffect(() => { const li = lines.current?.children[(turns.length - 1) * 2] as HTMLElement | undefined; if (follow.current && box.current && li) box.current.scrollTop = li.offsetTop; }, [turns.length, talk, grown]);

  async function ask(text: string): Promise<string> {
    if (!text.trim()) return "Write something first.";
    if (busy) return "Janus is still answering. Wait, or stop it first.";
    const id = talk || crypto.randomUUID(), turn = crypto.randomUUID();
    const r = await fetch("/api/janus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ talk: id, text, place }) }).catch(() => null);
    if (!r?.ok || !r.body) return ((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? DOWN;
    // Another conversation was opened in the meantime. This one is saved and waits there.
    if (shown.current !== talk) { onAnswer?.(); return ""; }
    shown.current = id; heard.current = id; started.current = id;
    setTurns((all) => [...all, { id: turn, asked: text.trim(), at: new Date().toISOString(), state: "running", answer: "", problem: "", model: "", sources: [], changes: [], step: "" }]);
    saveDraft(key, "");
    if (!talk) onStart(id);
    void listen(id, turn, r.body);
    return "";
  }
  async function listen(id: string, turn: string, body: ReadableStream<Uint8Array>) {
    const reader = body.getReader(), text = new TextDecoder();
    let rest = "", ended = false;
    try {
      for (let x = await reader.read(); !x.done; x = await reader.read()) {
        if (shown.current !== id) { void reader.cancel(); return; }
        const all = (rest + text.decode(x.value, { stream: true })).split("\n"); rest = all.pop()!;
        for (const l of all) if (l) {
          const e = JSON.parse(l) as JanusEvent;
          if ("end" in e) { ended = true; change(turn, () => e.end); } else change(turn, (t) => ("fresh" in e ? { ...t, answer: "" } : "step" in e ? { ...t, step: e.step } : { ...t, step: "", answer: t.answer + e.text }));
        }
      }
    } catch { /* The connection broke. What was saved is read below. */ }
    if (heard.current === id) heard.current = "";
    if (!ended && shown.current === id) await read(id);
    onAnswer?.();
  }
  async function stop() {
    const r = await askPortal("/api/janus/stop", "POST", { talk });
    setProblem("problem" in r ? r.problem : "");
  }
  async function decide(turn: string, c: JanusChange, yes: boolean) {
    const r = await askPortal<Pick<JanusChange, "state" | "problem">>("/api/janus/decide", "POST", { id: c.id, yes });
    change(turn, (t) => ({ ...t, changes: t.changes.map((x) => (x.id === c.id ? { ...x, ...("data" in r ? r.data : { problem: r.problem }) } : x)) }));
    // The other screens look for what is new, as when somebody comes back to the window.
    if ("data" in r && yes) window.dispatchEvent(new Event("focus"));
  }
  const send = (text: string) => void ask(text).then(setProblem);
  return (
    <>
      <div className="janus-talk assistant-talk" ref={box} onWheel={() => { follow.current = false; }} onTouchMove={() => { follow.current = false; }} onKeyDown={() => { follow.current = false; }}>
        {turns.length || talk ? null : (
          <div className="assistant-start">
            <b>{hello}</b>
            <p>I read what you may read in the portal. When something should change, I prepare it, and you save it or not.</p>
            <div className="inline-actions wrap">{QUICK.map((q) => <button key={q} type="button" className="button button-small" onClick={() => send(q)}>{q}</button>)}</div>
          </div>
        )}
        {loading && !problem ? <p className="quiet">One moment…</p> : null}
        <ol ref={lines} className="assistant-lines">{turns.map((t) => <TurnLines key={t.id} t={t} onAgain={() => send(t.asked)} onDecide={(c, yes) => decide(t.id, c, yes)} />)}</ol>
        <Problem text={problem} />
      </div>
      <Composer key={key} id={key} label={label} field={field} attach={false} onSend={ask} onStop={busy ? () => void stop() : undefined} />
    </>
  );
}
