import type { Metadata } from "next";
import { Suspense } from "react";
import { SetupScreen } from "@/components/setup/setup-screen";

export const metadata: Metadata = { title: "Setup" };

export default function Page() {
  return <Suspense><SetupScreen /></Suspense>;
}
