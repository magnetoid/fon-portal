import type { Metadata } from "next";
import { Suspense } from "react";
import { TransfersScreen } from "@/components/merchandise/transfers";

export const metadata: Metadata = { title: "Transfers" };

export default function Page() {
  return <Suspense><TransfersScreen /></Suspense>;
}
