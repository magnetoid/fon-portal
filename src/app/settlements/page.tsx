import type { Metadata } from "next";
import { Suspense } from "react";
import { SettlementsScreen } from "@/components/finance/settlements";

export const metadata: Metadata = { title: "Partner settlements" };

export default function Page() {
  return <Suspense><SettlementsScreen /></Suspense>;
}
