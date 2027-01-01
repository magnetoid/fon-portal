"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { mayOpen } from "@/data/dashboard";
import { FIRST_DAY, findHelp, GROUPS, TOPICS, type Found, type Shot } from "@/data/help";
import SHOTS from "@/data/help-shots.json";
import { functionsOf } from "@/data/modules";
import { FUNCTIONS } from "@/data/settings";
import { useReadable } from "../module-page";
import { PrintButton } from "../print-button";
import { SelectField, TextField } from "../work/fields";
import { Modal } from "../work/modal";
import { useWorkspace } from "../workspace";

const PLACES = SHOTS as unknown as Record<string, { height: number; marks: number[][] } | undefined>;
const hrefOf = (id: string) => `/help?topic=${id}`;

/** Only what the role can open, so Help never explains a screen that answers with a refusal. */
export function useTopics(): Found[] {
  const { roleId } = useWorkspace();
  const readable = useReadable();
  return TOPICS.filter(({ group, href }) => {
    const path = href.split("?")[0], needs = functionsOf(path);
    if (!mayOpen(roleId, path)) return false;
    return needs.length ? needs.some(readable) : !group.module || FUNCTIONS.some((f) => f.module === group.module && readable(f.name));
  });
}

/** The picture of a screen. `on` is the number that is pointed at. */
function Picture({ shot, on, onPoint, plain }: { shot: Shot; on?: number | null; onPoint?: (i: number | null) => void; plain?: boolean }) {
  const place = PLACES[shot.id];
  if (!place) return null;
  return (
    <span className="shot-picture" style={{ aspectRatio: `1 / ${place.height}` }}>
      {/* The pictures are made in the right size already. */}
      <img src={`/help/${shot.id}.webp`} alt={plain ? "" : shot.about} width={1240} height={Math.round(1240 * place.height)} loading="lazy" decoding="async" />
      {plain ? null : place.marks.map(([x, y, w, h], i) => (
        <span key={i} aria-hidden="true" onPointerEnter={() => onPoint?.(i)} onPointerLeave={() => onPoint?.(null)}>
          <span className="shot-box" data-on={on === i || undefined} style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }} />
          <span className="shot-number" data-on={on === i || undefined} style={{ left: `clamp(18px, ${x}%, calc(100% - 11px))`, top: `clamp(18px, ${y}%, calc(100% - 11px))` }}>{i + 1}</span>
        </span>
      ))}
    </span>
  );
}

function ShotView({ shot, onOpen }: { shot: Shot; onOpen?: () => void }) {
  const [on, setOn] = useState<number | null>(null);
  return (
    <figure className="shot">
      {onOpen ? <button type="button" className="shot-open" aria-label={`Make the picture larger: ${shot.about}`} onClick={onOpen}><Picture shot={shot} on={on} onPoint={setOn} /></button> : <Picture shot={shot} on={on} onPoint={setOn} />}
      <figcaption>
        <b>{shot.about}</b>
        <ol>{shot.marks.map(([at, text], i) => <li key={at} data-on={on === i || undefined} onPointerEnter={() => setOn(i)} onPointerLeave={() => setOn(null)}><span aria-hidden="true">{i + 1}</span>{text}</li>)}</ol>
      </figcaption>
    </figure>
  );
}

function Cards({ topics }: { topics: Found[] }) {
  return (
    <ul className="help-cards">
      {topics.map((t) => <li key={t.id}><Link href={hrefOf(t.id)}><Picture shot={t.shots[0]} plain /><b>{t.title}</b><small>{t.intro}</small></Link></li>)}
    </ul>
  );
}

