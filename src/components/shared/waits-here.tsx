"use client";

import Link from "next/link";
import { useScopes } from "@/data/setup-store";
import { scopeLabel, type Scope } from "@/data/work";

type Step = { id: string; text: string; title: string; scope: Scope; href: string };
const SHOWN = 5;

/** What waits in one module, on its first page. The same steps as in My Work, but of everybody. */
export function WaitsHere({ steps, mine }: { steps: Step[]; /** How many of them wait for the reader. */ mine: number }) {
  const scopes = useScopes();
  const row = (x: Step) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>;
  const more = steps.slice(SHOWN);
  return (
    <section className="panel case-steps" aria-label="What waits here">
      <header>
        <div><h2>What waits here</h2><p>{steps.length ? `${steps.length} ${steps.length === 1 ? "step" : "steps"}, ${mine || "none"} for you.` : "Nothing waits right now."}</p></div>
        {mine ? <Link href="/my-work" className="button button-small">My Work</Link> : null}
      </header>
      {steps.length ? <ul className="rows">{steps.slice(0, SHOWN).map(row)}</ul> : null}
      {more.length ? <details><summary>{more.length} more</summary><ul className="rows">{more.map(row)}</ul></details> : null}
    </section>
  );
}
