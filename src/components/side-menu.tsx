"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useCases } from "@/data/cases-store";
import { unreadIn } from "@/data/shared";
import { useShared } from "@/data/shared-store";
import { CURRENT_PERSON_ID, workQueue } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { menuFor, type MenuItem } from "@/data/dashboard";
import { stepsFor } from "./cases/my-steps";
import { useArtistSteps } from "./artists/my-steps";
import { useCommercialSteps } from "./commercial/my-steps";
import { useFinanceSteps } from "./finance/my-steps";
import { useCreativeSteps } from "./creative/my-steps";
import { useMerchSteps } from "./merchandise/my-steps";
import { useMarketingSteps } from "./marketing/my-steps";
import { useHiringSteps } from "./people/my-steps";
import { useProductionSteps } from "./production/my-steps";
import { usePurchaseSteps } from "./purchases/my-steps";
import { Icon } from "./icon";
import { Logo } from "./logo";
import { useWorkspace } from "./workspace";

function MenuLink({ item, current, badge, badgeNote }: { item: MenuItem; current: boolean; badge: number; badgeNote: string }) {
  return (
    <Link href={item.href} className="menu-item" aria-current={current ? "page" : undefined}>
      <span className="menu-icon">
        <Icon name={item.icon} />
        {badge ? <small aria-hidden="true">{badge}</small> : null}
      </span>
      <span>{item.label}</span>
      {badge ? <span className="sr-only">, {badge} {badgeNote}</span> : null}
    </Link>
  );
}

export function SideMenu() {
  const { roleId, episodeId } = useWorkspace();
  const today = useToday();
  const waiting = workQueue(useWork(), { episodeId, scopes: [], today, ownerId: CURRENT_PERSON_ID }).waiting.length + stepsFor(useCases(roleId), episodeId, CURRENT_PERSON_ID).length + useHiringSteps(roleId, episodeId, CURRENT_PERSON_ID).length + useArtistSteps(roleId, episodeId, CURRENT_PERSON_ID).length + usePurchaseSteps(roleId, episodeId, CURRENT_PERSON_ID).length + useProductionSteps(roleId, episodeId, CURRENT_PERSON_ID).length + useCommercialSteps(roleId, episodeId, CURRENT_PERSON_ID).length + useFinanceSteps(roleId, episodeId, CURRENT_PERSON_ID).length + useMerchSteps(roleId, episodeId, CURRENT_PERSON_ID).length + useCreativeSteps(roleId, episodeId, CURRENT_PERSON_ID).length + useMarketingSteps(roleId, episodeId, CURRENT_PERSON_ID).length;
  const { rooms, messages, read } = useShared();
  const unread = rooms.reduce((sum, r) => sum + unreadIn(messages, read, r.id), 0);
  const badges: Record<string, number> = { "/my-work": waiting, "/chat": unread };
  const pathname = usePathname();
  const menu = useRef<HTMLElement>(null);
  // On a phone the menu is a bar that scrolls sideways, so the current screen may be out of sight.
  useEffect(() => {
    const current = menu.current?.querySelector<HTMLElement>("[aria-current]");
    if (menu.current && current) menu.current.scrollLeft = current.offsetLeft - (menu.current.clientWidth - current.offsetWidth) / 2;
  }, [pathname]);
  const items = menuFor(roleId);
  const links = (group: MenuItem["group"]) =>
    items.filter((i) => i.group === group).map((i) => <MenuLink key={i.href} item={i} current={pathname === i.href} badge={badges[i.href] ?? 0} badgeNote={i.href === "/chat" ? "unread" : "waiting"} />);

  return (
    <aside ref={menu} className="side-menu">
      <Link href="/" className="menu-logo" aria-label="Freaks of Nature, Company Home">
        <Logo />
      </Link>
      <nav aria-label="Main">{links("main")}</nav>
      <nav aria-label="Support" className="menu-support">{links("support")}</nav>
    </aside>
  );
}
