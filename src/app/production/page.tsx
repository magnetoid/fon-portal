import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductionOverview } from "@/components/production/overview";

export const metadata: Metadata = { title: "Production overview" };

export default function Page() {
  return <Suspense><ProductionOverview /></Suspense>;
}
