"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Vacancy } from "@/data/hiring";
import { previewOf, problemWith, versionOf, type Ref } from "@/data/media";
import { useMedia } from "@/data/media-store";
import { useHiring } from "@/data/people-store";
import { toJobs, toWebsite, type PublicSite } from "@/data/public-site";
import type { Website } from "@/data/website";
import { useWebsite } from "@/data/website-store";
import { useToday } from "@/data/work-store";

type Files = PublicSite["files"];
type Site = { files: Files | null; website: Website | null; jobs: Vacancy[] | null; hours: PublicSite["hours"] };
const SAMPLE: Site = { files: null, website: null, jobs: null, hours: null };
const Data = createContext<Site>(SAMPLE);

/** Gives the public pages what the server read. Without it, or before anything is published, they show the sample. */
export function SiteData({ site, children }: { site: PublicSite | null; children: ReactNode }) {
  const value = useMemo<Site>(() => (site ? { files: site.started ? site.files : null, website: site.started ? toWebsite(site) : null, jobs: site.started || site.hiring ? toJobs(site) : null, hours: site.hours } : SAMPLE), [site]);
  return <Data value={value}>{children}</Data>;
}
/** The published website, or the one in this browser: the sample for visitors, and the drafts in a preview for staff. */
export function useSiteWebsite(): Website {
  const own = useWebsite();
  return useContext(Data).website ?? own;
}
/** The addresses of one picture or film. Visitors get what the server found, and staff what their library says today. */
export function useSiteFile(r: Ref | null): { picture: string; film: string } {
  const m = useMedia(), today = useToday(), { files } = useContext(Data), none = { picture: "", film: "" };
  if (!r) return none;
  if (files) return files.find((f) => f.assetId === r.assetId && f.n === r.pin) ?? none;
  const v = problemWith(m, r, "Website", today) ? undefined : versionOf(m, r);
  return v ? { picture: previewOf(v), film: v.link } : none;
}
export const useIsReal = () => !!useContext(Data).website;
export const useSiteHours = () => useContext(Data).hours;
export function useSiteJobs(): { real: boolean; jobs: Vacancy[] } {
  const own = useHiring().vacancies, { jobs } = useContext(Data);
  return { real: !!jobs, jobs: jobs ?? own };
}
