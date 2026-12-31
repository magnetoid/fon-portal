"use client";

import Link from "next/link";
import { useMemo } from "react";
import { financeSteps, type FinanceStep } from "@/data/finance";
import { useFinance, useSources } from "@/data/finance-store";
import { isSignedIn } from "@/data/me";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { FINANCE } from "./parts";

const LEAD = "finance-lead";
/** Finance work that waits for one person, or for anybody when `personId` is empty. */
export function useFinanceSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  const f = useFinance();
  const src = useSources();
  const today = useToday();
  const steps = useMemo(() => {
    const mine = financeSteps(f, src, today, personId);
    // Nobody signs in as the finance lead, so that work waits for everybody with the right to do it.
    return isSignedIn() && personId ? [...mine, ...financeSteps(f, src, today, LEAD).filter((x) => !mine.some((y) => y.id === x.id))] : mine;
  }, [f, src, today, personId]);
  return steps.filter((x) => inEpisode(x, episodeId) && may(FINANCE, x.scope, x.right) && may(FINANCE, x.scope, "finance"));
}

export function FinanceSteps({ steps }: { steps: FinanceStep[] }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From finance">
      <h2>From finance</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
