import type { Metadata } from "next";
import { PostPage } from "@/components/website/pages";
import { articles } from "@/data/website";
import { siteForTitle } from "@/lib/site-title";

type Props = { params: Promise<{ slug: string }> };

/** The name that is public right now. A draft never gives away its title. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: articles((await siteForTitle()).website).find((x) => x.c.slug === slug)?.c.title ?? "Article" };
}

export default async function Page({ params }: Props) { return <PostPage slug={(await params).slug} />; }
