import type { Metadata } from "next";
import { Suspense } from "react";
import { PressScreen } from "@/components/marketing/press";

export const metadata: Metadata = { title: "PR workspace" };

export default function Page() {
  return <Suspense><PressScreen /></Suspense>;
}
