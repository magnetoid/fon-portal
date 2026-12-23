import type { Metadata } from "next";
import { Suspense } from "react";
import { AccreditationScreen } from "@/components/production/accreditation";

export const metadata: Metadata = { title: "Accreditation planning" };

export default function Page() {
  return <Suspense><AccreditationScreen /></Suspense>;
}
