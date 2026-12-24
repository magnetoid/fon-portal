import type { Metadata } from "next";
import { Suspense } from "react";
import { JourneyMapScreen } from "@/components/marketing/journey-map";

export const metadata: Metadata = { title: "Customer journey" };

export default function Page() {
  return <Suspense><JourneyMapScreen /></Suspense>;
}
