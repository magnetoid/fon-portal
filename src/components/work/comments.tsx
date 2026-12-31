"use client";

import { useEffect, useRef, useState } from "react";
import { openMention } from "@/data/shared";
import { PEOPLE, personName, type WorkItem } from "@/data/work";
import { addComment } from "@/data/work-store";
import { Text } from "../shared/activity";
import { usePickList } from "../shared/pick-list";

const HASH = "#comment-";
/** `linked` is for the full record: a mention leads to the exact comment there. */
export function Comments({ item, linked = false }: { item: WorkItem; linked?: boolean }) {
  const [text, setText] = useState("");
  const [asked, setAsked] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const mention = openMention(text);
  const menu = usePickList("People", mention.people.map((p) => ({ id: p.id, label: p.name })), (id) => setText(`${text.slice(0, mention.start)}@${PEOPLE.find((p) => p.id === id)!.name} `));
  useEffect(() => { if (linked && location.hash.startsWith(HASH)) setAsked(location.hash.slice(HASH.length)); }, [linked]);
  // A comment of somebody else may arrive a moment after the page.
  const there = item.comments.some((c) => c.id === asked);
  useEffect(() => { if (there) list.current?.querySelector(".asked")?.scrollIntoView?.({ block: "center" }); }, [there]);
  return (
    <section className="record-section">
      <h2>Comments</h2>
      {item.comments.length ? (
        <ul className="comments" ref={list}>
          {item.comments.map((c) => (
            <li key={c.id} className={c.id === asked ? "asked" : undefined} aria-current={c.id === asked || undefined}>
              <b>{personName(c.authorId)}</b>{" "}
              <time dateTime={c.at}>{new Date(c.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
              <Text text={c.text} />
            </li>
          ))}
        </ul>
      ) : <p className="quiet">No comments yet.</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!text.trim()) return;
          addComment(item.id, text.trim());
          setText("");
        }}
      >
        <span className="writer">
          <textarea aria-label="Write a comment" placeholder="Write a comment. Type @ to name a person." rows={2} value={text} onKeyDown={(e) => { menu.onKey(e); }} onChange={(e) => { menu.reopen(); setText(e.target.value); }} />
          {menu.list}
        </span>
        <button className="button button-small" disabled={!text.trim()}>Post comment</button>
      </form>
    </section>
  );
}
