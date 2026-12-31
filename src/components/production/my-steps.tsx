"use client";

import Link from "next/link";
import { changedRiders } from "@/data/production";
import { productionSteps } from "@/data/production-steps";
import { useProduction } from "@/data/production-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { useArtistData } from "../artists/parts";

/** What production waits for from one person, or from anybody when `personId` is empty. */
export function useProductionSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  const s = useProduction(), { s: artists, cases } = useArtistData();
  const riders = [...new Set(artists.bookings.map((b) => b.scope))].flatMap((scope) => changedRiders(s, artists, cases, scope)).filter((x) => !personId || x.ownerId === personId).map((x) => ({ id: `${x.booking.id} rider`, text: "Check the changed rider", title: x.booking.artist, scope: x.booking.scope, ownerId: x.ownerId, href: `/schedule?episode=${x.booking.scope}`, fn: "Stage scheduling", right: "edit" as const }));
  return [...productionSteps(s, useToday(), personId), ...riders].filter((x) => inEpisode(x, episodeId) && may(x.fn, x.scope, x.right));
}

export function ProductionSteps({ steps }: { steps: ReturnType<typeof productionSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From production">
      <h2>From production</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
