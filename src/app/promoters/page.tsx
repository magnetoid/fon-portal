import type { Metadata } from "next";
import { Suspense } from "react";
import { PromotersScreen } from "@/components/marketing/promoters";

export const metadata: Metadata = { title: "Promoter & creator links" };

export default function Page() {
  return <Suspense><PromotersScreen /></Suspense>;
}
