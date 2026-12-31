"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { articles, bySlug, dateLine, emptyPage, listed, longDate, newsLabel, placeLine, playlist, published, type PageContent, type PostContent } from "@/data/website";
import { useToday } from "@/data/work-store";
import { EventView } from "./event-view";
import { NewsForm } from "./news";
import { Backdrop, Digits, EventCards, Face, Heading, Paragraphs, SitePicture } from "./parts";
import { useIsReal, useSiteWebsite } from "./site-data";

function useSite() {
  const s = useSiteWebsite();
  const today = useToday();
  const events = listed(s, today);
  const real = useIsReal();
  // A shared page that is not published yet has its name and its lists, but no words of its own.
  const page = (id: string) => published(s.pages.find((d) => d.id === id)) ?? (real ? { ...emptyPage(), title: id === "about" ? "About us" : id === "relive" ? "Relive" : "Freaks of Nature" } : null);
  return { s, today, page, real, coming: events.filter((e) => e.stage === "event"), old: events.filter((e) => e.stage !== "event").reverse() };
}
export function Missing() {
  return <div className="site-body"><Heading kicker="Not here" title="Page not found"><p>There is no public page at this address.</p></Heading><Link className="site-button" href="/website/events">Explore events</Link></div>;
}

export function HomeView({ c, children }: { c: PageContent; children?: ReactNode }) {
  const { s, coming, old } = useSite();
  const past = old.filter((e) => e.stage === "past");
  return (
    <>
      <section className="site-hero">
        <Backdrop key={`${c.film?.assetId} ${c.film?.pin}`} picture={c.picture} film={c.film} />
        <p className="site-kicker">{c.kicker}</p>
        <h1>{c.title}</h1>
        <div className="site-figures"><Digits label="Seasons" n={s.seasons.length} /><Digits label="Events ahead" n={coming.length} /><Digits label="Past events" n={past.length} /></div>
        <Paragraphs text={c.text} />
        <div className="site-actions"><Link className="site-button big" href="/website/events">Explore events</Link><Link className="site-button yellow" href="/website/relive">Relive</Link></div>
      </section>
      <div className="site-body">
        {coming.length ? <section aria-label="Next events"><h2>Next events</h2><EventCards events={coming} label="" /></section> : null}
        {past.length ? <section aria-label="From the archive"><h2>From the archive</h2><EventCards events={past.slice(0, 3)} label="" /></section> : null}
        <section aria-label="Freak Squad"><h2>Freak Squad</h2><div className="site-squad"><Face look={0} /><Face look={1} /><Face look={2} /></div></section>
        {children}
      </div>
    </>
  );
}
/** Asking for news needs a letter with a link. No letters go out yet, so the real website does not ask. */
export function Home() { const { page, real } = useSite(), c = page("home"); return c ? <HomeView c={c}>{real ? null : <NewsForm place="home page" />}</HomeView> : <Missing />; }

export function AboutView({ c }: { c: PageContent }) {
  return (
    <div className="site-body">
      <Heading kicker={c.kicker} title={c.title} />
      <div className="site-split"><div className="site-text"><Paragraphs text={c.text} /><div className="site-actions"><Link className="site-button" href="/website/events">Explore events</Link><Link className="site-button yellow" href="/website/jobs">Work with us</Link></div></div><SitePicture r={c.picture} alt={c.alt} look={1} /></div>
    </div>
  );
}
export function About() { const c = useSite().page("about"); return c ? <AboutView c={c} /> : <Missing />; }

