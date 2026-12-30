import type { Metadata } from "next";
import { Suspense } from "react";
import { JanusScreen } from "@/components/assistant/janus";

export const metadata: Metadata = { title: "Janus" };

export default function Page() {
  return <Suspense><JanusScreen /></Suspense>;
}
