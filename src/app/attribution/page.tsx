import type { Metadata } from "next";
import { Suspense } from "react";
import { AttributionScreen } from "@/components/marketing/attribution";

export const metadata: Metadata = { title: "Attribution" };

export default function Page() {
  return <Suspense><AttributionScreen /></Suspense>;
}
