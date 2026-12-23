import type { Metadata } from "next";
import { Suspense } from "react";
import { PipelineScreen } from "@/components/commercial/pipeline";

export const metadata: Metadata = { title: "Sponsor pipeline" };

export default function Page() {
  return <Suspense><PipelineScreen /></Suspense>;
}
