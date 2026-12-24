import type { Metadata } from "next";
import { Suspense } from "react";
import { DnaScreen } from "@/components/creative/dna";

export const metadata: Metadata = { title: "Episode DNA" };

export default function Page() {
  return <Suspense><DnaScreen /></Suspense>;
}
