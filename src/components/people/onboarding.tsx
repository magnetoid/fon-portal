"use client";

import Link from "next/link";
import { nextSteps } from "@/data/cases";
import { mayUseCase, useCases } from "@/data/cases-store";
import { crewCases, readiness } from "@/data/hiring";
import { crewAccess, STATE_LABEL } from "@/data/portal";
import { usePortal } from "@/data/portal-store";
import { useHiring } from "@/data/people-store";
import { useSettings } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, personName, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { caseHref, DueText } from "../cases/parts";
import { useWorkspace } from "../workspace";
import { Done, PeoplePage } from "./parts";

const PARTS = ["Contract", "Badge", "Briefing", "Shift", "Access"];

/** Reads the crew cases. Everything is changed inside the case, so there is one record. */
export function OnboardingScreen() {
  const { episodeId, roleId } = useWorkspace();
  const { grants } = useSettings();
  const h = useHiring(), portal = usePortal(), today = useToday();
  const scopes = useScopes();
  const scope = scopes.some((s) => s.id === episodeId) ? episodeId : "company";
  const rows = crewCases(useCases(roleId)).filter((c) => !c.outcome && inEpisode(c, episodeId));
  return (
    <PeoplePage title="Contracts & onboarding" note="From the accepted offer to the first shift." needs="Contracts & onboarding"
      action={mayUseCase(grants, roleId, { typeId: "crew", scope }, "edit") ? <Link className="button button-primary" href="/cases?type=crew&new=1">New contract</Link> : undefined}>
      {rows.length ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Contracts and onboarding">
          <table className="work-table entry">
            <thead><tr>{["Person", ...PARTS, "Next step", "Due"].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
            <tbody>{rows.map((c) => {
              const [step] = nextSteps(c), access = crewAccess(portal, h, c, today);
              return (
                <tr key={c.id}>
                  <th scope="row"><Link href={caseHref(c.id)}>{c.party}</Link><small>{c.contact ? `${c.contact} · ` : ""}{scopeLabel(scopes, c.scope)}</small></th>
                  {readiness(c, h).map((r) => <td key={r.label}><Done done={r.done} label={r.label} /></td>)}
                  <td><Done done={access === "active"} label="Access" waiting={access ? STATE_LABEL[access] : "Not invited"} /></td>
                  <td>{step.text}<small>{step.side === "them" ? c.party : personName(step.personId)}</small></td>
                  <td><DueText due={step.due} /></td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <p className="empty">Nobody is being prepared here. An accepted offer adds the person to this list.</p>}
      <p className="quiet stacked">Every part has its own state. A signed contract does not mean the badge or the briefing is ready. Access is done when the person has opened their own page. Invite them in <Link href="/outside-access">Outside access</Link>.</p>
    </PeoplePage>
  );
}
