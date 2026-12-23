import type { Metadata } from "next";
import { Suspense } from "react";
import { ScheduleScreen } from "@/components/production/schedule";

export const metadata: Metadata = { title: "Stage scheduling" };

export default function Page() {
  return <Suspense><ScheduleScreen /></Suspense>;
}
