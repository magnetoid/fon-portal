import type { Metadata } from "next";
import { Suspense } from "react";
import { ContributionsScreen } from "@/components/media/contributions";

export const metadata: Metadata = { title: "Contributions" };

export default function Page() {
  return <Suspense><ContributionsScreen /></Suspense>;
}
