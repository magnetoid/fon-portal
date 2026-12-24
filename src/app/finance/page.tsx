import type { Metadata } from "next";
import { Suspense } from "react";
import { LedgerScreen } from "@/components/finance/ledger";

export const metadata: Metadata = { title: "Ledger" };

export default function Page() {
  return <Suspense><LedgerScreen /></Suspense>;
}
