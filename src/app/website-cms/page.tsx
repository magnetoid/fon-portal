import type { Metadata } from "next";
import { Suspense } from "react";
import { WebsiteCms } from "@/components/website/cms";

export const metadata: Metadata = { title: "Website CMS" };

export default function Page() {
  return <Suspense><WebsiteCms /></Suspense>;
}
