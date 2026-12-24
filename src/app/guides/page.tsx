import type { Metadata } from "next";
import { Suspense } from "react";
import { GuidesScreen } from "@/components/creative/guides";

export const metadata: Metadata = { title: "Hosted guide" };

export default function Page() {
  return <Suspense><GuidesScreen /></Suspense>;
}
