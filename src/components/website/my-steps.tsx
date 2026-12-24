"use client";

import Link from "next/link";
import { useProduction } from "@/data/production-store";
import { useAccess } from "@/data/settings-store";
import { useScopes, useSetup } from "@/data/setup-store";
import { websiteSteps } from "@/data/website";
import { useWebsite } from "@/data/website-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useAround } from "./cms";

/** Public pages that no longer fit, and recordings to check. For anybody when `personId` is empty. */
export function useWebsiteSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  return websiteSteps(useWebsite(), useAround(), useProduction(), useSetup().episodes).filter((x) => (!personId || x.ownerId === personId) && inEpisode(x, episodeId) && may("Website CMS", x.scope, x.right));
}
export function WebsiteSteps({ steps }: { steps: ReturnType<typeof useWebsiteSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From the website">
      <h2>From the website</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
