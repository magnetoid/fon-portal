"use client";

import Link from "next/link";
import { commentsFor, mentions, roomName, roomsFor, withMentions } from "@/data/shared";
import { markMentions, MENTIONS_SEEN, useShared } from "@/data/shared-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, filterWork, inEpisode, personName } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { useWorkspace } from "../workspace";

export const roomHref = (room: string, thread?: string) => ({ pathname: "/chat", query: { room, ...(thread ? { thread } : {}) } });
export const Text = ({ text }: { text: string }) => <p>{withMentions(text).map((p, i) => (p.personId ? <mark key={i}>{p.text}</mark> : p.text))}</p>;
export function When({ at }: { at: string }) {
  // The server does not know the reader's time zone.
  const today = useToday();
  return <time dateTime={at}>{today ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""}</time>;
}

/** Everything that was written to this person or about their work, the newest first. */
export function useActivity() {
  const { messages, rooms, pages, read, comments = [] } = useShared();
  const work = useWork();
  const { episodeId } = useWorkspace();
  const scopes = useScopes();
  const mine = new Set(messages.filter((m) => m.authorId === CURRENT_PERSON_ID).map((m) => m.id));
  const seen = (["project", "task"] as const).flatMap((type) => filterWork(work, { type, episodeId, scopes }));
  const visible = new Map(roomsFor(rooms, episodeId).map((r) => [r.id, r]));
  const named = (text: string) => mentions(text, CURRENT_PERSON_ID);
  const cleared = read[MENTIONS_SEEN] ?? "";
  return [
    ...messages.filter((m) => m.authorId !== CURRENT_PERSON_ID && visible.has(m.roomId) && (named(m.text) || mine.has(m.parentId ?? "") || visible.get(m.roomId)!.kind === "dm"))
      .map((m) => ({ id: m.id, at: m.at, who: m.authorId, text: m.text, where: roomName(visible.get(m.roomId)!), href: roomHref(m.roomId, m.parentId ?? undefined), forMe: named(m.text) || mine.has(m.parentId ?? ""), isNew: m.at > cleared && m.at > (read[m.roomId] ?? "") })),
    ...seen.flatMap((i) => i.comments.map((c) => ({ id: c.id, at: c.at, who: c.authorId, text: c.text, where: i.title, href: { pathname: "/projects-tasks", query: { record: i.id }, hash: `comment-${c.id}` }, forMe: c.authorId !== CURRENT_PERSON_ID && named(c.text), isNew: c.at > cleared }))),
    ...commentsFor(comments, CURRENT_PERSON_ID).flatMap((c) => {
      const page = pages.find((p) => p.id === c.pageId && inEpisode(p, episodeId));
      return page ? [{ id: c.id, at: c.at, who: c.authorId, text: c.text, where: page.title, href: { pathname: "/pages", query: { page: page.id }, hash: `comment-${c.parentId ?? c.id}` }, forMe: true, isNew: c.at > cleared }] : [];
    }),
  ].sort((a, b) => b.at.localeCompare(a.at));
}
export type ActivityItem = ReturnType<typeof useActivity>[number];
/** Names this person or answers them, and was not seen yet. A message is seen when its room was opened. */
export const useMentions = () => useActivity().filter((x) => x.forMe && x.isNew);

export const ActivityRows = ({ list }: { list: ActivityItem[] }) => <ul className="rows">{list.map((f) => <li key={f.id}><div><b>{personName(f.who)}</b> in <Link href={f.href}>{f.where}</Link><Text text={f.text} /></div><When at={f.at} /></li>)}</ul>;

const FIRST = 5;
/** The same list on Company Home and in My Work. Nothing when nobody waits for an answer. */
export function Mentions({ find = "" }: { find?: string }) {
  const list = useMentions().filter((x) => `${x.text} ${x.where} ${personName(x.who)}`.toLowerCase().includes(find.trim().toLowerCase()));
  if (!list.length) return null;
  return (
    <section id="mentions" className="block mentions" aria-label="Mentions">
      <header>
        <h2>Mentions</h2>
        <button type="button" className="button button-small" onClick={() => markMentions(list[0].at)}>Mark as seen</button>
      </header>
      <ActivityRows list={list.slice(0, FIRST)} />
      {list.length > FIRST ? <p><Link href="/chat?tab=activity">All activity</Link></p> : null}
    </section>
  );
}
