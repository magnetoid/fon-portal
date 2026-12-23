import type { Metadata } from "next";
import { Suspense } from "react";
import { ReadinessScreen } from "@/components/production/readiness";

export const metadata: Metadata = { title: "Readiness & documents" };

export default function Page() {
  return <Suspense><ReadinessScreen /></Suspense>;
}
