import type { Metadata } from "next";
import { Suspense } from "react";
import { DirectionScreen } from "@/components/creative/direction";

export const metadata: Metadata = { title: "Creative direction" };

export default function Page() {
  return <Suspense><DirectionScreen /></Suspense>;
}
