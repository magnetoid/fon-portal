import type { Metadata } from "next";
import { Suspense } from "react";
import { CrewScreen } from "@/components/people/crew";

export const metadata: Metadata = { title: "Crew & freelancers" };

export default function Page() {
  return <Suspense><CrewScreen /></Suspense>;
}
