import type { Metadata } from "next";
import { Suspense } from "react";
import { MoodboardScreen } from "@/components/creative/boards";

export const metadata: Metadata = { title: "Moodboard" };

export default function Page() {
  return <Suspense><MoodboardScreen /></Suspense>;
}
