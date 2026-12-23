import type { Metadata } from "next";
import { Suspense } from "react";
import { PartnersScreen } from "@/components/commercial/partners";

export const metadata: Metadata = { title: "Partners & Local Heroes" };

export default function Page() {
  return <Suspense><PartnersScreen /></Suspense>;
}
