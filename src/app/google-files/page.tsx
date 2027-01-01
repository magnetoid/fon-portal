import type { Metadata } from "next";
import { Suspense } from "react";
import { GoogleFiles } from "@/components/media/google-files";

export const metadata: Metadata = { title: "Google files" };

export default function Page() {
  return <Suspense><GoogleFiles /></Suspense>;
}
