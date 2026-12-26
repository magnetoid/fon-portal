import type { Metadata } from "next";
import { Suspense } from "react";
import { SharedPageScreen } from "@/components/shared/page-share";

export const metadata: Metadata = { title: "Shared page", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page() {
  return <Suspense><SharedPageScreen /></Suspense>;
}
