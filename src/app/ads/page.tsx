import type { Metadata } from "next";
import { Suspense } from "react";
import { AdsScreen } from "@/components/marketing/ads";

export const metadata: Metadata = { title: "Ads & decisions" };

export default function Page() {
  return <Suspense><AdsScreen /></Suspense>;
}
