import type { Metadata } from "next";
import { Suspense } from "react";
import { CampaignsScreen } from "@/components/marketing/campaigns";

export const metadata: Metadata = { title: "Campaign drafts" };

export default function Page() {
  return <Suspense><CampaignsScreen /></Suspense>;
}
