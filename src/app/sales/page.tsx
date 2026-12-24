import type { Metadata } from "next";
import { Suspense } from "react";
import { SalesScreen } from "@/components/finance/sales";

export const metadata: Metadata = { title: "Sales" };

export default function Page() {
  return <Suspense><SalesScreen /></Suspense>;
}
