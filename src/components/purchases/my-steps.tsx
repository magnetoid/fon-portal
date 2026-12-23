"use client";

import Link from "next/link";
import { purchaseSteps, type PurchaseStep } from "@/data/purchases";
import { usePurchasing } from "@/data/purchases-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { purchaseHref } from "./parts";

/** Purchasing that waits for one person, or for anybody when `personId` is empty. */
export function usePurchaseSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  return purchaseSteps(usePurchasing(), useToday(), personId).filter((x) => inEpisode(x, episodeId) && may("Purchases", x.scope, x.text === "Approve the purchase" ? "approve" : "edit"));
}

export function PurchaseSteps({ steps }: { steps: PurchaseStep[] }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From purchases">
      <h2>From purchases</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={purchaseHref(x.purchaseId, x.tab)}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
