import type { Metadata } from "next";
import { Suspense } from "react";
import { PurchasesScreen } from "@/components/purchases/purchases";

export const metadata: Metadata = { title: "Purchases" };

export default function Page() {
  return <Suspense><PurchasesScreen /></Suspense>;
}
