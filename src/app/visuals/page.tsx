import type { Metadata } from "next";
import { Suspense } from "react";
import { VisualsScreen } from "@/components/artists/visuals";

export const metadata: Metadata = { title: "Visual production / LIVUALS" };

export default function Page() {
  return <Suspense><VisualsScreen /></Suspense>;
}
