"use client";

import Link from "next/link";
import { aiSteps } from "@/data/ai";
import { useAi } from "@/data/ai-store";
import { useAccess, useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";

/** Drafts to read, work to take over and versions to decide on. For anybody when `personId` is empty. */
export function useAiSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  return aiSteps(useAi(), { records: useSettings().knowledge, today: useToday() }).filter((x) => (!personId || x.ownerId === personId) && inEpisode(x, episodeId) && may("AI employees", x.scope, x.right) && (!x.fn || may(x.fn, x.scope, "read")));
}
export function AiSteps({ steps }: { steps: ReturnType<typeof useAiSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From AI employees">
      <h2>From AI employees</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
