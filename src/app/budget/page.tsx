import type { Metadata } from "next";
import { Suspense } from "react";
import { BudgetScreen } from "@/components/finance/budget";

export const metadata: Metadata = { title: "Budget & cash" };

export default function Page() {
  return <Suspense><BudgetScreen /></Suspense>;
}
