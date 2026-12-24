import type { Metadata } from "next";
import { Suspense } from "react";
import { ServiceScreen } from "@/components/marketing/service";

export const metadata: Metadata = { title: "Customer service" };

export default function Page() {
  return <Suspense><ServiceScreen /></Suspense>;
}
