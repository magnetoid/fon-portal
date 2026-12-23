"use client";

import Link from "next/link";
import { artistSteps } from "@/data/artists";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { bookingHref, useArtistData } from "./parts";

/** Decisions about artists that wait for one person, or for anybody when `personId` is empty. */
export function useArtistSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  const { s, cases, today } = useArtistData();
  return artistSteps(s, cases, today, personId).filter((x) => inEpisode(x, episodeId) && may("Bookings", x.scope, "edit"));
}

const TAB: Record<string, string> = { "Send the day sheet again": "day", "Change what the artist sent back": "artist" };
export function ArtistSteps({ steps }: { steps: ReturnType<typeof artistSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From artists">
      <h2>From artists</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={bookingHref(x.bookingId, TAB[x.text] ?? "offer")}><b>{x.text}</b></Link><small>{x.artist} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
