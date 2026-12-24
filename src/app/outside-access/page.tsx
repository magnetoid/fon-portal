import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessScreen } from "@/components/portal/access-screen";

export const metadata: Metadata = { title: "Outside access" };

export default function Page() {
  return <Suspense><AccessScreen /></Suspense>;
}
