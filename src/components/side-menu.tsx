"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { menuFor, type MenuItem } from "@/data/dashboard";
import { Icon } from "./icon";
import { Logo } from "./logo";
import { useWorkspace } from "./workspace";

function MenuLink({ item, current }: { item: MenuItem; current: boolean }) {
  return (
    <Link href={item.href} className="menu-item" aria-current={current ? "page" : undefined}>
      <span className="menu-icon">
        <Icon name={item.icon} />
        {item.badge ? <small aria-hidden="true">{item.badge}</small> : null}
      </span>
      <span>{item.label}</span>
      {item.badge ? <span className="sr-only">, {item.badge} waiting</span> : null}
    </Link>
  );
}

export function SideMenu() {
  const { roleId } = useWorkspace();
  const pathname = usePathname();
  const items = menuFor(roleId);
  const links = (group: MenuItem["group"]) =>
    items.filter((i) => i.group === group).map((i) => <MenuLink key={i.href} item={i} current={pathname === i.href} />);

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
