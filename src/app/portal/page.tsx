import type { Metadata } from "next";
import { Suspense } from "react";
import { PortalScreen } from "@/components/portal/portal-screen";

export const metadata: Metadata = { title: "My portal" };

export default function Page() {
  return <Suspense><PortalScreen /></Suspense>;
}
