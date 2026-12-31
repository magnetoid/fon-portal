"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { problemWith, versionOf, type Ref } from "@/data/media";
import { useMedia } from "@/data/media-store";
import { dateLine, newsLabel, placeLine, type Listed } from "@/data/website";
import { useToday } from "@/data/work-store";

export const eventHref = (slug: string) => `/website/events/${slug}`;

const LOOKS = [["#7d8bf0", "#f07c2c"], ["#f2a0bd", "#d12c63"], ["#8fd0a4", "#f6c244"], ["#f6c244", "#7a4fc0"]];
/** A plain drawing until Disrupt supplies the Freak Squad artwork. */
export function Face({ look = 0 }: { look?: number }) {
  const [skin, hair] = LOOKS[look % LOOKS.length];
  return (
    <svg className="site-face" viewBox="0 0 200 150" aria-hidden="true">
      <circle cx="58" cy="52" r="26" fill={hair} /><circle cx="100" cy="34" r="30" fill={hair} /><circle cx="142" cy="52" r="26" fill={hair} />
      <ellipse cx="100" cy="92" rx="54" ry="56" fill={skin} stroke="#111" strokeWidth="4" />
      <circle cx="80" cy="78" r="15" fill="#fff" stroke="#111" strokeWidth="3" /><circle cx="120" cy="78" r="15" fill="#fff" stroke="#111" strokeWidth="3" />
      <circle cx="84" cy="80" r="6" /><circle cx="116" cy="80" r="6" />
      <path d="M68 104q32 38 64 0z" fill="#fff" stroke="#111" strokeWidth="4" strokeLinejoin="round" />
    </svg>
  );
}

/** Shows a picture only while its permission holds. Otherwise visitors see a drawing, never a hole or a withdrawn file. */
export function SitePicture({ r, alt, look = 0 }: { r: Ref | null; alt: string; look?: number }) {
  const m = useMedia();
  const today = useToday();
  const src = r && !problemWith(m, r, "Website", today) ? versionOf(m, r)?.preview : "";
  const [broken, setBroken] = useState("");
  return src && broken !== src ? <img className="site-picture" src={src} alt={alt} onError={() => setBroken(src)} /> : <div className="site-picture site-blank"><Face look={look} /></div>;
}

const REDUCED = "(prefers-reduced-motion: reduce)";
const useCalm = () => useSyncExternalStore((notify) => { const q = window.matchMedia?.(REDUCED); q?.addEventListener("change", notify); return () => q?.removeEventListener("change", notify); }, () => !!window.matchMedia?.(REDUCED).matches, () => true);
/** The picture is always there. The film plays over it, silent, and goes away when it cannot load or the visitor wants no motion. */
export function Backdrop({ picture, film }: { picture: Ref | null; film: Ref | null }) {
  const m = useMedia();
  const today = useToday();
  const calm = useCalm();
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const src = film && !problemWith(m, film, "Website", today) ? versionOf(m, film)?.link : "";
  const playing = choice ?? !calm;
  const shown = !!src && !failed;
  useEffect(() => {
    if (!shown) return;
    if (playing) void Promise.resolve(video.current?.play()).catch(() => setChoice(false));
    else video.current?.pause();
  }, [playing, shown]);
  return (
    <>
      <div className="site-backdrop" aria-hidden="true">
        <SitePicture r={picture} alt="" />
        {shown ? <video ref={video} src={src} muted loop playsInline preload={playing ? "auto" : "none"} onError={() => setFailed(true)} /> : null}
      </div>
      {shown ? <button type="button" className="site-film" onClick={() => setChoice(!playing)}>{playing ? "Pause film" : "Play film"}</button> : null}
    </>
  );
}

/** A figure on yellow cards, like a flip clock. */
export function Digits({ label, n }: { label: string; n: number }) {
  return <div className="site-digits"><span>{label}</span><b><span className="sr-only">{n}</span>{[...String(n).padStart(2, "0")].map((x, i) => <i key={i} aria-hidden="true">{x}</i>)}</b></div>;
}
export function Paragraphs({ text }: { text: string }) {
  return <>{text.split(/\n{2,}/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</>;
}
export function Heading({ kicker, title, children }: { kicker: string; title: string; children?: ReactNode }) {
  return <header className="site-heading"><p className="site-kicker">{kicker}</p><h1>{title}</h1>{children}</header>;
}
export function EventCards({ events, label }: { events: Listed[]; label: string }) {
  return (
    <ul className="site-cards">{events.map((e, i) => (
      <li key={e.id}><Link href={eventHref(e.c.slug)}>
        <SitePicture r={e.c.picture} alt={e.c.alt} look={i} />
        <div><small>{newsLabel(e.c) || (e.stage === "concept" ? "Concept that did not open" : label || `Season ${e.c.season}`)}</small><h3>{e.c.name}</h3><p>{e.stage === "concept" ? e.c.summary : `${dateLine(e.c)} · ${placeLine(e.c)}`}</p></div>
      </Link></li>
    ))}</ul>
  );
}
