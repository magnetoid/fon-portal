import type { Metadata } from "next";
import { Suspense } from "react";
import { ApprovalsScreen } from "@/components/artists/approvals";

export const metadata: Metadata = { title: "Artist approvals" };

export default function Page() {
  return <Suspense><ApprovalsScreen /></Suspense>;
}
