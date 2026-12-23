import type { Metadata } from "next";
import { Suspense } from "react";
import { OffersScreen } from "@/components/artists/offers";

export const metadata: Metadata = { title: "Offers" };

export default function Page() {
  return <Suspense><OffersScreen /></Suspense>;
}
