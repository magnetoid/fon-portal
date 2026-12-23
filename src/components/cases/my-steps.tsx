"use client";

import Link from "next/link";
import { nextSteps, type Case } from "@/data/cases";
import { inEpisode } from "@/data/work";
import { caseHref, DueText } from "./parts";

export const stepsFor = (cases: Case[], episodeId: string, personId: string) =>
  cases.filter((c) => inEpisode(c, episodeId)).flatMap((c) => nextSteps(c).filter((s) => s.side === "fon" && (!personId || s.personId === personId)).map((s) => ({ ...s, party: c.party, code: c.code })));

/** Steps in cases, worked out from the case itself, so there is never a second copy to close. */
export function CaseSteps({ steps }: { steps: ReturnType<typeof stepsFor> }) {
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From cases">
      <h2>From cases</h2>
      <ul className="rows">{steps.map((s) => <li key={`${s.caseId} ${s.text}`}><div><Link href={caseHref(s.caseId)}><b>{s.text}</b></Link><small>{s.party} · {s.code}</small></div><DueText due={s.due} /></li>)}</ul>
    </section>
  );
}
