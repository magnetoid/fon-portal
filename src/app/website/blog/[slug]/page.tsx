import type { Metadata } from "next";
import { PostPage } from "@/components/website/pages";
import { articles } from "@/data/website";
import { SAMPLE_WEBSITE } from "@/data/website-sample";

type Props = { params: Promise<{ slug: string }> };

/** The server knows only the sample. The database will give it the names that staff publish. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: articles(SAMPLE_WEBSITE).find((x) => x.c.slug === slug)?.c.title ?? "Article" };
}

export default async function Page({ params }: Props) { return <PostPage slug={(await params).slug} />; }
