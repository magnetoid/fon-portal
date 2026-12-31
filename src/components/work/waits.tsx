"use client";

import Link from "next/link";
import { holdsUp, lateAndWaitedFor, makesLoop, waitProblem, waitsFor } from "@/data/dependencies";
import { isSignedIn } from "@/data/me";
import { getEpisodes } from "@/data/setup-store";
import { isSharedWork } from "@/data/shared-work";
import { dueLabel, inEpisode, personName, type WorkItem } from "@/data/work";
import { updateWork, useToday } from "@/data/work-store";
import { SelectField, StatusBadge } from "./fields";
import { recordHref } from "./work-record";

/** One line under a task in a list: what is late before it. */
export function WaitNote({ item, all, today }: { item: WorkItem; all: WorkItem[]; today: string }) {
  const late = waitsFor(item, all).filter((x) => waitProblem(x, item, today) === "late");
  return late.length ? <small className="wait-note">Waits for {late[0].title}, which is late{late.length > 1 ? `, and ${late.length - 1} more` : ""}</small> : null;
}

/** Late tasks that hold up others, for the person who can clear them. */
export function HeldUp({ items, episodeId, today, ownerId }: { items: WorkItem[]; episodeId: string; today: string; ownerId: string }) {
  const list = lateAndWaitedFor(items, today, ownerId).filter((x) => inEpisode(x.item, episodeId));
  if (!list.length) return null;
  return (
    <section className="panel held-up" aria-label="Late, and others wait for it">
      <h2>Late, and others wait for it</h2>
      <ul className="rows">
        {list.map(({ item, waiting }) => (
          <li key={item.id}>
            <div><Link href={recordHref(item.id)} scroll={false}><b>{item.title}</b></Link><small>{personName(item.ownerId)} · due {dueLabel(item.due, today)}</small></div>
            <small>{waiting.map((w) => `${w.title} (${personName(w.ownerId)})`).join(", ")} {waiting.length === 1 ? "waits" : "wait"}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What has to be done before this task, and what comes after it. */
export function Waits({ item, all, mine }: { item: WorkItem; all: WorkItem[]; mine: boolean }) {
  const today = useToday();
  const first = waitsFor(item, all), then = holdsUp(item, all);
  // Others would not see a link to a task that is only in this browser.
  const shared = (i: WorkItem) => !isSignedIn() || isSharedWork(i, all, getEpisodes()) === isSharedWork(item, all, getEpisodes());
  const choices = all.filter((i) => i.type === "task" && i.scope === item.scope && i.status !== "done" && !item.after?.includes(i.id) && shared(i) && !makesLoop(all, item.id, i.id)).toSorted((a, b) => a.title.localeCompare(b.title));
  const save = (after: string[]) => updateWork(item.id, { after: after.length ? after : undefined });
  if (!mine && !first.length && !then.length) return null;
  return (
    <section className="record-section" aria-label="Order of work">
      <h2>Has to be done first</h2>
      {first.length ? (
        <ul className="action-items">
          {first.map((x) => {
            const problem = waitProblem(x, item, today);
            return (
              <li key={x.id}>
                <div><Link href={recordHref(x.id)} scroll={false}>{x.title}</Link><small>{personName(x.ownerId)} · {dueLabel(x.due, today)}</small>{problem ? <small className="wait-note">{problem === "late" ? "This is late" : "This is due after the task that waits for it"}</small> : null}</div>
                <StatusBadge status={x.status} />
                {mine ? <button type="button" className="text-button" aria-label={`Do not wait for ${x.title}`} onClick={() => save(item.after!.filter((id) => id !== x.id))}>Remove</button> : null}
              </li>
            );
          })}
        </ul>
      ) : <p className="quiet">Nothing. It can start at any time.</p>}
      {mine && choices.length ? <SelectField label="Add a task that has to be done first" value="" empty="Choose a task…" options={choices.map((i) => ({ id: i.id, label: i.title }))} onChange={(id) => { if (id) save([...(item.after ?? []), id]); }} /> : null}
      {then.length ? (
        <>
          <h2 className="stacked">Waits for this task</h2>
          <ul className="action-items">{then.map((x) => <li key={x.id}><div><Link href={recordHref(x.id)} scroll={false}>{x.title}</Link><small>{personName(x.ownerId)} · {dueLabel(x.due, today)}</small></div><StatusBadge status={x.status} /></li>)}</ul>
        </>
      ) : null}
    </section>
  );
}
