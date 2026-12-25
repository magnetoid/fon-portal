import type { Metadata } from "next";
import { JobPage } from "@/components/website/jobs";
import { jobSlug, SAMPLE_HIRING } from "@/data/hiring";

type Props = { params: Promise<{ code: string }> };

/** The server knows only the sample. A draft or closed role never gives away its title. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return { title: SAMPLE_HIRING.vacancies.find((v) => jobSlug(v) === code && v.state === "open")?.title ?? "Job" };
}

export default async function Page({ params }: Props) { return <JobPage code={(await params).code} />; }
