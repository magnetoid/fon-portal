import type { Metadata } from "next";
import { Suspense } from "react";
import { TicketsScreen } from "@/components/marketing/tickets";

export const metadata: Metadata = { title: "Ticket sales" };

export default function Page() {
  return <Suspense><TicketsScreen /></Suspense>;
}
