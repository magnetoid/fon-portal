import type { Metadata } from "next";
import { Suspense } from "react";
import { ClosingScreen } from "@/components/finance/closing";

export const metadata: Metadata = { title: "Closing" };

export default function Page() {
  return <Suspense><ClosingScreen /></Suspense>;
}
