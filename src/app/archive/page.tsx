import type { Metadata } from "next";
import { Suspense } from "react";
import { ArchiveScreen } from "@/components/archive/archive-screen";

export const metadata: Metadata = { title: "Archive" };

export default function Page() {
  return <Suspense><ArchiveScreen /></Suspense>;
}
