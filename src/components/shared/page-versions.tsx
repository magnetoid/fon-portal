"use client";

import { useEffect, useState } from "react";
import { useMedia } from "@/data/media-store";
import { isSignedIn } from "@/data/me";
import { compare, compareText, keepVersion, lineOf, useLocalVersions, type VersionLine, type VersionText } from "@/data/page-versions";
import { pageSaved, readPagesAgain } from "@/data/pages-sync";
import { getEpisodes } from "@/data/setup-store";
import type { Page } from "@/data/shared";
import { isSharedPageEntry, pageEntries } from "@/data/shared-pages";
import { getShared, saveShared } from "@/data/shared-store";
import { toast } from "../toast";
import { Modal } from "../work/modal";
import { When } from "./activity";
import { CopyBlock } from "./copy-block";

/** True for a page that other people work with too. */
export const isPageShared = (page: Page) => isSignedIn() && isSharedPageEntry(pageEntries({ pages: [page], dates: [] })[0], getShared(), getEpisodes());

/** What the page said before, and a way to bring it back. */
export function PageVersions({ page, onClose }: { page: Page; onClose: () => void }) {
  return <Modal label={`Earlier versions of ${page.title}`} onClose={onClose}>{isPageShared(page) ? <SharedVersions page={page} onClose={onClose} /> : <LocalVersions page={page} onClose={onClose} />}</Modal>;
}

function LocalVersions({ page, onClose }: { page: Page; onClose: () => void }) {
  const all = useLocalVersions(page.id);
  const [picked, setPicked] = useState(0);
  const x = all.find((v) => v.id === picked) ?? all[0];
  return <Versions page={page} lines={all.map(lineOf)} picked={x?.id ?? 0} onPick={setPicked} text={x ?? null} problem="" onRestore={() => {
    keepVersion(page, true);
    saveShared("pages", { ...page, title: x.title, blocks: x.blocks, updatedAt: new Date().toISOString() });
    toast("The earlier version is back"); onClose();
  }} />;
}

const DOWN = "The portal does not answer right now. Try again in a minute.";
const ask = async <T,>(query: string, init?: RequestInit): Promise<T | string> => {
  const r = await fetch(`/api/pages/versions${query}`, { cache: "no-store", ...init }).catch(() => null), body = (await r?.json().catch(() => null)) as (T & { error?: string }) | null;
  return r?.ok && body ? body : body?.error ?? DOWN;
};
function SharedVersions({ page, onClose }: { page: Page; onClose: () => void }) {
  const [list, setList] = useState<{ version: number; lines: VersionLine[] } | null>(null);
  const [picked, setPicked] = useState(0);
  const [read, setRead] = useState<{ id: number; text: VersionText } | null>(null);
  const [problem, setProblem] = useState(""), [busy, setBusy] = useState(false);
  const id = page.id, line = picked || list?.lines[0]?.id || 0;
  useEffect(() => {
    let on = true;
    void (async () => {
      // What was typed a moment ago belongs to the page as it is now.
      if (!(await pageSaved(id))) { if (on) setProblem("Your last change is not saved yet. Close this and try again in a minute."); return; }
      const found = await ask<{ version: number; lines: VersionLine[] }>(`?id=${encodeURIComponent(id)}`);
      if (on) { if (typeof found === "string") setProblem(found); else setList(found); }
    })();
    return () => { on = false; };
  }, [id]);
  useEffect(() => {
    if (!line) return;
    let on = true;
    void ask<VersionText>(`?id=${encodeURIComponent(id)}&line=${line}`).then((text) => { if (on) { if (typeof text === "string") setProblem(text); else { setProblem(""); setRead({ id: line, text }); } } });
    return () => { on = false; };
  }, [id, line]);
  async function restore() {
    setBusy(true);
    const done = await ask<{ version: number }>("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, line, version: list!.version }) });
    setBusy(false);
    if (typeof done === "string") return setProblem(done === "Somebody else changed this." ? "Somebody changed the page while you were looking, so nothing was brought back. Close this and look again." : done);
    readPagesAgain();
    toast("The earlier version is back"); onClose();
  }
  if (!list) return problem ? <p role="alert">{problem}</p> : <p role="status">Loading…</p>;
  return <Versions page={page} lines={list.lines} picked={line} onPick={setPicked} text={read?.id === line ? read.text : null} problem={problem} busy={busy} onRestore={restore} />;
}

function Versions({ page, lines, picked, onPick, text, problem, busy = false, onRestore }: { page: Page; lines: VersionLine[]; picked: number; onPick: (id: number) => void; text: VersionText | null; problem: string; busy?: boolean; onRestore: () => void }) {
  const m = useMedia();
  const line = lines.find((l) => l.id === picked);
  const c = text && compare(text, page);
  if (!lines.length || !line) return <div className="record"><h1>Earlier versions</h1><p>There is no earlier version yet. The portal keeps one before each person starts to write, and every fifteen minutes of a long turn.</p>{problem ? <p role="alert">{problem}</p> : null}</div>;
  return (
    <div className="record">
      <h1>Earlier versions</h1>
      <div className="versions">
        <nav aria-label="Versions">
          {lines.map((l) => <button key={l.id} type="button" aria-pressed={l.id === picked} onClick={() => onPick(l.id)}><b><When at={l.at} /></b><small>{[`Version ${l.n}`, l.by].filter(Boolean).join(" · ")}</small></button>)}
        </nav>
        <section aria-label={`Version ${line.n}`}>
          {problem ? <p role="alert" className="field-error">{problem}</p> : null}
          {text && c ? <>
            <header><p>{compareText(c)}</p><button type="button" className="button button-primary" disabled={busy || (!c.title && !c.moved && !c.added && [...c.marks.values()].every((x) => x === "same"))} onClick={onRestore}>Bring this version back</button></header>
            <p className="quiet">The page as it is now stays in this list. Comments, the episode and links for people outside do not change.</p>
            <div className="version-text">
              <h2>{text.title}</h2>
              {text.blocks.map((b) => { const mark = c.marks.get(b.id)!; return <div key={b.id} className={`version-${mark}`}>{mark === "same" ? null : <small>{mark === "gone" ? "Deleted since" : "Different now"}</small>}<CopyBlock b={b} m={m} /></div>; })}
            </div>
          </> : problem ? null : <p role="status">Loading…</p>}
        </section>
      </div>
    </div>
  );
}
