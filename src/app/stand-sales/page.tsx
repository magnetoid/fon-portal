import type { Metadata } from "next";
import { Suspense } from "react";
import { StandSalesScreen } from "@/components/merchandise/stand-sales";

export const metadata: Metadata = { title: "Sales & returns" };

export default function Page() {
  return <Suspense><StandSalesScreen /></Suspense>;
}
