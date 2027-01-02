"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PARTY } from "@/data/cases";
import { applyInPublic, feeText, isOpen, jobSlug, openJobs, publicJob, type Vacancy } from "@/data/hiring";
import { ADDRESS, CV_ACCEPT, cvTicket, whyNotCv } from "@/data/files";
import { changeHiring, clearJobDraft, saveJobDraft, useJobDrafts, type JobDraft, type SentCv } from "@/data/people-store";
import { upload } from "@/data/upload";
import { longDate } from "@/data/website";
import { useToday } from "@/data/work-store";
import { Heading, Paragraphs } from "./parts";
import { useSiteJobs } from "./site-data";

const datesOf = (j: Pick<Vacancy, "start" | "end">) => (j.start && j.end ? (j.start === j.end ? longDate(j.start) : `${longDate(j.start)} to ${longDate(j.end)}`) : "Dates to confirm");

export function Jobs() {
  const jobs = openJobs({ vacancies: useSiteJobs().jobs }, useToday());
  return (
    <div className="site-body">
      <Heading kicker="Behind the scenes" title="Work with us"><p>The roles we are filling right now.</p></Heading>
      <section aria-label="Open roles"><h2>Open roles</h2>
        {jobs.length ? <ul className="site-list">{jobs.map((v) => {
          const j = publicJob(v);
          return <li key={v.id}><Link href={`/website/jobs/${jobSlug(v)}`}><h3>{j.title}</h3><p>{datesOf(j)}{j.location ? <><br />{j.location}</> : null}{j.closes ? <><br />Apply by {longDate(j.closes)}</> : null}</p><span aria-hidden="true">→</span></Link></li>;
        })}</ul> : <p className="site-note">No role is open right now.</p>}
      </section>
    </div>
  );
}

export function JobPage({ code }: { code: string }) {
  const { real, jobs } = useSiteJobs();
  const today = useToday();
  const [sent, setSent] = useState<{ code: string; email: string } | null>(null);
  const v = jobs.find((x) => jobSlug(x) === code.toLowerCase());
  // Someone who has just applied keeps the confirmation, even when the role closes in the meantime.
  if (!v || (!isOpen(v, today) && !sent)) return <div className="site-body"><Heading kicker="Jobs" title="This role is not open"><p>It may be filled, or the closing date has passed.</p></Heading><p><Link className="site-button" href="/website/jobs">See open roles</Link></p></div>;
  const j = publicJob(v);
  return (
    <div className="site-body">
      <Heading kicker="Jobs" title={j.title}><p>{j.location}</p></Heading>
      <div className="site-split">
        <section aria-label="About the role" className="site-text">
          <Paragraphs text={j.description} />
          {j.requirements ? <div><h2>What you need</h2><Paragraphs text={j.requirements} /></div> : null}
          <dl className="site-facts">
            <div><dt>When</dt><dd>{datesOf(j)}</dd></div>
            {j.fee === null ? null : <div><dt>Pay</dt><dd>{feeText(j.fee, j.per)}</dd></div>}
            <div><dt>Contract</dt><dd>{j.contract}</dd></div>
            {j.closes ? <div><dt>Apply by</dt><dd>{longDate(j.closes)}</dd></div> : null}
            {j.contact ? <div><dt>Questions</dt><dd>{j.contact}</dd></div> : null}
          </dl>
          <p><Link href="/website/jobs">All open roles</Link></p>
        </section>
        {sent ? <Sent code={sent.code} email={sent.email} /> : <Apply key={v.id} v={v} real={real} questions={j.questions} onSent={(code, email) => setSent({ code, email })} />}
      </div>
    </div>
  );
}

function Sent({ code, email }: { code: string; email: string }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <section aria-label="Application sent" className="site-form">
      <h2 ref={title} tabIndex={-1}>Thank you</h2>
      <p>We have your application. Your number is <b>{code}</b>. Please write it down.</p>
      <p>The team reads it and answers to {email}.</p>
    </section>
  );
}

