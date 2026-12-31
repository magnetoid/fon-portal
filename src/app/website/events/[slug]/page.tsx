import type { Metadata } from "next";
import { EventPage } from "@/components/website/pages";
import { bySlug } from "@/data/website";
import { siteForTitle } from "@/lib/site-title";

type Props = { params: Promise<{ slug: string }> };

/** The name that is public right now. A draft never gives away its title. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: bySlug((await siteForTitle()).website, slug, "")?.c.name ?? "Event" };
}

export default async function Page({ params }: Props) { return <EventPage slug={(await params).slug} />; }