function Guide({ topic, topics }: { topic: Found; topics: Found[] }) {
  const [large, setLarge] = useState<Shot | null>(null);
  const title = useRef<HTMLHeadingElement>(null), first = useRef(true);
  const at = topics.findIndex((t) => t.id === topic.id), before = topics[at - 1], after = topics[at + 1];
  // Another guide starts at its top, also for somebody who listens to the page.
  useEffect(() => { if (first.current) { first.current = false; return; } title.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }, [topic.id]);
  return (
    <article id="help-guide" className="help-guide">
      <div className="page-heading">
        <div><p>{topic.group.title}</p><h1 ref={title} tabIndex={-1}>{topic.title}</h1></div>
        <div className="inline-actions"><PrintButton target="help-guide" about={`Help: ${topic.title}`} className="button" /><Link href={topic.href} className="button button-primary">Open this screen</Link></div>
      </div>
      <p className="help-intro">{topic.intro}</p>
      {topic.shots.map((s) => <ShotView key={s.id} shot={s} onOpen={() => setLarge(s)} />)}
      <div className="help-parts">
        <section className="panel" aria-label="Step by step"><h2>Step by step</h2><ol className="guide-steps">{topic.steps.map((x) => <li key={x}>{x}</li>)}</ol></section>
        <div>
          <section className="panel help-example" aria-label="Example"><h2>Example</h2><p>{topic.example}</p></section>
          <section className="panel" aria-label="When something is wrong">
            <h2>When something is wrong</h2>
            <dl>{topic.trouble.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
            <p className="quiet">Still stuck? Open your menu on that screen and choose “Give feedback”. The team gets a picture of what you see.</p>
          </section>
        </div>
      </div>
      <nav className="help-next" aria-label="Other guides">
        {before ? <Link href={hrefOf(before.id)}><small>Before</small>{before.title}</Link> : <span />}
        {after ? <Link href={hrefOf(after.id)}><small>Next</small>{after.title}</Link> : null}
      </nav>
      {large ? <Modal label={large.about} onClose={() => setLarge(null)}><ShotView shot={large} /></Modal> : null}
    </article>
  );
}

/** Help: an overview with pictures, and one guide for each part of the portal. */
export function Help() {
  const topics = useTopics();
  const asked = useSearchParams().get("topic");
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState("");
  const topic = topics.find((t) => t.id === asked);
  const found = findHelp(topics, query);
  const groups = GROUPS.map((g) => ({ ...g, topics: found.filter((t) => t.group.id === g.id) })).filter((g) => g.topics.length);
  useEffect(() => { setQuery(""); }, [asked]);

  const search = <TextField label="Search help" type="search" placeholder="What do you want to do?" value={query} onChange={setQuery} />;
  if (topic) return (
    <div className="work help help-with-menu">
      <aside className="panel">
        <Link href="/help">All guides</Link>
        {search}
        <nav aria-label="Guides">
          {groups.map((g) => (
            <details key={`${g.id}-${Boolean(query)}-${g.id === topic.group.id}`} open={Boolean(query) || g.id === topic.group.id}>
              <summary>{g.title}</summary>
              {g.topics.map((t) => <Link key={t.id} href={hrefOf(t.id)} aria-current={t.id === topic.id ? "page" : undefined}>{t.title}</Link>)}
            </details>
          ))}
          {groups.length ? null : <p className="quiet">Nothing found. Try another word.</p>}
        </nav>
      </aside>
      <Guide key="guide" topic={topic} topics={topics} />
    </div>
  );

  const start = topics.filter((t) => FIRST_DAY.includes(t.id));
  const chosen = groups.filter((g) => !only || g.id === only);
  return (
    <div className="work help">
      <div className="page-heading"><div><h1>Help</h1><p>Every part of the portal, with pictures of the real screens.</p></div><Link href="/role-guides" className="button">Guide for your role</Link></div>
      {asked ? <p className="notice" role="status">This guide does not exist, or your role cannot open its screen. Choose another one.</p> : null}
      <div className="view-options help-search">
        {search}
        <SelectField label="Part of the portal" value={only} empty="Everything" options={GROUPS.filter((g) => topics.some((t) => t.group.id === g.id)).map((g) => ({ id: g.id, label: g.title }))} onChange={setOnly} />
      </div>
      <p className="sr-only" role="status">{query ? `${chosen.reduce((n, g) => n + g.topics.length, 0)} guides found` : ""}</p>
      {!query && !only && start.length ? (
        <section className="panel help-start" aria-label="Your first day">
          <h2>Your first day</h2>
          <ol>{start.map((t, i) => <li key={t.id}><Link href={hrefOf(t.id)}><span aria-hidden="true">{i + 1}</span><b>{t.title}</b><small>{t.intro}</small></Link></li>)}</ol>
        </section>
      ) : null}
      {chosen.map((g) => <section key={g.id} className="help-group" aria-label={g.title}><h2>{g.title}</h2><p>{g.about}</p><Cards topics={g.topics} /></section>)}
      {chosen.length ? null : <p className="empty">Nothing found for “{query}”. Try another word, or ask the <Link href="/janus">assistant</Link>.</p>}
      <p className="sample-note">The pictures show sample records with invented names. Your own screens have your records.</p>
    </div>
  );
}
