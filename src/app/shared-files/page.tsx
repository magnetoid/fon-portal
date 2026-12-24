import type { Metadata } from "next";
import { Suspense } from "react";
import { SharingScreen } from "@/components/media/sharing";

export const metadata: Metadata = { title: "Shared links" };

export default function Page() {
  return <Suspense><SharingScreen /></Suspense>;
}
