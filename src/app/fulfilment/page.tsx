import type { Metadata } from "next";
import { Suspense } from "react";
import { FulfilmentScreen } from "@/components/commercial/fulfilment";

export const metadata: Metadata = { title: "Sponsorship fulfilment" };

export default function Page() {
  return <Suspense><FulfilmentScreen /></Suspense>;
}
