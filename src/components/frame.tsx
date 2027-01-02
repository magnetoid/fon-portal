"use client";

import { useDensity } from "@/data/density";
import { isWebsite, useLook, useTheme } from "@/data/theme";
import { useKeeper } from "@/data/offline-store";
import { usePathname } from "next/navigation";
import { useLayoutEffect, type ReactNode } from "react";
import { Assistant } from "./assistant/launcher";
import { SaveNotice } from "./signed-in";
import { SideMenu } from "./side-menu";
import { StaffOnly } from "./staff-only";
import { Toasts } from "./toast";
import { TopBar } from "./top-bar";

/** The public website and the portal share one app, but never one frame. The website brings its own, in app/website/layout.tsx. */
export function Frame({ children }: { children: ReactNode }) {
  const path = usePathname();
  useKeeper();
  // A reader outside, and anybody who is not signed in, gets the page alone, without menus or search.
  const alone = isWebsite(path) || ["/shared-page", "/shared", "/login", "/set-password", "/welcome", "/my-portal"].includes(path), density = useDensity();
  // On the whole document, because dialogs and the lists of drop-downs are drawn outside the page.
  useLayoutEffect(() => {
    if (alone || density === "compact") return;
    document.documentElement.dataset.density = density;
    return () => { delete document.documentElement.dataset.density; };
  }, [alone, density]);
  const dark = useTheme() === "dark" && !isWebsite(path);
  useLayoutEffect(() => {
    if (dark) document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme;
  }, [dark]);
  const picked = useLook(), look = isWebsite(path) ? "fon" : picked;
  useLayoutEffect(() => {
    if (look === "fon") delete document.documentElement.dataset.look; else document.documentElement.dataset.look = look;
  }, [look]);
  if (alone) return children;
  return (
    <>
      <SideMenu />
      <div className="main">
        <TopBar />
        <main id="content" tabIndex={-1} className="page"><SaveNotice /><StaffOnly>{children}</StaffOnly></main>
      </div>
      <Assistant />
      <Toasts />
    </>
  );
}
