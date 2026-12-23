import type { Metadata } from "next";
import { Suspense } from "react";
import { AdvancingScreen } from "@/components/artists/advancing";

export const metadata: Metadata = { title: "Advancing" };

export default function Page() {
  return <Suspense><AdvancingScreen /></Suspense>;
}
