"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { stageLabel, type Stage } from "@/data/hiring";
import { teamCard, type Person } from "@/data/people";
import { resetPeople, type PeopleFunction } from "@/data/people-store";
import { ModulePage } from "../module-page";

const LINKS: [string, string, PeopleFunction?][] = [["People & organisation", "/directory", "People & organisation"], ["Crew & freelancers", "/crew", "Crew & freelancers"], ["Contracts & onboarding", "/onboarding", "Contracts & onboarding"], ["My profile", "/profile"]];

export function PeoplePage(props: { title: string; note?: string; needs?: PeopleFunction; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage {...props} module="People" links={LINKS} onReset={resetPeople} resetLabel="Reset people"
      sample="Sample people with invented names, saved in this browser only. Nothing is sent and nobody outside has access."
      resetQuestion="Remove your changes to people, hiring and shifts and bring back the samples? Cases stay as they are." />
  );
}

const COLOURS: Partial<Record<Stage, string>> = { received: "review", interview: "in-progress", selected: "in-progress", hired: "done", declined: "blocked" };
export const StageBadge = ({ stage }: { stage: Stage }) => <span className={`badge badge-${COLOURS[stage] ?? ""}`}>{stageLabel(stage)}</span>;
export const Done = ({ done, label, waiting = "Open" }: { done: boolean; label: string; waiting?: string }) => <span className={`badge badge-${done ? "done" : ""}`} aria-label={`${label}: ${done ? "done" : waiting}`}>{done ? "Done" : waiting}</span>;

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

/** Exactly what colleagues see. */
export function TeamCard({ person, team }: { person: Person; team: string }) {
  const card = teamCard(person);
  return (
    <div className="team-card">
      <div className="team-card-top"><i aria-hidden="true">{initials(card.name)}</i><div><h2>{card.name || "No name"}</h2><p className="quiet">{card.title || "No title"} · {team || "No team"}</p></div></div>
      {person.vacant ? <span className="badge">Open position</span> : null}
      <dl className="summary">
        <div><dt>Time zone</dt><dd>{card.zone || "–"}</dd></div>
        <div><dt>Away</dt><dd>{card.away || "–"}</dd></div>
      </dl>
      {person.vacant ? null : (
        <div className="inline-actions">
          <Link className="button button-small" href="/chat">Chat</Link>
          {card.email ? <a className="button button-small" href={`mailto:${card.email}`}>Email</a> : null}
          {card.whatsapp ? <a className="button button-small" href={`https://wa.me/${card.whatsapp}`} target="_blank" rel="noreferrer">WhatsApp</a> : null}
        </div>
      )}
      {!person.vacant && !card.email && !card.whatsapp ? <p className="quiet stacked">This person has not shared an email address or a number.</p> : null}
    </div>
  );
}
