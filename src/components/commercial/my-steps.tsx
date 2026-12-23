"use client";

import Link from "next/link";
import { commercialSteps, type CommercialStep } from "@/data/commercial";
import { useCommercial } from "@/data/commercial-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";

/** Sponsor and partner work that waits for one person, or for anybody when `personId` is empty. */
export function useCommercialSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  return commercialSteps(useCommercial(), useToday(), personId).filter((x) => inEpisode(x, episodeId) && may(x.fn, x.scope, x.right));
}

export function CommercialSteps({ steps }: { steps: CommercialStep[] }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From sponsors and partners">
      <h2>From sponsors and partners</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
