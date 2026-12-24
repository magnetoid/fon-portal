import type { Metadata } from "next";
import { Suspense } from "react";
import { JourneysScreen } from "@/components/marketing/journeys";

export const metadata: Metadata = { title: "Automated journeys" };

export default function Page() {
  return <Suspense><JourneysScreen /></Suspense>;
}
