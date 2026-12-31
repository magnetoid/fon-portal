"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { isStaff } from "@/data/dashboard";
import { MENU, published } from "@/data/website";
import { Logo } from "../logo";
import { useWorkspace } from "../workspace";
import { SiteChat } from "./chat";
import { CookieNotice } from "./cookies";
import { useIsReal, useSiteWebsite } from "./site-data";

const HREFS = ["/website", "/website/events", "/website/relive", "/website/about", "/website/blog"];

/** The frame of the public website. It has nothing of the staff portal except a way back. */
export function SiteShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const staff = isStaff(useWorkspace().roleId);
  const site = published(useSiteWebsite().pages.find((d) => d.id === "site"));
  const real = useIsReal();
  const [open, setOpen] = useState(false);
  const labels = site?.menu.length === MENU.length ? site.menu : MENU;
  const current = path.startsWith("/website/archive") ? "/website/events" : HREFS.find((h) => h !== "/website" && path.startsWith(h)) ?? (path === "/website" ? "/website" : "");
  const links = HREFS.map((href, i) => <Link key={href} href={href} aria-current={current === href ? "page" : undefined} onClick={() => setOpen(false)}>{labels[i]}</Link>);
  return (
    <div className="site">
      {real ? null : <div className="site-preview-bar"><span>Sample website · not on the internet</span>{staff ? <Link href="/website-cms">Back to the portal</Link> : null}</div>}
      <header className="site-top">
        <Link href="/website" aria-label={`${site?.title ?? "Freaks of Nature"}, home`}><Logo large /></Link>
        <button type="button" className="site-menu-button" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(!open)}>Menu</button>
        <nav id="site-menu" aria-label="Main" data-open={open}>{links}</nav>
        <Link className="site-button" href="/website/events">Explore events</Link>
        <Link className="site-button yellow" href="/website/relive">Relive</Link>
      </header>
      <main id="content" tabIndex={-1}>{children}</main>
      <footer className="site-foot"><Logo large /><p>{site?.text}</p><nav aria-label="Footer">{links}<Link href="/website/jobs" aria-current={path.startsWith("/website/jobs") ? "page" : undefined}>Jobs</Link>{[["/website/news", "News"], ["/website/cookies", "Cookies"]].map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</nav></footer>
      {path === "/website/cookies" ? null : <CookieNotice />}
      <SiteChat />
    </div>
  );
}
