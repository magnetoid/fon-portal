"use client";

import type { ReactNode } from "react";
import { placementName, proposalState, stageLabel, type Commercial, type Line, type Opportunity, type Proposal, type ProposalState, type Stage } from "@/data/commercial";
import { resetCommercial, useCommercial } from "@/data/commercial-store";
import { money } from "@/data/artists";
import { isSignedIn } from "@/data/me";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode } from "@/data/work";
import { useToday } from "@/data/work-store";
import { ModulePage } from "../module-page";
import { useWorkspace } from "../workspace";

export type CommercialFunction = "Sponsor pipeline" | "Sponsorship proposals" | "Sponsorship fulfilment" | "Partners & Local Heroes" | "Forms, consent & access";
const LINKS: [string, string, CommercialFunction][] = [["Sponsor pipeline", "/sponsors", "Sponsor pipeline"], ["Sponsorship proposals", "/proposals", "Sponsorship proposals"], ["Sponsorship fulfilment", "/fulfilment", "Sponsorship fulfilment"], ["Partners & Local Heroes", "/partners", "Partners & Local Heroes"], ["Responsibilities & drives", "/responsibilities", "Partners & Local Heroes"], ["Forms, consent & access", "/forms", "Forms, consent & access"]];

export function CommercialPage(props: { title: string; note?: string; needs: CommercialFunction; action?: ReactNode; children: ReactNode }) {
  return (
    <ModulePage {...props} module="Commercial & Partners" links={LINKS} onReset={resetCommercial} resetLabel="Reset sponsors and partners"
      sample={isSignedIn() ? "What you add is shared with colleagues who may see it. The samples are in this browser only, and they step aside in an event that has its own records. Nothing is sent, signed or invoiced." : "Sample companies and people with invented names, saved in this browser only. Nothing is sent, signed or invoiced."}
      resetQuestion={isSignedIn() ? "Bring back the sample sponsors, partners and consent? What you share with others stays." : "Remove your changes to sponsors, partners and consent and bring back the samples? Cases and tasks stay as they are."} />
  );
}

/** What one function shows this role in the chosen episode, and where it may add something. */
export function useCommercialData(fn: CommercialFunction) {
  const { roleId, episodeId } = useWorkspace();
  const may = useAccess(roleId);
  const scopes = useScopes();
  const s = useCommercial();
  const visible = (x: { scope: string }) => inEpisode(x, episodeId) && may(fn, x.scope, "read");
  const mine = scopes.filter((x) => may(fn, x.id, "edit"));
  return { s, scopes, today: useToday(), visible, mine, first: mine.find((x) => x.id === episodeId) ?? mine.at(-1), can: (scope: string, right: Parameters<typeof may>[2]) => may(fn, scope, right), may, roleId, episodeId };
}

const STAGE: Partial<Record<Stage, string>> = { deck: "in-progress", review: "review", sent: "in-progress", negotiation: "in-progress", won: "done", lost: "blocked" };
export const StageBadge = ({ stage }: { stage: Stage }) => <span className={`badge badge-${STAGE[stage] ?? ""}`}>{stageLabel(stage)}</span>;
const PROPOSAL: Record<ProposalState, [string, string]> = { review: ["Waits for review", "review"], returned: ["Changes asked", "blocked"], approved: ["Approved, not sent", "in-progress"], sent: ["Sent", "in-progress"], replaced: ["Replaced", ""], won: ["Won", "done"] };
export const ProposalBadge = ({ o, p }: { o: Opportunity; p: Proposal }) => { const [text, colour] = PROPOSAL[proposalState(o, p)]; return <span className={`badge badge-${colour}`}>{text}</span>; };

export const Places = ({ s, lines }: { s: Commercial; lines: Line[] }) => <ul className="plain-list">{lines.map((l) => <li key={l.placementId}>{l.quantity} × {placementName(s, l.placementId)}</li>)}</ul>;
export const amountText = (p: { cash: number; contra: number; inKind: number }, currency: string) =>
  [[p.cash, "cash"], [p.contra, "goods in exchange"], [p.inKind, "services"]].filter(([n]) => n).map(([n, kind]) => `${money(n as number, currency)} ${kind}`).join(" + ") || "No amount";
export const salesHref = (id: string) => `/sponsors?opportunity=${id}`;
