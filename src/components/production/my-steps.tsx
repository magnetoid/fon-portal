"use client";

import Link from "next/link";
import { productionSteps } from "@/data/production-steps";
import { useProduction } from "@/data/production-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";

/** What production waits for from one person, or from anybody when `personId` is empty. */
export function useProductionSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  return productionSteps(useProduction(), useToday(), personId).filter((x) => inEpisode(x, episodeId) && may(x.fn, x.scope, x.right));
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