export function Events() {
  const { s, coming, old } = useSite();
  return (
    <div className="site-body">
      <Heading kicker="Across all seasons" title="Events"><p>Everything that is coming, and the seasons behind us.</p></Heading>
      <section aria-label="Coming up"><h2>Coming up</h2>{coming.length ? <ul className="site-list">{coming.map((e) => <li key={e.id}><Link href={`/website/events/${e.c.slug}`}><h3>{e.c.name}</h3><p>{newsLabel(e.c) && e.c.news !== "postponed" ? <><b>{newsLabel(e.c)}</b><br /></> : null}{dateLine(e.c)}<br />{placeLine(e.c)}</p><span aria-hidden="true">→</span></Link></li>)}</ul> : <p className="site-note">No event is announced right now.</p>}</section>
      <section aria-label="Seasons and archive"><h2>Seasons and archive</h2><ul className="site-links">{s.seasons.filter((x) => [...coming, ...old].some((e) => e.c.season === x.n)).map((x) => <li key={x.n}><Link href={`/website/archive/season-${x.n}`}>Season {x.n} · {x.title}</Link></li>)}</ul></section>
    </div>
  );
}
export function SeasonPage({ slug }: { slug: string }) {
  const { s, coming, old } = useSite();
  const season = s.seasons.find((x) => `season-${x.n}` === slug);
  const mine = [...coming, ...old].filter((e) => e.c.season === season?.n);
  if (!season || !mine.length) return <Missing />;
  return <div className="site-body"><Heading kicker="Seasons" title={`Season ${season.n}`}><p>{season.title}</p></Heading><EventCards events={mine} label="" /><p className="site-actions"><Link className="site-button" href="/website/events">All events</Link><Link className="site-button yellow" href="/website/relive">Relive</Link></p></div>;
}
export function EventPage({ slug }: { slug: string }) {
  const { s, today, real } = useSite();
  const e = bySlug(s, slug, today);
  return e ? <EventView c={e.c}>{!real && e.stage === "event" && e.c.news !== "cancelled" ? <NewsForm key={e.id} scope={e.scope} place={`${e.c.name} page`} /> : null}</EventView> : <Missing />;
}

export function ReliveView({ c }: { c: PageContent }) {
  const { s, today } = useSite();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const all = playlist(s, today);
  const list = all.filter((r) => `${r.artist} ${r.event}`.toLowerCase().includes(query.trim().toLowerCase()));
  const chosen = list.find((r) => r.id === picked) ?? list[0];
  return (
    <div className="site-body">
      <Heading kicker={c.kicker} title={c.title}><Paragraphs text={c.text} /></Heading>
      {all.length ? (
        <div className="site-relive">
          <section aria-label="Playlist"><h2>Playlist</h2><label>Find an artist or event<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            {list.length ? <ul>{list.map((r) => <li key={r.id}><button type="button" aria-pressed={r.id === chosen?.id} onClick={() => setPicked(r.id)}>{r.artist}</button><small>{r.event}</small></li>)}</ul> : <p role="status">Nothing matches.</p>}
          </section>
          <section aria-label="Chosen recording" className="site-screen">{chosen ? <><p className="site-kicker">{chosen.event}</p><h2>{chosen.artist}</h2><a className="site-button yellow" href={chosen.link} target="_blank" rel="noreferrer">Watch the recording<span className="sr-only"> (opens a new tab)</span></a></> : <p>Choose a recording.</p>}</section>
        </div>
      ) : <p className="site-note">No recordings yet.</p>}
    </div>
  );
}
export function Relive() { const c = useSite().page("relive"); return c ? <ReliveView c={c} /> : <Missing />; }

export function Blog() {
  const list = articles(useSiteWebsite());
  return (
    <div className="site-body">
      <Heading kicker="Stories from the events" title="Blog" />
      {list.length ? <ul className="site-cards">{list.map(({ id, c, at }, i) => <li key={id}><Link href={`/website/blog/${c.slug}`}><SitePicture r={c.picture} alt={c.alt} look={i} /><div><small>{longDate(at.slice(0, 10))}</small><h3>{c.title}</h3><p>{c.summary}</p></div></Link></li>)}</ul> : <p className="site-note">No articles yet.</p>}
    </div>
  );
}
export function PostView({ c, at }: { c: PostContent; at: string }) {
  return <article className="site-body site-article"><Heading kicker={[at ? longDate(at.slice(0, 10)) : "Not published yet", c.author && `by ${c.author}`].filter(Boolean).join(", ")} title={c.title} />{c.picture ? <SitePicture r={c.picture} alt={c.alt} /> : null}<div className="site-text"><Paragraphs text={c.text} /></div><p><Link href="/website/blog">All articles</Link></p></article>;
}
export function PostPage({ slug }: { slug: string }) {
  const { s } = useSite();
  const post = articles(s).find((p) => p.c.slug === slug);
  return post ? <PostView c={post.c} at={post.at} /> : <Missing />;
}
