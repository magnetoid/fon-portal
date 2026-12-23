"use client";

import { useState } from "react";
import { personName, type WorkItem } from "@/data/work";
import { addComment } from "@/data/work-store";

export function Comments({ item }: { item: WorkItem }) {
  const [text, setText] = useState("");
  return (
    <section className="record-section">
      <h2>Comments</h2>
      {item.comments.length ? (
        <ul className="comments">
          {item.comments.map((c) => (
            <li key={c.id}>
              <b>{personName(c.authorId)}</b>{" "}
              <time dateTime={c.at}>{new Date(c.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
              <p>{c.text}</p>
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
        <textarea aria-label="Write a comment" placeholder="Write a comment…" rows={2} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="button button-small" disabled={!text.trim()}>Post comment</button>
      </form>
    </section>
  );
}
