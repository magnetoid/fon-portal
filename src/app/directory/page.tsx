import type { Metadata } from "next";
import { Suspense } from "react";
import { DirectoryScreen } from "@/components/people/directory";

export const metadata: Metadata = { title: "People & organisation" };

export default function Page() {
  return <Suspense><DirectoryScreen /></Suspense>;
}
