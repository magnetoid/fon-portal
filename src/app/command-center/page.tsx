import type { Metadata } from "next";
import { Suspense } from "react";
import { CommandCenter } from "@/components/reports/command-center";

export const metadata: Metadata = { title: "Episode Command Center" };

export default function Page() {
  return <Suspense><CommandCenter /></Suspense>;
}
