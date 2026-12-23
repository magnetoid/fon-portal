import type { Metadata } from "next";
import { Suspense } from "react";
import { ShowDayScreen } from "@/components/production/show-day";

export const metadata: Metadata = { title: "Show day" };

export default function Page() {
  return <Suspense><ShowDayScreen /></Suspense>;
}
