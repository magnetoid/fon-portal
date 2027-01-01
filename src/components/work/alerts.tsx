"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { alertOf, alertRules, goesTo, teamAlerts, type TeamAlert } from "@/data/alerts";
import { useCases } from "@/data/cases-store";
import { mayRun } from "@/data/me";
import { usePeople } from "@/data/people-store";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { CURRENT_PERSON_ID, inEpisode, personName, scopeLabel, type WorkItem } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { caseHref } from "../cases/parts";
import { recordHref } from "./work-record";

/** Late and stuck work of others that this person has to know about. */
export function useTeamAlerts(roleId: string, episodeId: string): TeamAlert[] {
  const work = useWork(), cases = useCases(roleId), people = usePeople(), today = useToday(), { quiet, above } = alertRules(useSettings().defaults), me = CURRENT_PERSON_ID;
  return useMemo(() => teamAlerts({ work, cases, people, today, rules: { quiet, above } }, me, mayRun), [work, cases, people, today, quiet, above, me]).filter((a) => inEpisode(a, episodeId));
}

const FIRST = 5;
export function TeamAlerts({ alerts }: { alerts: TeamAlert[] }) {
  const scopes = useScopes(), [all, setAll] = useState(false);
  if (!alerts.length) return null;
  return (
    <section className="panel held-up" aria-label="Needs your help">
      <h2>Needs your help</h2>
      <p className="quiet">Work of others that is late or stuck. It leaves this list when it moves on.</p>
      <ul className="rows">
        {(all ? alerts : alerts.slice(0, FIRST)).map((a) => (
          <li key={`${a.kind} ${a.id} ${a.title}`}>
            <div><Link href={a.kind === "case" ? caseHref(a.id) : recordHref(a.id)} scroll={false}><b>{a.title}</b></Link><small>{scopeLabel(scopes, a.scope)} · {personName(a.ownerId)}</small></div>
            <small className="wait-note">{a.text}</small>
          </li>
        ))}
      </ul>
      {alerts.length > FIRST && !all ? <button type="button" className="text-button" onClick={() => setAll(true)}>Show all {alerts.length}</button> : null}
    </section>
  );
}

/** One line under a task in a list: that it stands still, and who else sees that. The date and the status already show the rest. */
export function AlertNote({ item }: { item: WorkItem }) {
  const work = useWork(), people = usePeople(), today = useToday(), a = alertOf(item, today, alertRules(useSettings().defaults));
  if (!a || a.why === "free") return null;
  const to = a.above && item.ownerId ? goesTo(item, people, work) : null;
  if (!to && a.why !== "quiet") return null;
  return <small className="wait-note">{a.text}{to ? `. ${to === CURRENT_PERSON_ID ? "You see" : `${personName(to)} sees`} it too` : ""}</small>;
}
