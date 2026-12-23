import type { Metadata } from "next";
import { Suspense } from "react";
import { SuppliersScreen } from "@/components/purchases/suppliers";

export const metadata: Metadata = { title: "Suppliers" };

export default function Page() {
  return <Suspense><SuppliersScreen /></Suspense>;
}
