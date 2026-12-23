import type { Metadata } from "next";
import { Suspense } from "react";
import { PagesScreen } from "@/components/shared/pages";

export const metadata: Metadata = { title: "Pages & guides" };

export default function Page() {
  return <Suspense><PagesScreen /></Suspense>;
}
