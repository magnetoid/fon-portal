import type { Metadata } from "next";
import { Suspense } from "react";
import { CountsScreen } from "@/components/merchandise/counts";

export const metadata: Metadata = { title: "Counts & closing" };

export default function Page() {
  return <Suspense><CountsScreen /></Suspense>;
}
