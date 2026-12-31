"use client";

import Link from "next/link";
import { riderChanged, riderOf } from "@/data/artists";
import { purchaseSteps, type PurchaseStep } from "@/data/purchases";
import { usePurchasing } from "@/data/purchases-store";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";
import { useArtistData } from "../artists/parts";
import { purchaseHref } from "./parts";

/** Purchasing that waits for one person, or for anybody when `personId` is empty. */
export function usePurchaseSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  const s = usePurchasing(), { s: artists, cases } = useArtistData();
  const riders = s.purchases.filter((p) => p.forBooking && !p.closed && (!personId || p.ownerId === personId) && may("Bookings", p.scope, "read") && riderChanged(riderOf(artists.bookings.find((b) => b.id === p.forBooking), cases), p.rider)).map((p): PurchaseStep => ({ id: `${p.id} rider`, purchaseId: p.id, scope: p.scope, title: p.title, text: "Check the changed rider", tab: "request", ownerId: p.ownerId }));
  return [...purchaseSteps(s, useToday(), personId), ...riders].filter((x) => inEpisode(x, episodeId) && may("Purchases", x.scope, x.text === "Approve the purchase" ? "approve" : "edit")).map((x) => ({ ...x, href: purchaseHref(x.purchaseId, x.tab) }));
}

export function PurchaseSteps({ steps }: { steps: (PurchaseStep & { href: string })[] }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From purchases">
      <h2>From purchases</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
