import type { Metadata } from "next";
import { Suspense } from "react";
import { CasesScreen } from "@/components/cases/cases-screen";

export const metadata: Metadata = { title: "Cases" };

export default function Page() {
  return <Suspense><CasesScreen /></Suspense>;
}
