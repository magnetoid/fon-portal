import type { Metadata } from "next";
import { Suspense } from "react";
import { LibraryScreen } from "@/components/media/library";

export const metadata: Metadata = { title: "Media Library" };

export default function Page() {
  return <Suspense><LibraryScreen /></Suspense>;
}
