import type { Metadata } from "next";
import Link from "next/link";
import { UNBUILT_SCREENS } from "@/data/dashboard";

type Props = { params: Promise<{ slug: string }> };

// Only addresses the dashboard links to exist. Anything else is a 404.
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(UNBUILT_SCREENS).map((slug) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: UNBUILT_SCREENS[(await params).slug] };
}

export default async function NotBuiltPage({ params }: Props) {
  return (
    <div className="notice">
      <h1>{UNBUILT_SCREENS[(await params).slug]}</h1>
      <p>Not built yet. Only the dashboard is available for now.</p>
      <Link href="/" className="button button-primary">Back to Company Home</Link>
    </div>
  );
}
