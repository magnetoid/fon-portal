import type { Metadata } from "next";
import { Suspense } from "react";
import { StockScreen } from "@/components/merchandise/stock";

export const metadata: Metadata = { title: "Merchandise stock" };

export default function Page() {
  return <Suspense><StockScreen /></Suspense>;
}
