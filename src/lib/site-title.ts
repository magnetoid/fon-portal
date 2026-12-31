import { SAMPLE_HIRING, type Vacancy } from "@/data/hiring";
import { toJobs, toWebsite } from "@/data/public-site";
import { EMPTY_WEBSITE, type Website } from "@/data/website";
import { SAMPLE_WEBSITE } from "@/data/website-sample";
import { publicSite } from "./site";

/** What the title of a page is read from: the same as the page itself. */
export async function siteForTitle(): Promise<{ website: Website; jobs: Vacancy[] }> {
  const site = await publicSite();
  if (site === "down") return { website: EMPTY_WEBSITE, jobs: [] };
  return { website: site?.started ? toWebsite(site) : SAMPLE_WEBSITE, jobs: site?.started || site?.hiring ? toJobs(site) : SAMPLE_HIRING.vacancies };
}
