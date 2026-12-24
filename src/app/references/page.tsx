import type { Metadata } from "next";
import { Suspense } from "react";
import { ReferencesScreen } from "@/components/creative/boards";

export const metadata: Metadata = { title: "Reference bank" };

export default function Page() {
  return <Suspense><ReferencesScreen /></Suspense>;
}
