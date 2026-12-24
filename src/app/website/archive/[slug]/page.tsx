import type { Metadata } from "next";
import { SeasonPage } from "@/components/website/pages";
import { SAMPLE_WEBSITE } from "@/data/website-sample";

type Props = { params: Promise<{ slug: string }> };

/** The server knows only the sample. The database will give it the names that staff publish. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: SAMPLE_WEBSITE.seasons.map((x) => `Season ${x.n}`).find((x) => x.toLowerCase().replace(" ", "-") === slug) ?? "Season" };
}

export default async function Page({ params }: Props) { return <SeasonPage slug={(await params).slug} />; }
