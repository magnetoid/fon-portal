"use client";

import Link from "next/link";
import { useTeams } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel, sortWork, type WorkItem } from "@/data/work";
import { TakeIt } from "./take-it";
import { Due } from "./views";
import { recordHref } from "./work-record";

/** Open work of the department that has the same name as this person's team, and that nobody has taken. */
export function TeamWork({ items, episodeId, today }: { items: WorkItem[]; episodeId: string; today: string }) {
  const { mine: team } = useTeams();
  const scopes = useScopes();
  const free = sortWork(items.filter((i) => team && !i.ownerId && i.status !== "done" && i.department.toLowerCase() === team.name.trim().toLowerCase() && inEpisode(i, episodeId)), "due-first");
  if (!team || !free.length) return null;
  return (
    <section aria-label="Nobody has taken it">
      <h2>{team.name}: nobody has taken it <span>{free.length}</span></h2>
      <ul className="rows">
        {free.map((i) => <li key={i.id}><div><Link href={recordHref(i.id)} scroll={false}><b>{i.title}</b></Link><small>{i.type === "project" ? "Project · " : ""}{scopeLabel(scopes, i.scope)} · <Due item={i} today={today} /></small></div><TakeIt item={i} /></li>)}
      </ul>
    </section>
  );
}
