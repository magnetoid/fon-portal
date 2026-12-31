"use client";

import Link from "next/link";
import { hiringSteps } from "@/data/hiring";
import { useHiring, usePeopleAccess } from "@/data/people-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";

/** Decisions in hiring that wait for one person, or for anybody when `personId` is empty. */
export function useHiringSteps(roleId: string, episodeId: string, personId: string) {
  const may = usePeopleAccess(roleId);
  return hiringSteps(useHiring(), personId).filter((s) => inEpisode(s, episodeId) && may("Crew & freelancers", s.scope, "edit")).map((s) => ({ ...s, href: `/crew?view=hiring&role=${s.vacancyId}` }));
}

export function HiringSteps({ steps }: { steps: ReturnType<typeof useHiringSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From hiring">
      <h2>From hiring</h2>
      <ul className="rows">{steps.map((s) => <li key={s.id}><div><Link href={s.href}><b>{s.text}</b></Link><small>{s.title} · {scopeLabel(scopes, s.scope)}</small></div></li>)}</ul>
    </section>
  );
}
