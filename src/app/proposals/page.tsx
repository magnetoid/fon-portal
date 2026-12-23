import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalsScreen } from "@/components/commercial/proposals";

export const metadata: Metadata = { title: "Sponsorship proposals" };

export default function Page() {
  return <Suspense><ProposalsScreen /></Suspense>;
}
