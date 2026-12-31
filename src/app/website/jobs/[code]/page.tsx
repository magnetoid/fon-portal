import type { Metadata } from "next";
import { JobPage } from "@/components/website/jobs";
import { jobSlug } from "@/data/hiring";
import { siteForTitle } from "@/lib/site-title";

type Props = { params: Promise<{ code: string }> };

/** The name that is public right now. A draft never gives away its title. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return { title: (await siteForTitle()).jobs.find((v) => jobSlug(v) === code && v.state === "open")?.title ?? "Job" };
}

export default async function Page({ params }: Props) { return <JobPage code={(await params).code} />; }
