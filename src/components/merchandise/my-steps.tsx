"use client";

import Link from "next/link";
import { LEAD, merchSteps, type MerchStep } from "@/data/merchandise";
import { isSignedIn } from "@/data/me";
import { useMerchandise } from "@/data/merchandise-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { MERCH } from "./parts";

/** Merchandise work that waits for one person, or for anybody when `personId` is empty. */
export function useMerchSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  const s = useMerchandise();
  // Nobody signs in as the commercial lead, so that work waits for everybody with the right to do it.
  return [...merchSteps(s, personId), ...(isSignedIn() && personId ? merchSteps(s, LEAD) : [])].filter((x) => inEpisode(x, episodeId) && may(MERCH, x.scope, x.right));
}

export function MerchSteps({ steps }: { steps: MerchStep[] }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From merchandise">
      <h2>From merchandise</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
