"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Vacancy } from "@/data/hiring";
import { useHiring } from "@/data/people-store";
import { toJobs, toWebsite, type PublicSite } from "@/data/public-site";
import type { Website } from "@/data/website";
import { useWebsite } from "@/data/website-store";

type Site = { website: Website | null; jobs: Vacancy[] | null; hours: PublicSite["hours"] };
const SAMPLE: Site = { website: null, jobs: null, hours: null };
const Data = createContext<Site>(SAMPLE);

/** Gives the public pages what the server read. Without it, or before anything is published, they show the sample. */
export function SiteData({ site, children }: { site: PublicSite | null; children: ReactNode }) {
  const value = useMemo<Site>(() => (site ? { website: site.started ? toWebsite(site) : null, jobs: site.started || site.hiring ? toJobs(site) : null, hours: site.hours } : SAMPLE), [site]);
  return <Data value={value}>{children}</Data>;
}
/** The published website, or the one in this browser: the sample for visitors, and the drafts in a preview for staff. */
export function useSiteWebsite(): Website {
  const own = useWebsite();
  return useContext(Data).website ?? own;
}
export const useIsReal = () => !!useContext(Data).website;
export const useSiteHours = () => useContext(Data).hours;
export function useSiteJobs(): { real: boolean; jobs: Vacancy[] } {
  const own = useHiring().vacancies, { jobs } = useContext(Data);
  return { real: !!jobs, jobs: jobs ?? own };
}
