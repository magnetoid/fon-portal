"use client";

import Link from "next/link";
import { useMemo } from "react";
import { useArtists } from "@/data/artists-store";
import { useAllCases } from "@/data/cases-store";
import { useAudience, useMarketing, usePress } from "@/data/marketing-store";
import { useMedia } from "@/data/media-store";
import { useHiring } from "@/data/people-store";
import { useProduction } from "@/data/production-store";
import { oldFacts, reach, staleIn, type ReachData } from "@/data/reach";
import { useAccess } from "@/data/settings-store";
import type { Episode } from "@/data/setup";
import { useSetup } from "@/data/setup-store";
import { useWebsite } from "@/data/website-store";
import { personName } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { useWorkspace } from "../workspace";

function useReach(episode: Episode) {
  const may = useAccess(useWorkspace().roleId);
  const production = useProduction(), artists = useArtists(), cases = useAllCases(), today = useToday(), hiring = useHiring(), website = useWebsite(), marketing = useMarketing(), audience = useAudience(), press = usePress(), media = useMedia(), work = useWork();
  const all = useMemo(() => {
    const d: ReachData = { production, artists, cases, today, hiring, website, marketing, audience, press, work, around: { media, press, names: { bookings: artists.bookings, cases }, today } };
    return today ? reach(d, episode) : [];
  }, [production, artists, cases, today, hiring, website, marketing, audience, press, media, work, episode]);
  return { list: all.filter((x) => !x.fn || may(x.fn, episode.id, "read")), left: all.filter((x) => x.fn && !may(x.fn, episode.id, "read")).length };
}

/** One list of every place that still has the old time or date. */
export function ReachPanel({ episode }: { episode: Episode }) {
  const { list, left } = useReach(episode);
  return (
    <section className="panel" aria-label="What a change still has to reach">
      <h2>What a change still has to reach</h2>
      <p>{list.length ? "These places still have an old time or date. Each one leaves the list when it is right." : left ? "Nothing here waits for you." : "Every place has the current times and dates."}</p>
      {list.length ? <ul className="rows">{list.map((x) => <li key={x.id}><div><b>{x.where}: <Link href={x.href}>{x.title}</Link></b><small>{x.text}{x.ownerId ? ` ${personName(x.ownerId)} looks after it.` : ""}</small></div>{x.out ? <span className="badge badge-blocked">Others already have it</span> : null}</li>)}</ul> : null}
      {left ? <p className="quiet">{left} more {left === 1 ? "place is" : "places are"} in parts of the portal that your role cannot open.</p> : null}
    </section>
  );
}

/** Says what a text gets wrong about times and dates that have changed. */
export function useStale(): (scope: string, ...texts: string[]) => string[] {
  const production = useProduction(), artists = useArtists(), cases = useAllCases(), today = useToday();
  const { episodes } = useSetup();
  return useMemo(() => {
    const facts = new Map(today ? episodes.map((e) => [e.id, oldFacts({ production, artists, cases, today }, e)]) : []);
    return (scope, ...texts) => staleIn(texts.join("\n"), facts.get(scope) ?? []);
  }, [production, artists, cases, today, episodes]);
}
export function StaleNote({ scope, texts }: { scope: string; texts: string[] }) {
  const found = useStale()(scope, ...texts);
  return found.length ? <p className="returned">{found.join(" ")}</p> : null;
}
