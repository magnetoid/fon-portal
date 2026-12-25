import type { Metadata } from "next";
import { Suspense } from "react";
import { WorksheetScreen } from "@/components/commercial/worksheet";

export const metadata: Metadata = { title: "Responsibilities & drives" };

export default function Page() {
  return <Suspense><WorksheetScreen /></Suspense>;
}
