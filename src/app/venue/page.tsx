import type { Metadata } from "next";
import { Suspense } from "react";
import { VenueScreen } from "@/components/production/venue";

export const metadata: Metadata = { title: "Vendors & venue" };

export default function Page() {
  return <Suspense><VenueScreen /></Suspense>;
}
