"use client";

import Link from "next/link";
import { money } from "@/data/artists";
import { useArtists } from "@/data/artists-store";
import { audienceSteps } from "@/data/audience";
import { useAllCases } from "@/data/cases-store";
import { commissions } from "@/data/credit";
import { useFinance } from "@/data/finance-store";
import { placementSteps } from "@/data/marketing";
import { ownerOr } from "@/data/me";
import { useAudience, useMarketing, usePress, useService } from "@/data/marketing-store";
import { useMedia } from "@/data/media-store";
import { pressSteps } from "@/data/press";
import { useNow } from "@/data/production-store";
import { serviceSteps } from "@/data/service";
import { useAccess } from "@/data/settings-store";
import { useScopes } from "@/data/setup-store";
import { inEpisode, scopeLabel } from "@/data/work";
import { useToday } from "@/data/work-store";

/** Posts, reviews, guests and commission that wait for one person, or for anybody when `personId` is empty. */
export function useMarketingSteps(roleId: string, episodeId: string, personId: string) {
  const may = useAccess(roleId);
  const today = useToday();
  const now = useNow();
  const s = useMarketing();
  const { sales } = useFinance();
  const names = { bookings: useArtists().bookings, cases: useAllCases() };
  const m = useMedia();
  const others = [...audienceSteps(useAudience()), ...pressSteps(usePress(), today), ...serviceSteps(useService())];
  const pay = [...new Set(s.promoters.map((p) => p.scope))].filter((scope) => may("Promoter & creator links", scope, "finance")).flatMap((scope) => commissions(s, sales, scope).list.filter((c) => c.due !== c.approved).map((c) => ({ id: `commission ${c.promoterId} ${c.currency}`, text: "Approve a commission", title: `${s.promoters.find((p) => p.id === c.promoterId)!.name}: ${money(c.due, c.currency)}`, scope, ownerId: ownerOr("marketing-lead"), href: `/promoters?episode=${scope}`, fn: "Promoter & creator links", right: "approve" as const })));
  return [...placementSteps(s, m, names, new Date(now).toISOString(), today), ...others, ...pay].filter((x) => (!personId || x.ownerId === personId) && inEpisode(x, episodeId) && may(x.fn, x.scope, x.right));
}
export function MarketingSteps({ steps }: { steps: ReturnType<typeof useMarketingSteps> }) {
  const scopes = useScopes();
  if (!steps.length) return null;
  return (
    <section className="panel case-steps" aria-label="From marketing">
      <h2>From marketing</h2>
      <ul className="rows">{steps.map((x) => <li key={x.id}><div><Link href={x.href}><b>{x.text}</b></Link><small>{x.title} · {scopeLabel(scopes, x.scope)}</small></div></li>)}</ul>
    </section>
  );
}
