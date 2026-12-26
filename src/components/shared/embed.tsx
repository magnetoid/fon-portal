"use client";

import { useEffect, useState } from "react";
import { embedOf, isFigma, type PreviewSize } from "@/data/embed";
import { safeLink } from "@/data/work";

const WAIT = 15_000;

/** The address after typing stops, so a half-written one is never asked for. */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text);
  useEffect(() => { const t = setTimeout(() => setSettled(text), 600); return () => clearTimeout(t); }, [text]);
  return settled;
}

/**
 * A file from Figma, Google Drive or a PDF, shown in place. The other site decides who may see it and does not tell
 * the portal when it refuses, so the name and the way to open the file are always there, whatever the frame shows.
 */
export function Embed({ url: typed, name, size }: { url: string; name: string; size?: PreviewSize }) {
  const url = useSettled(typed);
  const link = safeLink(url);
  const e = embedOf(url);
  if (!link) return null;
  const title = name || e?.name || link;
  return (
    <div className="embed">
      <p className="embed-head">
        <span><b>{title}</b><small>{e ? `${e.kind} · ${e.state}` : isFigma(link) ? "Figma address without a file that can be shown here" : "Web page, opens in its own tab"}</small></span>
        <a className="button button-small" href={link} target="_blank" rel="noopener noreferrer">{e ? `Open in ${e.from === "PDF" ? "a new tab" : e.from}` : isFigma(link) ? "Open in Figma" : "Open the page"} <span className="sr-only">{title}</span></a>
      </p>
      {e && size !== "off" ? <EmbedFrame key={e.src} src={e.src} title={`${e.kind}: ${title}`} from={e.from} ask={e.ask} size={size} /> : null}
    </div>
  );
}

function EmbedFrame({ src, title, from, ask, size }: { src: string; title: string; from: string; ask: boolean; size?: string }) {
  const [asked, setAsked] = useState(!ask);
  const [state, setState] = useState<"loading" | "loaded" | "slow">("loading");
  const [round, setRound] = useState(0);
  const [near, setNear] = useState<HTMLElement | null>(null);
  const [seen, setSeen] = useState(false);
  // The frame starts when it comes near the screen, and only then does the waiting count.
  useEffect(() => {
    if (!near || seen) return;
    if (typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const watch = new IntersectionObserver((x) => x.some((y) => y.isIntersecting) && setSeen(true), { rootMargin: "300px" });
    watch.observe(near);
    return () => watch.disconnect();
  }, [near, seen]);
  useEffect(() => {
    if (!asked || !seen || state !== "loading") return;
    const t = setTimeout(() => setState("slow"), WAIT);
    return () => clearTimeout(t);
  }, [asked, seen, state, round]);
  if (!asked) return <button type="button" className="embed-ask" onClick={() => setAsked(true)}><b>Show the PDF here</b><small>It is loaded from {new URL(src).hostname}.</small></button>;
  return (
    <>
      <div ref={setNear} className={`embed-frame ${size ?? ""}`} aria-busy={state === "loading"}>
        {state === "loading" ? <span className="embed-wait">Loading from {from === "PDF" ? new URL(src).hostname : from}…</span> : null}
        {/* The browser's own PDF reader does not start in a sandbox. That frame is the one a person asks for by hand. */}
        {seen ? <iframe key={round} src={src} title={title} allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox={ask ? undefined : "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-storage-access-by-user-activation"} onLoad={() => setState("loaded")} /> : null}
      </div>
      <p className="embed-help" role={state === "slow" ? "status" : undefined}>
        {state === "slow" ? "The preview has not arrived. The connection or the browser may be blocking it." : "Empty, or asking you to sign in? The file may not be shared with you. Open it, or ask its owner."}{" "}
        <button type="button" className="text-button" onClick={() => { setState("loading"); setRound((n) => n + 1); }}>Load again <span className="sr-only">{title}</span></button>
      </p>
    </>
  );
}
