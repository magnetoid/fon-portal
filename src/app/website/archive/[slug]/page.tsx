import type { Metadata } from "next";
import { SeasonPage } from "@/components/website/pages";
import { siteForTitle } from "@/lib/site-title";

type Props = { params: Promise<{ slug: string }> };

/** The name that is public right now. A draft never gives away its title. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: (await siteForTitle()).website.seasons.map((x) => `Season ${x.n}`).find((x) => x.toLowerCase().replace(" ", "-") === slug) ?? "Season" };
}

export default async function Page({ params }: Props) { return <SeasonPage slug={(await params).slug} />; }
