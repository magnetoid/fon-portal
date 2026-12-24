import type { Metadata } from "next";
import { EventPage } from "@/components/website/pages";
import { bySlug } from "@/data/website";
import { SAMPLE_WEBSITE } from "@/data/website-sample";

type Props = { params: Promise<{ slug: string }> };

/** The server knows only the sample. The database will give it the names that staff publish. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: bySlug(SAMPLE_WEBSITE, slug, "")?.c.name ?? "Event" };
}

export default async function Page({ params }: Props) { return <EventPage slug={(await params).slug} />; }
