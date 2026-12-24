import type { Metadata } from "next";
import { Suspense } from "react";
import { PerformanceScreen } from "@/components/marketing/performance";

export const metadata: Metadata = { title: "Performance" };

export default function Page() {
  return <Suspense><PerformanceScreen /></Suspense>;
}
