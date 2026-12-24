import type { Metadata } from "next";
import { Suspense } from "react";
import { ShelfScreen } from "@/components/media/shelf";

export const metadata: Metadata = { title: "Asset Library" };

export default function Page() {
  return <Suspense><ShelfScreen /></Suspense>;
}
