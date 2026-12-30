"use client";

import { useEffect, useRef, useState } from "react";
import { blockLabel, openMention, type Page, type Thread } from "@/data/shared";
import { postPageComment, resolveComment, saveDraft, useShared } from "@/data/shared-store";
import { PEOPLE, personName } from "@/data/work";
import { Text, When } from "./activity";
import { usePickList } from "./pick-list";

/** What a new comment is about. `ask` grows each time a part of the page is chosen, so choosing it twice works too. */
export type About = { blockId: string | null; ask: number };

export function PageComments({ page, threads, about, onAbout }: { page: Page; threads: Thread[]; about: About; onAbout: (blockId: string | null) => void }) {
  const open = threads.filter((t) => !t.root.resolved);
  const done = threads.filter((t) => t.root.resolved);
  const block = page.blocks.find((b) => b.id === about.blockId);
  return (
    <section className="page-comments" aria-label="Comments">
      <h2>Comments</h2>
      {open.map((t) => <ThreadView key={t.root.id} page={page} t={t} />)}
      {open.length ? null : <p className="quiet stacked">Nothing open. Use 💬 next to a line to ask about it.</p>}
      {block ? <p className="stacked">About “{blockLabel(block)}” <button type="button" className="text-button" onClick={() => onAbout(null)}>Ask about the whole page</button></p> : null}
      <Write page={page} blockId={block?.id ?? null} parentId={null} label={block ? "Comment on this part" : "Comment on the page"} button="Post comment" ask={about.ask} onPosted={() => onAbout(null)} />
      {done.length ? <details className="stacked"><summary>Resolved ({done.length})</summary>{done.map((t) => <ThreadView key={t.root.id} page={page} t={t} />)}</details> : null}
    </section>
  );
}

function ThreadView({ page, t: { root, replies, about, gone } }: { page: Page; t: Thread }) {
  const [replying, setReplying] = useState(false);
  function show() {
    const line = document.querySelector<HTMLElement>(`[data-block="${root.blockId}"]`);
    line?.scrollIntoView?.({ block: "center" });
    line?.querySelector<HTMLElement>("textarea, input, a, button")?.focus({ preventScroll: true });
  }
  return (
    <article id={`comment-${root.id}`} className="thread" aria-label={`About ${about}`}>
      <header>
        {root.blockId && !gone ? <button type="button" className="text-button" onClick={show}>{about}</button> : <span className="quiet">{gone ? `Deleted: ${about}` : about}</span>}
        <button type="button" className="text-button" onClick={() => resolveComment(root.id, !root.resolved)}>{root.resolved ? "Open again" : "Resolve"}</button>
      </header>
      <ul className="comments">{[root, ...replies].map((c) => <li key={c.id}><b>{personName(c.authorId)}</b> <When at={c.at} /><Text text={c.text} /></li>)}</ul>
      {root.resolved ? <p className="quiet">Resolved by {personName(root.resolved.by)}, <When at={root.resolved.at} /></p> : null}
      {replying ? <Write page={page} blockId={null} parentId={root.id} label="Write a reply" button="Reply" ask={1} onPosted={() => setReplying(false)} /> : <button type="button" className="text-button" onClick={() => setReplying(true)}>Reply</button>}
    </article>
  );
}

function Write({ page, blockId, parentId, label, button, ask, onPosted }: { page: Page; blockId: string | null; parentId: string | null; label: string; button: string; ask: number; onPosted: () => void }) {
  const key = parentId ? `comment ${parentId}` : `page ${page.id}`;
  const text = useShared().drafts[key] ?? "";
  const [problem, setProblem] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const mention = openMention(text);
  const menu = usePickList("People", mention.people.map((p) => ({ id: p.id, label: p.name })), (id) => saveDraft(key, `${text.slice(0, mention.start)}@${PEOPLE.find((p) => p.id === id)!.name} `));
  useEffect(() => { if (ask) box.current?.focus(); }, [ask]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); const no = postPageComment(page, { blockId, parentId, text }, key); setProblem(no); if (!no) onPosted(); }}>
      <span className="writer">
        <textarea ref={box} rows={2} aria-label={label} placeholder={`${label}. Type @ to name a person.`} value={text} onKeyDown={(e) => { menu.onKey(e); }} onChange={(e) => { menu.reopen(); saveDraft(key, e.target.value); }} />
        {menu.list}
      </span>
      {problem ? <p role="alert" className="field-error">{problem}</p> : null}
      <button className="button button-small" disabled={!text.trim()}>{button}</button>
    </form>
  );
}
