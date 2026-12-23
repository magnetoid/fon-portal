import type { Metadata } from "next";
import { Suspense } from "react";
import { OnboardingScreen } from "@/components/people/onboarding";

export const metadata: Metadata = { title: "Contracts & onboarding" };

export default function Page() {
  return <Suspense><OnboardingScreen /></Suspense>;
}
