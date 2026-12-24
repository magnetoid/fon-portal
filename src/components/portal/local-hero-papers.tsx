"use client";

import Link from "next/link";
import { useCases } from "@/data/cases-store";
import { fromLocalHero } from "@/data/portal";
import { caseHref, DueText, StateBadge } from "../cases/parts";
import { FileLink } from "../purchases/parts";

/** Read from the case, so an accepted plan shows here at once and nobody types it again. */
export function LocalHeroPapers({ scope }: { scope: string }) {
  const list = fromLocalHero(useCases("full"), scope);
  if (!list.length) return null;
  return (
    <section className="panel" aria-label="From the Local Hero">
      <h2>From the Local Hero</h2>
      <ul className="rows">{list.map((x) => (
        <li key={x.id}>
          <div><Link href={caseHref(x.caseId)}><b>{x.title}</b></Link><small>{x.party} · {x.accepted ? `Version ${x.accepted.n} is in force` : "Nothing accepted yet"}{x.state === "requested" ? <> · <DueText due={x.due} /></> : null}</small>{x.accepted ? <FileLink link={x.accepted.link} /> : null}</div>
          <StateBadge state={x.state} />
        </li>
      ))}</ul>
    </section>
  );
}
