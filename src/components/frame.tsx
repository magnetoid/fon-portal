"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Icon } from "./icon";
import { SideMenu } from "./side-menu";
import { StaffOnly } from "./staff-only";
import { TopBar } from "./top-bar";
import { SiteShell } from "./website/site-shell";

/** The public website and the portal share one app, but never one frame. */
export function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === "/website" || path.startsWith("/website/")) return <SiteShell>{children}</SiteShell>;
  return (
    <>
      <SideMenu />
      <div className="main">
        <TopBar />
        <main id="content" tabIndex={-1} className="page"><StaffOnly>{children}</StaffOnly></main>
      </div>
      <button type="button" className="assistant" disabled title="Not built yet"><Icon name="brain" size={18} />Assistant</button>
    </>
  );
}
