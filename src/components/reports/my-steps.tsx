"use client";

import Link from "next/link";
import { reportSteps } from "@/data/reports";
import { useReports } from "@/data/reports-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { REPORTING } from "./parts";

/** Regular reports that are due. For anybody when `personId` is empty. */
export function useReportSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  return reportSteps(useReports(), useToday()).filter((x) => (!personId || x.ownerId === personId) && inEpisode(x, episodeId) && may(REPORTING, x.scope, "edit"));
}
export function ReportSteps({ steps }: { steps: ReturnType<typeof useReportSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From reports">
      <h2>From reports</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
