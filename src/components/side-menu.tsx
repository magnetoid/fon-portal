"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CURRENT_PERSON_ID, workQueue } from "@/data/work";
import { useToday, useWork } from "@/data/work-store";
import { menuFor, type MenuItem } from "@/data/dashboard";
import { Icon } from "./icon";
import { Logo } from "./logo";
import { useWorkspace } from "./workspace";

function MenuLink({ item, current, badge }: { item: MenuItem; current: boolean; badge: number }) {
  return (
    <Link href={item.href} className="menu-item" aria-current={current ? "page" : undefined}>
      <span className="menu-icon">
        <Icon name={item.icon} />
        {badge ? <small aria-hidden="true">{badge}</small> : null}
      </span>
      <span>{item.label}</span>
      {badge ? <span className="sr-only">, {badge} waiting</span> : null}
    </Link>
  );
}

export function SideMenu() {
  const { roleId, episodeId } = useWorkspace();
  const today = useToday();
  const waiting = workQueue(useWork(), { episodeId, scopes: [], today, ownerId: CURRENT_PERSON_ID }).waiting.length;
  const pathname = usePathname();
  const items = menuFor(roleId);
  const links = (group: MenuItem["group"]) =>
    items.filter((i) => i.group === group).map((i) => <MenuLink key={i.href} item={i} current={pathname === i.href} badge={i.href === "/my-work" ? waiting : 0} />);

  return (
    <aside className="side-menu">
      <Link href="/" className="menu-logo" aria-label="Freaks of Nature, Company Home">
        <Logo />
      </Link>
      <nav aria-label="Main">{links("main")}</nav>
      <nav aria-label="Support" className="menu-support">{links("support")}</nav>
    </aside>
  );
}
