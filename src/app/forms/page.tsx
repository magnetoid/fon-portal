import type { Metadata } from "next";
import { Suspense } from "react";
import { FormsScreen } from "@/components/commercial/forms";

export const metadata: Metadata = { title: "Forms, consent & access" };

export default function Page() {
  return <Suspense><FormsScreen /></Suspense>;
}
