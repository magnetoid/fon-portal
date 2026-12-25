import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportsScreen } from "@/components/reports/reports";

export const metadata: Metadata = { title: "Dashboards & reporting" };

export default function Page() {
  return <Suspense><ReportsScreen /></Suspense>;
}
