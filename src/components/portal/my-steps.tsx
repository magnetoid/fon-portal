"use client";

import Link from "next/link";
import { mayUseCase } from "@/data/cases-store";
import { CASE_OF, portalSteps } from "@/data/portal";
import { usePortalData } from "@/data/portal-store";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";

/** Unused invitations, access that should end and arrival instructions, for one person or for anybody when `personId` is empty. */
export function usePortalSteps(roleId: string, episodeId: string, personId: string) {
  const { grants } = useSettings();
  const today = useToday();
  return portalSteps(usePortalData(), today, personId).filter((x) => inEpisode(x, episodeId) && mayUseCase(grants, roleId, { typeId: CASE_OF[x.role], scope: x.scope }, "edit"));
}
export function PortalSteps({ steps }: { steps: ReturnType<typeof usePortalSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From outside access">
      <h2>From outside access</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={`/outside-access?episode=${x.scope}`}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
