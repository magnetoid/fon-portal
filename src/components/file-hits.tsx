"use client";

import { useEffect, useState } from "react";
import type { FileHit, ReadState } from "@/data/file-search";
import { stateText } from "@/data/file-search";
import { ADDRESS } from "@/data/files";
import { isSignedIn } from "@/data/me";

const ask = (body: object, signal?: AbortSignal) => fetch("/api/files/text", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

/** Files whose name or text has these words. It waits until somebody stops typing. */
export function useFileHits(query: string): { hits: FileHit[]; looking: boolean } {
  const words = query.trim();
  const [found, setFound] = useState<{ words: string; hits: FileHit[] }>({ words: "", hits: [] });
  const wanted = words.length >= 2 && isSignedIn();
  useEffect(() => {
    if (!wanted) return;
    const stop = new AbortController();
    const timer = setTimeout(() => void ask({ find: words.slice(0, 200) }, stop.signal).then((r) => (r.ok ? r.json() : [])).catch(() => [])
      .then((hits) => { if (!stop.signal.aborted) setFound({ words, hits: Array.isArray(hits) ? hits : [] }); }), 250);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [words, wanted]);
  // An old answer never stands under new words.
  return wanted ? (found.words === words ? { hits: found.hits, looking: false } : { hits: [], looking: true }) : { hits: [], looking: false };
}

/** Says when the search cannot look into an uploaded file, and why. Nothing when all is well. */
export function FileTextNote({ link }: { link: string }) {
  const id = ADDRESS.exec(link)?.[1];
  const [state, setState] = useState<ReadState | null>(null);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    setState(null);
    if (!id || !isSignedIn()) return;
    const stop = new AbortController();
    void ask({ file: id, again: again > 0 }, stop.signal).then((r) => (r.ok ? r.json() : null)).then((x: { state: ReadState } | null) => { if (x && !stop.signal.aborted) setState(x.state); }).catch(() => {});
    return () => stop.abort();
  }, [id, again]);
  const text = state ? stateText(state) : "";
  return text ? <p className="quiet">{text}{state === "failed" ? <> <button type="button" className="text-button" onClick={() => setAgain(again + 1)}>Try again</button></> : null}</p> : null;
}
