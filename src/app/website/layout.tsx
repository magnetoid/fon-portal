import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteData } from "@/components/website/site-data";
import { SiteShell } from "@/components/website/site-shell";
import { publicSite } from "@/lib/site";

export const metadata: Metadata = { title: { absolute: "Freaks of Nature", template: "%s · Freaks of Nature" }, robots: { index: false, follow: false } };

export default async function WebsiteLayout({ children }: { children: ReactNode }) {
  const site = await publicSite();
  // Never the sample in place of the real website, not even for a minute.
  if (site === "down") return <main className="site"><div className="site-body"><h1>Back in a minute</h1><p>The website does not answer right now. Please try again shortly.</p></div></main>;
  return <SiteData site={site}><SiteShell>{children}</SiteShell></SiteData>;
}
