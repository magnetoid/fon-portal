import type { Metadata } from "next";
import { Suspense } from "react";
import { AudienceScreen } from "@/components/marketing/audience";

export const metadata: Metadata = { title: "Audience CRM" };

export default function Page() {
  return <Suspense><AudienceScreen /></Suspense>;
}
