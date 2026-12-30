"use client";

import { useKeeper } from "@/data/offline-store";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Assistant } from "./assistant/launcher";
import { EventNotice } from "./signed-in";
import { SideMenu } from "./side-menu";
import { StaffOnly } from "./staff-only";
import { Toasts } from "./toast";
import { TopBar } from "./top-bar";
import { SiteShell } from "./website/site-shell";

/** The public website and the portal share one app, but never one frame. */
export function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  useKeeper();
  if (path === "/website" || path.startsWith("/website/")) return <SiteShell>{children}</SiteShell>;
  // A reader outside, and anybody who is not signed in, gets the page alone, without menus or search.
  if (path === "/shared-page" || path === "/login" || path === "/set-password") return children;
  return (
    <>
      <SideMenu />
      <div className="main">
        <TopBar />
        <main id="content" tabIndex={-1} className="page"><EventNotice /><StaffOnly>{children}</StaffOnly></main>
      </div>
      <Assistant />
      <Toasts />
    </>
  );
}