const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Sends the file as soon as it is chosen, so the application itself stays small. In a sample only the name is kept. */
function CvField({ job, real, file, onFile, onBusy }: { job: string; real: boolean; file?: SentCv; onFile: (file?: SentCv) => void; onBusy: (busy: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null), latest = useRef(onFile);
  latest.current = onFile;
  const [part, setPart] = useState<number | null>(null), [problem, setProblem] = useState("");
  async function choose(f: File | undefined) {
    if (input.current) input.current.value = "";
    if (!f) return;
    const bad = whyNotCv(f);
    setProblem(bad);
    if (bad) return;
    if (!real) { latest.current({ id: "", key: "", name: f.name }); return; }
    const key = newKey();
    setPart(0); onBusy(true);
    const r = await upload(f, setPart, 1000, cvTicket(job, key));
    setPart(null); onBusy(false);
    if ("link" in r) latest.current({ id: ADDRESS.exec(r.link)![1], key, name: f.name }); else setProblem(r.problem);
  }
  return (
    <div className="site-file" role="group" aria-label="CV">
      <b>CV (optional)</b>
      {file ? <p>{file.name} <button type="button" className="site-plain" aria-label={`Take off ${file.name}`} onClick={() => onFile(undefined)}>Take off</button></p> : null}
      <input ref={input} type="file" hidden aria-label="Choose your CV" accept={CV_ACCEPT} onChange={(e) => void choose(e.target.files?.[0])} />
      <button type="button" className="site-button plain" disabled={part !== null} onClick={() => input.current?.click()}>{part !== null ? `Sending, ${Math.floor(part * 100)}%` : file ? "Choose another file" : "Choose a file"}</button>
      <small>{real ? "PDF, Word or a picture, up to 20 MB. We delete it after 7 days if you do not send the application." : "This is a sample, so the file stays on your computer."}</small>
      {problem ? <p role="alert">{problem}</p> : null}
    </div>
  );
}

function Apply({ v, real, questions, onSent }: { v: Vacancy; /** Goes to the team. A sample stays in this browser. */ real: boolean; questions: string[]; onSent: (code: string, email: string) => void }) {
  const today = useToday();
  const kept = useJobDrafts()[v.id];
  const [problem, setProblem] = useState("");
  const empty: JobDraft = { vacancyId: v.id, name: "", email: "", phone: "", availability: "", experience: "", portfolio: "", answers: [] };
  const d = kept ?? empty;
  const set = (change: Partial<JobDraft>) => { setProblem(""); saveJobDraft({ ...d, ...change }); };
  const [busy, setBusy] = useState(false), [sending, setSending] = useState(false);
  const done = (code: string) => { clearJobDraft(v.id); onSent(code, d.email.trim()); };
  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy || sending) return;
    if (real) {
      setBusy(true);
      const { vacancyId: _, file, ...form } = d;
      const answer = await fetch("/api/website/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ job: v.code, form: { ...form, answers: questions.map((_q, i) => d.answers[i] ?? ""), ...(file?.id ? { cv: { id: file.id, key: file.key } } : {}) } }) })
        .then(async (r) => (await r.json()) as { code?: string; error?: string }).catch(() => ({ code: "", error: "It was not sent. Check your connection, then try again." }));
      setBusy(false);
      if (answer.code) done(answer.code); else setProblem(answer.error || "It was not sent. Try again in a minute.");
      return;
    }
    const { file: _file, ...sample } = d;
    let code = "";
    const no = changeHiring((h, act) => {
      const next = applyInPublic(h, { ...sample, answers: questions.map((_, i) => d.answers[i] ?? "") }, today, act);
      if (typeof next !== "string") code = next.applications.at(-1)!.code;
      return next;
    }, PARTY);
    setProblem(no);
    if (!no) done(code);
  }
  return (
    <section aria-label="Apply" className="site-form">
      <h2>Apply</h2>
      <form onSubmit={send} noValidate>
        <label>Your name<input autoComplete="name" required value={d.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label>Email<input type="email" autoComplete="email" required value={d.email} onChange={(e) => set({ email: e.target.value })} /></label>
        <label>Phone (optional)<input type="tel" autoComplete="tel" value={d.phone} onChange={(e) => set({ phone: e.target.value })} /></label>
        <label>When can you work?<input required value={d.availability} onChange={(e) => set({ availability: e.target.value })} /></label>
        <label>Experience (optional)<textarea rows={4} value={d.experience} onChange={(e) => set({ experience: e.target.value })} /></label>
        <label>Link to your work (optional)<input type="url" placeholder="https://" value={d.portfolio} onChange={(e) => set({ portfolio: e.target.value })} /></label>
        <CvField job={v.code} real={real} file={d.file} onFile={(file) => set({ file })} onBusy={setSending} />
        {questions.map((q, i) => <label key={i}>{q}<textarea rows={2} required value={d.answers[i] ?? ""} onChange={(e) => set({ answers: questions.map((_, n) => (n === i ? e.target.value : d.answers[n] ?? "")) })} /></label>)}
        {problem ? <p role="alert">{problem}</p> : null}
        <div className="site-actions"><button className="site-button" disabled={busy || sending}>{busy ? "Sending" : "Send application"}</button>{kept ? <button type="button" className="site-plain" onClick={() => { setProblem(""); clearJobDraft(v.id); }}>Clear the form</button> : null}</div>
        <p className="site-small">What you type stays in this browser until you send it. A CV goes to us as soon as you choose it. The hiring team uses it only to choose people for this role.</p>
      </form>
    </section>
  );
}
