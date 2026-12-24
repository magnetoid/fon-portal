import type { Metadata } from "next";
import { Suspense } from "react";
import { CreativeProductionScreen } from "@/components/creative/production";

export const metadata: Metadata = { title: "Creative production" };

export default function Page() {
  return <Suspense><CreativeProductionScreen /></Suspense>;
}
