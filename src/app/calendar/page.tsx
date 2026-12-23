import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkRecord } from "@/components/work/work-record";
import { CalendarScreen } from "@/components/shared/calendar";

export const metadata: Metadata = { title: "Calendar" };

export default function Page() {
  return <Suspense><CalendarScreen /><WorkRecord /></Suspense>;
}
