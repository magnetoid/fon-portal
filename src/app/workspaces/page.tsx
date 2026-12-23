import type { Metadata } from "next";
import { Suspense } from "react";
import { Workspaces } from "@/components/shared/workspaces";

export const metadata: Metadata = { title: "Workspaces" };

export default function Page() {
  return <Suspense><Workspaces /></Suspense>;
}
