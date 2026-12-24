import type { Metadata } from "next";
import { Suspense } from "react";
import { LearningScreen } from "@/components/creative/learning";

export const metadata: Metadata = { title: "Creative learning" };

export default function Page() {
  return <Suspense><LearningScreen /></Suspense>;
}
