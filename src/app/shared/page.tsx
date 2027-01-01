import type { Metadata } from "next";
import { SharedLink } from "@/components/media/shared-link";

export const metadata: Metadata = { title: "Shared by Freaks of Nature", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page() {
  return <SharedLink />;
}
