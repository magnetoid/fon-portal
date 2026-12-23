"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { stageLabel, type Stage } from "@/data/hiring";
import { teamCard, type Person } from "@/data/people";
import { resetPeople, usePeopleAccess, type PeopleFunction } from "@/data/people-store";
import { useScopes } from "@/data/setup-store";
import { useWorkspace } from "../workspace";

/** Reading in the chosen episode, or anywhere when all of them are shown. */
export function useMayRead(name: PeopleFunction) {
  const { roleId, episodeId } = useWorkspace();
  const may = usePeopleAccess(roleId);
  const scopes = useScopes();
  return episodeId === "all" ? scopes.some((s) => may(name, s.id, "read")) : may(name, episodeId, "read");
}

/** The frame of every People screen. `needs` hides the screen from roles that cannot read it. */
export function PeoplePage({ title, note, needs, action, children }: { title: string; note?: string; needs?: PeopleFunction; action?: ReactNode; children: ReactNode }) {
  const path = usePathname();
  const allowed = { "People & organisation": useMayRead("People & organisation"), "Crew & freelancers": useMayRead("Crew & freelancers"), "Contracts & onboarding": useMayRead("Contracts & onboarding") };
  const links: [string, string, boolean][] = [
    ["People & organisation", "/directory", allowed["People & organisation"]], ["Crew & freelancers", "/crew", allowed["Crew & freelancers"]],
    ["Contracts & onboarding", "/onboarding", allowed["Contracts & onboarding"]], ["My profile", "/profile", true],
  ];
  return (
    <div className="work">
      <nav className="setup-nav people-nav" aria-label="People">{links.filter(([, , show]) => show).map(([label, href]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</nav>
      {needs && !allowed[needs] ? <div className="notice"><h1>{title}</h1><p>Your role cannot open this here.</p><Link href="/" className="button">Company Home</Link></div> : (
        <>
          <div className="page-heading"><div><h1>{title}</h1>{note ? <p>{note}</p> : null}</div>{action}</div>
          {children}
          <p className="sample-note">
            Sample people with invented names, saved in this browser only. Nothing is sent and nobody outside has access.{" "}
            <button type="button" className="text-button" onClick={() => window.confirm("Remove your changes to people, hiring and shifts and bring back the samples? Cases stay as they are.") && resetPeople()}>Reset people</button>
          </p>
        </>
      )}
    </div>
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
